import {
  heightOf,
  playerMoves,
  movementWalls,
  nextFreeName,
  pathCrossesWall,
  type ClientMessage,
  type Scene,
  type Token,
} from '@vtt/shared';
import { newId, tx, type Db } from './db';
import { looksColumn, renameLooks } from './looks';
import { getOne, toCharacter, toScene, toToken, type AdventureRow } from './repo';
import type { Conn, Rooms } from './rooms';
import { linkedTokens } from './hplink';
import { linkCarriers, resendRiders, ridersOn } from './carry';
import { turnOf } from './movement';
import { ActionError } from './actions';
import { actingEyes } from './standIn';

/** Mehrere Figuren gemeinsam: Formation verschieben, Kopien einfügen. */

type Moves = Extract<ClientMessage, { type: 'token.moveMany' }>['moves'];
type Copies = Extract<ClientMessage, { type: 'token.paste' }>['copies'];
export type CopyRow = Record<string, string | number | null>;
type Row = CopyRow;

interface GroupCtx {
  db: Db;
  rooms: Rooms;
  conn: Conn;
  /** `activeSceneId` ist bei Spielern die eigene Szene. */
  adv: AdventureRow;
}

/**
 * Formation verschieben: erst alle prüfen (Rechte, Wände), dann jede Figur wie einzeln ziehen
 * (`moveOne`: Kampfstrecke, Regionen, Pfad). Inzwischen gelöschte Figuren fallen weg, ebenso wer
 * auf einer anderen Figur der Gruppe sitzt: Die nimmt ihn mit.
 */
export function moveMany(ctx: GroupCtx, moves: Moves, moveOne: (m: Moves[number]) => void): void {
  const { db, rooms, conn, adv } = ctx;
  const named = moves.flatMap((move) => {
    const t = getOne(db, 'tokens', toToken, move.id, adv.id);
    return t ? [{ move, t }] : [];
  });
  const lookup = { db, advId: adv.id };
  const aboard = new Set(named.flatMap(({ t }) => ridersOn(lookup, t).map((r) => r.id)));
  const group = named.filter(({ t }) => !aboard.has(t.id));
  const first = group[0];
  if (!first) throw new ActionError('notFound', { what: 'token' });
  const sc = getOne(db, 'scenes', toScene, first.t.sceneId, adv.id);
  if (!sc) throw new ActionError('notFound', { what: 'scene' });
  if (group.some(({ t }) => t.sceneId !== sc.id)) throw new ActionError('forbidden');

  if (conn.viewer.role === 'player') {
    const playerId = actingEyes(conn.viewer);
    const mayMove = (t: Token) => playerMoves(t, playerId, sc.gridSize, () => ridersOn(lookup, t));
    if (sc.id !== adv.activeSceneId || !group.every(({ t }) => mayMove(t)))
      throw new ActionError('forbidden');
  }

  /** Abgelehnt: Figuren beim Absender auf den gespeicherten Stand zurücksetzen. */
  const reset = () => {
    for (const { t } of named) {
      const now = getOne(db, 'tokens', toToken, t.id, adv.id);
      if (!now) continue;
      rooms.sendEntity(conn, 'token', now);
      resendRiders({ ...lookup, rooms }, conn, now);
    }
  };
  if (conn.viewer.role === 'player') {
    const blockers = movementWalls(sc.walls, sc.doors);
    const blocked = group.some(({ move, t }) =>
      pathCrossesWall(
        [{ x: t.x, y: t.y }, ...(move.path ?? []), { x: move.x, y: move.y }],
        blockers,
        heightOf(t),
      ),
    );
    if (blocked) {
      reset();
      throw new ActionError('blockedByWall');
    }
  }

  // Figur am Zug zuerst: reicht ihre Bewegung nicht, bleibt die ganze Gruppe stehen.
  const onTurn = group.filter(({ t }) => turnOf({ ...lookup, combat: adv.combat }, t));
  const others = group.filter((g) => !onTurn.includes(g));
  try {
    for (const { move, t } of [...onTurn, ...others]) {
      // Schon mit der Gruppe über die Treppe gegangen (Region mit `group`, nur ohne Kampf).
      const now = getOne(db, 'tokens', toToken, t.id, adv.id);
      const carried = now && (now.sceneId !== t.sceneId || now.x !== t.x || now.y !== t.y);
      if (carried && !adv.combat.active) continue;
      moveOne(move);
    }
  } catch (err) {
    reset();
    throw err;
  }
}

/** Zeile unter neuer ID einfügen (Spaltennamen stammen aus der Datenbank selbst). */
export function insertCopy(
  db: Db,
  table: 'tokens' | 'characters' | 'scenes' | 'drawings' | 'encounters',
  row: CopyRow,
): string {
  const copy: Row = { ...row, id: newId() };
  const cols = Object.keys(copy);
  const names = cols.map((c) => `"${c}"`).join(', ');
  db.prepare(`INSERT INTO ${table} (${names}) VALUES (${cols.map(() => '?').join(', ')})`).run(
    ...cols.map((c) => copy[c]!),
  );
  return String(copy.id);
}

export function takenNames(db: Db, advId: string): Set<string> {
  const rows = db
    .prepare(
      'SELECT name FROM tokens WHERE adventure_id = ? UNION SELECT name FROM characters WHERE adventure_id = ?',
    )
    .all(advId, advId) as { name: string }[];
  // Grundbilder, die gerade nicht gezeigt werden, behalten ihren Namen.
  const bases = db
    .prepare('SELECT * FROM tokens WHERE adventure_id = ? AND looks IS NOT NULL')
    .all(advId)
    .flatMap((r) => toToken(r).looks?.base?.name ?? []);
  return new Set([...rows.map((r) => String(r.name)), ...bases]);
}

/**
 * Kopien einfügen. NSC und Monster bekommen einen eigenen Bogen (eigene LP) und eine neue Nummer.
 * Spielercharaktere und Begleiter bleiben mit ihrem Bogen verknüpft, solange er in der Zielszene
 * noch keine Figur hat; sonst entsteht ein bloßes Abbild ohne Bogen und Besitzer.
 */
export function pasteTokens(
  db: Db,
  advId: string,
  scene: Scene,
  copies: Copies,
): { tokenId: string; characterId: string | null }[] {
  return tx(db, () => {
    const taken = takenNames(db, advId);
    const freshName = (name: string): string => {
      if (!name) return name;
      const next = nextFreeName(name, taken);
      taken.add(next);
      return next;
    };
    const seats: { from: string; carrier: string | null; to: string }[] = [];
    const pasted = copies.flatMap(({ id, x, y }) => {
      const row = db
        .prepare('SELECT * FROM tokens WHERE id = ? AND adventure_id = ?')
        .get(id, advId) as Row | undefined;
      if (!row) return [];
      const sheetId = row.character_id === null ? null : String(row.character_id);
      const sheet = sheetId ? getOne(db, 'characters', toCharacter, sheetId, advId) : null;
      // Dauerwirkungen, Auren und Beschwörung hängen an Konzentration bzw. Zauber des Originals.
      const own: Row = { locked: 0, buffs: '[]', areas: '[]', summon: null, carrier: null };
      const base: Row = { ...row, ...own, scene_id: scene.id, x, y };
      const { looks } = toToken(row);
      const paste = (change: Row, characterId: string | null) => {
        const named = typeof change.name === 'string' ? change.name : null;
        const copied = named === null ? looks : looks && renameLooks(looks, named, freshName);
        // Ohne Bogen fehlte das Porträt, das zum Grundbild gehört.
        const portrait = characterId === null ? sheet?.portrait : null;
        const ownBase = copied?.base && {
          ...copied.base,
          assetId: copied.base.assetId ?? portrait ?? null,
        };
        const tokenId = insertCopy(db, 'tokens', {
          ...base,
          ...change,
          looks: looksColumn(copied && { ...copied, base: ownBase ?? null }),
          character_id: characterId,
        });
        const carrier = row.carrier ? String(row.carrier) : null;
        seats.push({ from: id, carrier, to: tokenId });
        return [{ tokenId, characterId }];
      };
      if (!sheet) return paste({ name: freshName(String(row.name)) }, null);
      const sheetRow = db.prepare('SELECT * FROM characters WHERE id = ?').get(sheet.id) as Row;
      const personal = sheetRow.owner_player_id !== null || sheetRow.companion_of !== null;
      if (!personal) {
        // Namenlose Figur bleibt namenlos: Spieler sähen sonst den Namen des Bogens.
        const name = freshName(String(row.name));
        const sheetName = name || freshName(sheet.name);
        return paste({ name }, insertCopy(db, 'characters', { ...sheetRow, name: sheetName }));
      }
      const placed = linkedTokens(db, advId, sheet.id).some((t) => t.sceneId === scene.id);
      if (!placed) return paste({}, sheet.id);
      return paste(
        { name: freshName(String(row.name)), owner_player_id: null, own_look: null },
        null,
      );
    });
    if (!pasted.length) throw new ActionError('notFound', { what: 'token' });
    // Mit ihrem Träger kopierte Figuren sitzen auch in der Kopie auf.
    const copyOf = new Map(seats.map((s) => [s.from, s.to]));
    linkCarriers(db, new Map(seats.map((s) => [s.to, copyOf.get(s.carrier ?? '') ?? null])));
    return pasted;
  });
}
