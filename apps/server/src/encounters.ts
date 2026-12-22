import {
  MAX_COMBATANTS,
  MAX_ENCOUNTERS,
  encounterMonsterCount,
  formationOffsets,
  type ClientMessage,
  type Combat,
  type Encounter,
  type EncounterGroup,
} from '@vtt/shared';
import type { Db } from './db';
import { newId } from './db';
import { getOne, toEncounter, toScene } from './repo';
import type { Rooms } from './rooms';
import type { Viewer } from './visibility';
import { ActionError } from './actions';
import { findEntry, monsterEntrySize, spawnMonster, type CompendiumCtx } from './compendium';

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

function startEncounter(ctx: EncounterCtx, enc: Encounter, lang: 'de' | 'en' | undefined): void {
  const { db, advId } = ctx;
  const scene = getOne(db, 'scenes', toScene, enc.sceneId, advId);
  if (!scene) throw new ActionError('notFound', { what: 'scene' });
  const total = encounterMonsterCount(enc.groups);
  if (total === 0) throw new ActionError('encounterEmpty');
  if (ctx.combat().combatants.length + total > MAX_COMBATANTS)
    throw new ActionError('tooManyCombatants');
  // Erst alles prüfen, dann setzen: keine halbe Begegnung bei gelöschtem Eintrag.
  const sizes = enc.groups.map((g) => {
    const e = findEntry(db, advId, g.entryId);
    if (!e) throw new ActionError('notFound', { what: 'compendium' });
    const size = monsterEntrySize(e);
    if (size === null) throw new ActionError('notAMonster');
    return size;
  });
  const entries = enc.groups.flatMap((g, i) =>
    groupPositions(g, scene.gridSize, sizes[i]!).map((p) => {
      const s = spawnMonster(ctx.compendium, {
        entryId: g.entryId,
        sceneId: scene.id,
        x: p.x,
        y: p.y,
        hidden: g.hidden,
        assetId: g.assetId,
        // Begegnung = Kampf: roter Ring; SL kann die Haltung je Figur ändern.
        stance: 'foe',
        lang,
      });
      return {
        name: s.name.slice(0, 60),
        tokenId: s.tokenId,
        characterId: s.characterId,
        hidden: g.hidden,
      };
    }),
  );
  ctx.combatAction({ type: 'combat.add', entries });
  const tokenIds = new Set(entries.map((e) => e.tokenId));
  // Wer zu einer Gruppe stieß, hat deren Initiative schon: nicht neu würfeln.
  const ids = ctx
    .combat()
    .combatants.filter((c) => c.tokenId && tokenIds.has(c.tokenId) && c.initiative === null)
    .map((c) => c.id);
  if (ids.length > 0) ctx.combatAction({ type: 'combat.roll', ids });
  // Läuft schon ein Kampf, stoßen die Monster nur dazu.
  if (!ctx.combat().active) ctx.combatAction({ type: 'combat.start' });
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
    case 'encounter.start':
      startEncounter(ctx, own(msg.id), msg.lang);
      return;
  }
}
