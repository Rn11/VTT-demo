import {
  MAX_COMBATANTS,
  MAX_ENCOUNTERS,
  baseName,
  encounterMonsterCount,
  formationOffsets,
  isWave,
  type ClientMessage,
  type Combat,
  type Encounter,
  type EncounterGroup,
  type Reinforcement,
} from '@vtt/shared';
import type { Db } from './db';
import { newId } from './db';
import { getOne, toEncounter, toScene, toToken } from './repo';
import type { Rooms } from './rooms';
import type { Viewer } from './visibility';
import { zoneLanding } from './zones';
import { ActionError, type NewMessage } from './actions';
import { saveCombat } from './combat';
import { findEntry, monsterEntrySize, spawnMonster, type CompendiumCtx } from './compendium';

/** Höchstzahl ausstehender Verstärkungen je Kampf. */
const MAX_REINFORCEMENTS = 50;

export type EncounterMessage = Extract<ClientMessage, { type: `encounter.${string}` }>;

export interface EncounterCtx {
  db: Db;
  rooms: Rooms;
  advId: string;
  viewer: Viewer;
  compendium: CompendiumCtx;
  /** Kampfaktion als Spielleitung ausführen (gleiche Regeln wie von Hand). */
  combatAction: (msg: Extract<ClientMessage, { type: `combat.${string}` }>) => void;
  /** Aktueller Kampfstand (nach vorherigen Schritten). */
  combat: () => Combat;
  post: (m: NewMessage) => void;
}

const notFound = (): never => {
  throw new ActionError('notFound', { what: 'encounter' });
};

/** Monster-Positionen einer Gruppe: Anker + Aufstellung, Abstand = Rastergröße × Figurengröße. */
export function groupPositions(
  g: Pick<EncounterGroup, 'x' | 'y' | 'count' | 'formation'>,
  gridSize: number,
  size: number,
): { x: number; y: number }[] {
  const step = gridSize * Math.max(1, size);
  return formationOffsets(g.count, g.formation).map((o) => ({
    x: Math.round(g.x + o.dx * step),
    y: Math.round(g.y + o.dy * step),
  }));
}

type JoinEntry = Extract<ClientMessage, { type: 'combat.add' }>['entries'][number];
/** Sprache der Bögen, TP gewürfelt oder Durchschnitt. */
interface SpawnOptions {
  lang?: 'de' | 'en' | undefined;
  rollHp?: boolean | undefined;
}

/**
 * Figuren der Gruppen setzen. Erst alles prüfen, dann setzen: keine halbe Begegnung.
 * `others` = wie viele außerdem gleich dazustoßen.
 */
function placeGroups(
  ctx: EncounterCtx,
  sceneId: string,
  groups: readonly EncounterGroup[],
  { lang, rollHp }: SpawnOptions,
  others = 0,
): JoinEntry[] {
  const { db, advId } = ctx;
  const scene = getOne(db, 'scenes', toScene, sceneId, advId);
  if (!scene) throw new ActionError('notFound', { what: 'scene' });
  if (ctx.combat().combatants.length + others + encounterMonsterCount(groups) > MAX_COMBATANTS)
    throw new ActionError('tooManyCombatants');
  const sizes = groups.map((g) => groupSize(ctx, g));
  return groups.flatMap((g, i) =>
    groupPositions(g, scene.gridSize, sizes[i]!).map((spot) => {
      // Ohne Karte steht die ganze Begegnung in einer Gruppe.
      const p = zoneLanding(scene, g, true) ?? spot;
      const s = spawnMonster(ctx.compendium, {
        entryId: g.entryId,
        sceneId: scene.id,
        x: p.x,
        y: p.y,
        hidden: g.hidden,
        assetId: g.assetId,
        // Begegnung = Kampf: roter Ring; SL kann die Haltung je Figur ändern.
        stance: 'foe',
        ...(lang ? { lang } : {}),
        rollHp,
      });
      return {
        name: s.name.slice(0, 60),
        tokenId: s.tokenId,
        characterId: s.characterId,
        hidden: g.hidden,
      };
    }),
  );
}

/** Figurengröße der Gruppe; Fehler, wenn der Eintrag fehlt oder kein Monster ist. */
function groupSize(ctx: EncounterCtx, g: EncounterGroup): number {
  const e = findEntry(ctx.db, ctx.advId, g.entryId);
  if (!e) throw new ActionError('notFound', { what: 'compendium' });
  const size = monsterEntrySize(e);
  if (size === null) throw new ActionError('notAMonster');
  return size;
}

/** Gesetzte Figuren in den Kampf aufnehmen und ihre Initiative würfeln. */
function joinCombat(ctx: EncounterCtx, entries: JoinEntry[]): void {
  if (entries.length === 0) return;
  ctx.combatAction({ type: 'combat.add', entries });
  const tokenIds = new Set(entries.map((e) => e.tokenId));
  // Wer zu einer Gruppe stieß, hat deren Initiative schon: nicht neu würfeln.
  const ids = ctx
    .combat()
    .combatants.filter((c) => c.tokenId && tokenIds.has(c.tokenId) && c.initiative === null)
    .map((c) => c.id);
  if (ids.length > 0) ctx.combatAction({ type: 'combat.roll', ids });
}

/** Sichtbare Figuren der Spieler auf der Szene (direkt oder über den Bogen), die noch nicht kämpfen. */
function partyEntries(ctx: EncounterCtx, sceneId: string): JoinEntry[] {
  const { combatants } = ctx.combat();
  const present = new Set(combatants.flatMap((c) => [c.tokenId, c.characterId]));
  return ctx.db
    .prepare(
      `SELECT t.* FROM tokens t LEFT JOIN characters c ON c.id = t.character_id
       WHERE t.scene_id = ? AND t.adventure_id = ? AND t.hidden = 0
         AND COALESCE(t.owner_player_id, c.owner_player_id) IS NOT NULL
       ORDER BY t.rowid`,
    )
    .all(sceneId, ctx.advId)
    .map(toToken)
    .filter((t) => !present.has(t.id) && !(t.characterId && present.has(t.characterId)))
    .map((t) => ({
      name: t.name.slice(0, 60),
      tokenId: t.id,
      characterId: t.characterId,
      hidden: false,
    }));
}

function startEncounter(ctx: EncounterCtx, enc: Encounter, options: SpawnOptions): void {
  if (encounterMonsterCount(enc.groups) === 0) throw new ActionError('encounterEmpty');
  const now = enc.groups.filter((g) => !isWave(g));
  const waves = enc.groups.filter(isWave);
  const before = ctx.combat();
  if (now.length === 0 && before.combatants.length === 0) throw new ActionError('encounterNoStart');
  // Fehlende Einträge jetzt melden, nicht erst mitten im Kampf.
  for (const g of waves) groupSize(ctx, g);
  const pending = before.reinforcements ?? [];
  if (pending.length + waves.length > MAX_REINFORCEMENTS)
    throw new ActionError('tooManyCombatants');
  // Neuer Kampf: Die Gruppe ist gleich dabei, sonst verliert sie die erste Runde.
  const party = before.active ? [] : partyEntries(ctx, enc.sceneId);
  joinCombat(ctx, [...party, ...placeGroups(ctx, enc.sceneId, now, options, party.length)]);
  // Läuft schon ein Kampf, stoßen die Monster nur dazu.
  if (!ctx.combat().active) ctx.combatAction({ type: 'combat.start' });
  if (waves.length === 0) return;
  const combat = ctx.combat();
  const added = waves.map((group) => ({
    id: newId(),
    // „Ab Runde 3“ zählt ab dem Start der Begegnung.
    round: combat.round + group.fromRound! - 1,
    sceneId: enc.sceneId,
    group,
    ...(options.lang ? { lang: options.lang } : {}),
    ...(options.rollHp ? { rollHp: true as const } : {}),
  }));
  setPending(ctx, [...pending, ...added]);
}

function setPending(ctx: EncounterCtx, list: readonly Reinforcement[]): void {
  const { reinforcements: _r, ...combat } = ctx.combat();
  const reinforcements = list.toSorted((a, b) => a.round - b.round);
  saveCombat(ctx.db, ctx.rooms, ctx.advId, {
    ...combat,
    ...(reinforcements.length ? { reinforcements } : {}),
  });
}

/** Verstärkung meldet sich im Protokoll; verdeckt, sobald Spieler eine der Figuren nicht sehen. */
function logArrival(ctx: EncounterCtx, entries: readonly JoinEntry[]): void {
  const name = `${baseName(entries[0]!.name)} ×${entries.length}`;
  ctx.post({
    kind: 'system',
    text: `Verstärkung trifft ein: ${name}`,
    i18n: { key: 'logReinforce', params: { name } },
    roll: null,
    hidden: entries.some((e) => ctx.rooms.combatantSecret(ctx.advId, e)),
    who: { name: entries[0]!.tokenId },
    characterName: null,
    target: null,
  });
}

function arrive(ctx: EncounterCtx, r: Reinforcement): void {
  const entries = placeGroups(ctx, r.sceneId, [r.group], r);
  joinCombat(ctx, entries);
  logArrival(ctx, entries);
}

/**
 * Verstärkung, die bis Runde `round` fällig ist, setzen. Was nicht mehr geht (Szene oder Monster
 * gelöscht, Kampf voll), entfällt mit Hinweis an die SL: Der Zugwechsel darf daran nicht hängen.
 */
export function arriveDue(ctx: EncounterCtx, round: number): void {
  const pending = ctx.combat().reinforcements ?? [];
  const due = pending.filter((r) => r.round <= round);
  if (due.length === 0) return;
  setPending(
    ctx,
    pending.filter((r) => r.round > round),
  );
  for (const r of due) {
    try {
      arrive(ctx, r);
    } catch (e) {
      if (!(e instanceof ActionError)) throw e;
      ctx.post({
        kind: 'system',
        text: 'Verstärkung entfällt: Szene oder Monster fehlt oder der Kampf ist voll.',
        i18n: { key: 'logReinforceFailed', params: {} },
        roll: null,
        hidden: true,
        characterName: null,
        target: null,
      });
    }
  }
}

export function handleEncounter(ctx: EncounterCtx, msg: EncounterMessage): void {
  const { db, rooms, advId, viewer } = ctx;
  if (viewer.role !== 'gm') throw new ActionError('forbidden');
  const own = (id: string) => getOne(db, 'encounters', toEncounter, id, advId) ?? notFound();

  switch (msg.type) {
    case 'encounter.create': {
      if (!getOne(db, 'scenes', toScene, msg.sceneId, advId))
        throw new ActionError('notFound', { what: 'scene' });
      const n = db
        .prepare('SELECT COUNT(*) AS n FROM encounters WHERE adventure_id = ?')
        .get(advId) as { n: number };
      if (Number(n.n) >= MAX_ENCOUNTERS) throw new ActionError('tooManyEncounters');
      const id = newId();
      db.prepare(
        'INSERT INTO encounters (id, adventure_id, scene_id, name, groups, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
      ).run(id, advId, msg.sceneId, msg.name, JSON.stringify(msg.groups ?? []), Date.now());
      // Nur an die SL: Spieler erfahren nicht einmal, dass es Begegnungen gibt.
      rooms.broadcastCreated(advId, 'encounter', own(id));
      return;
    }
    case 'encounter.update': {
      const before = own(msg.id);
      db.prepare('UPDATE encounters SET name = ?, groups = ?, updated_at = ? WHERE id = ?').run(
        msg.name ?? before.name,
        JSON.stringify(msg.groups ?? before.groups),
        Date.now(),
        msg.id,
      );
      rooms.broadcastCreated(advId, 'encounter', own(msg.id));
      return;
    }
    case 'encounter.delete': {
      const enc = own(msg.id);
      db.prepare('DELETE FROM encounters WHERE id = ?').run(msg.id);
      rooms.broadcastRemoveVisible(advId, 'encounter', enc);
      return;
    }
    case 'encounter.reinforce': {
      const pending = ctx.combat().reinforcements ?? [];
      const r = pending.find((x) => x.id === msg.id);
      if (!r) throw new ActionError('notFound', { what: 'reinforcement' });
      // Erst setzen: Geht es nicht, bleibt die Verstärkung angekündigt.
      if (msg.action === 'now') arrive(ctx, r);
      setPending(
        ctx,
        pending.filter((x) => x.id !== r.id),
      );
      return;
    }
    case 'encounter.start':
      startEncounter(ctx, own(msg.id), msg);
      return;
  }
}
