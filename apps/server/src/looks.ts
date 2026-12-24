import {
  editLooks,
  LOOKS_MAX,
  mapLookImages,
  patchLook,
  wearLook,
  type ClientMessage,
  type Combatant,
  type Token,
  type TokenLook,
  type TokenLooks,
} from '@vtt/shared';
import { ActionError } from './actions';
import { newId, type Db } from './db';
import { saveCombat } from './combat';
import { getAdventure, getOne, toToken } from './repo';
import type { Rooms } from './rooms';

/** Figur mit mehreren Bildern (shared/looks.ts): `tokens.looks` hält Liste, gezeigtes und Grundbild. */

interface LookCtx {
  db: Db;
  rooms: Rooms;
  advId: string;
}

/** Namenslänge in der Kampfliste (wie beim Aufnehmen einer Figur). */
const COMBATANT_NAME_MAX = 60;

type LookInput = Extract<ClientMessage, { type: 'token.looks' }>['list'][number];

/** Spaltenwert; ohne weitere Bilder leer. */
export const looksColumn = (looks: TokenLooks | undefined): string | null =>
  looks?.list.length ? JSON.stringify(looks) : null;

const portraitOf = (db: Db, characterId: string | null): string | null => {
  const sheet = characterId
    ? (db.prepare('SELECT portrait FROM characters WHERE id = ?').get(characterId) as
        { portrait: string | null } | undefined)
    : undefined;
  return sheet?.portrait ?? null;
};

function store(
  db: Db,
  t: Token,
  list: readonly TokenLook[],
  shown: string | null,
  portrait = portraitOf(db, t.characterId),
): void {
  const next = wearLook(t, list, shown, portrait);
  // Aus dem Verlauf können Bilder zurückkommen, deren Datei inzwischen fehlt.
  const image =
    next.assetId && db.prepare('SELECT 1 FROM assets WHERE id = ?').get(next.assetId)
      ? next.assetId
      : null;
  db.prepare('UPDATE tokens SET name = ?, size = ?, asset_id = ?, looks = ? WHERE id = ?').run(
    next.name,
    next.size,
    image,
    looksColumn(next.looks),
    t.id,
  );
}

/** In fremder Gestalt gehören Bild und Größe der Gestalt (forms.ts): erst zurückverwandeln. */
function requireOwnShape(db: Db, t: Token): void {
  const row = db.prepare('SELECT own_look FROM tokens WHERE id = ?').get(t.id) as {
    own_look: string | null;
  };
  if (row.own_look) throw new ActionError('formActive');
}

const announce = ({ db, rooms, advId }: LookCtx, id: string): void =>
  rooms.broadcastEntity(advId, 'token', getOne(db, 'tokens', toToken, id, advId)!);

/** Bild umschalten; null = Grundbild. */
export function switchLook(ctx: LookCtx, t: Token, look: string | null): void {
  const list = t.looks?.list ?? [];
  if (look !== null && !list.some((l) => l.id === look))
    throw new ActionError('notFound', { what: 'image' });
  if (look === (t.looks?.shown ?? null)) return;
  requireOwnShape(ctx.db, t);
  store(ctx.db, t, list, look);
  announce(ctx, t.id);
}

type LookChange = Extract<
  ClientMessage,
  { type: 'token.look.add' | 'token.look.edit' | 'token.look.remove' }
>;

/** Heutige Liste mit einer einzelnen Änderung. */
export function changedLooks(t: Token, change: LookChange): LookInput[] {
  const list = t.looks?.list ?? [];
  if (change.type === 'token.look.add') {
    if (list.length >= LOOKS_MAX - 1) throw new ActionError('invalidInput');
    return [...list, { label: change.label, assetId: null }];
  }
  if (!list.some((l) => l.id === change.look)) throw new ActionError('notFound', { what: 'image' });
  return change.type === 'token.look.remove'
    ? list.filter((l) => l.id !== change.look)
    : list.map((l) => (l.id === change.look ? patchLook(l, change.patch) : l));
}

/** Weitere Bilder festlegen; fällt das gezeigte weg, gilt wieder das Grundbild. */
export function setLooks(
  ctx: LookCtx,
  t: Token,
  input: readonly LookInput[],
  requireImage: (assetId: string) => void,
): void {
  requireOwnShape(ctx.db, t);
  for (const { assetId } of input) if (assetId) requireImage(assetId);
  // Unbekannte oder doppelte IDs bekommen eine neue.
  const free = new Set(t.looks?.list.map((l) => l.id));
  const list = input.map((l): TokenLook => {
    const known = l.id !== undefined && free.delete(l.id);
    return { ...l, id: known ? l.id! : newId() };
  });
  store(ctx.db, t, list, t.looks?.shown ?? null);
  announce(ctx, t.id);
}

/**
 * Zurück zum Grundbild, bevor die Figur ihren Bogen wechselt oder verliert. `characterId` = bisheriger
 * Bogen: Trug das Grundbild dessen Porträt, bleibt es sichtbar.
 */
export function showBase(db: Db, t: Token, characterId: string | null): void {
  if (t.looks?.shown) store(db, t, t.looks.list, null, portraitOf(db, characterId));
}

/** Name, Größe oder Bild in den Werten der Figur geändert (schon gespeichert): beim Bild nachziehen. */
export function editShownLook(
  db: Db,
  before: Token,
  patch: { name?: string; size?: number; assetId?: string | null },
): void {
  if (!before.looks?.shown) return;
  const row = db.prepare('SELECT own_look FROM tokens WHERE id = ?').get(before.id) as {
    own_look: string | null;
  };
  // In fremder Gestalt sind Größe und Bild die der Gestalt.
  const looks = editLooks(before.looks, row.own_look ? { name: patch.name } : patch);
  db.prepare('UPDATE tokens SET looks = ? WHERE id = ?').run(looksColumn(looks), before.id);
}

/** Kopie mit freiem Namen: Trägt das gezeigte Bild einen eigenen, bekommt auch das Grundbild einen. */
export function renameLooks(
  looks: TokenLooks,
  name: string,
  freshName: (name: string) => string,
): TokenLooks {
  const next = editLooks(looks, { name });
  const named = next.list.find((l) => l.id === next.shown)?.name !== undefined;
  if (!named || !next.base?.name) return next;
  return { ...next, base: { ...next.base, name: freshName(next.base.name) } };
}

/**
 * Nach dem Umschalten: Die Kampfliste führt den Namen der Figur und wechselt mit, sofern er dort nicht
 * von Hand geändert ist. `before` = Figur vor dem Umschalten.
 */
export function syncCombatName({ db, rooms, advId }: LookCtx, before: Token): void {
  const combat = getAdventure(db, advId)?.combat;
  const name = getOne(db, 'tokens', toToken, before.id, advId)?.name;
  if (!combat || !name || name === before.name) return;
  const short = (s: string) => s.slice(0, COMBATANT_NAME_MAX);
  const follows = (c: Combatant) => c.tokenId === before.id && c.name === short(before.name);
  if (!combat.combatants.some(follows)) return;
  const combatants = combat.combatants.map((c) => (follows(c) ? { ...c, name: short(name) } : c));
  saveCombat(db, rooms, advId, { ...combat, combatants });
}

/** Gelöschte Bilddatei aus allen Figuren nehmen. */
export function forgetLookImage(db: Db, advId: string, assetId: string): void {
  const tokens = db
    .prepare('SELECT * FROM tokens WHERE adventure_id = ? AND instr(looks, ?) > 0')
    .all(advId, assetId)
    .map(toToken);
  for (const { id, looks } of tokens)
    db.prepare('UPDATE tokens SET looks = ? WHERE id = ?').run(
      looksColumn(looks && mapLookImages(looks, (x) => (x === assetId ? null : x))),
      id,
    );
}
