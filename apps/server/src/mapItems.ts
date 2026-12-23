import {
  LOOT_MAX,
  MAX_ENCOUNTERS,
  REGIONS_MAX,
  entryPortrait,
  type EncounterGroup,
  type LootPile,
  type Region,
} from '@vtt/shared';
import {
  LAYOUT_CELL,
  type LayoutEncounter,
  type LayoutItem,
  type LayoutLoot,
  type LayoutTrap,
} from '@vtt/shared/mapgen';
import type { Db } from './db';
import { newId } from './db';
import { getOne, toScene, type AssetRow } from './repo';
import { findEntry } from './compendium';
import { checkDice } from './regions';
import { ensurePortrait } from './samples';
import { ActionError } from './actions';

/**
 * Inhalt eines Bauplans (Zufallsverlies) in die Szene übernehmen: Fallen als unsichtbare Regionen,
 * Truhen als verborgene Beute, Monster als Begegnungen. Spieler sehen davon nichts.
 */

interface Content {
  regions: Region[];
  loot: LootPile[];
  encounters: { name: string; groups: EncounterGroup[] }[];
}

const only = <K extends LayoutItem['kind']>(items: readonly LayoutItem[], kind: K) =>
  items.filter((i): i is Extract<LayoutItem, { kind: K }> => i.kind === kind);

const centre = (cell: number): number => Math.round((cell + 0.5) * LAYOUT_CELL);

function trapRegion(t: LayoutTrap): Region {
  const [x0, y0] = [t.x * LAYOUT_CELL, t.y * LAYOUT_CELL];
  const [x1, y1] = [x0 + LAYOUT_CELL, y0 + LAYOUT_CELL];
  const { ability, dc, damage, damageType, condition, rounds } = t;
  return {
    id: newId(),
    name: t.name,
    points: [x0, y0, x1, y0, x1, y1, x0, y1],
    effect: 'trap',
    visible: false,
    trap: {
      ...{ ability, dc, damage, damageType, half: true, once: true, armed: true },
      // Suchen und Entschärfen so schwer wie das Ausweichen.
      ...{ findDc: dc, disarmDc: dc },
      ...(condition ? { condition } : {}),
      ...(condition && rounds ? { rounds } : {}),
    },
    targetId: null,
    soundId: null,
    volume: 0.8,
  };
}

const lootPile = (l: LayoutLoot): LootPile => ({
  id: newId(),
  x: centre(l.x),
  y: centre(l.y),
  title: l.name,
  icon: 'chest',
  state: 'hidden',
  coins: l.coins,
  items: l.items.map((it) => ({ ...it, id: newId() })),
  rev: 1,
});

function checkLimits(
  db: Db,
  advId: string,
  sceneId: string | undefined,
  { regions, loot }: Pick<Content, 'regions' | 'loot'>,
  encounters: number,
): void {
  const scene = sceneId ? getOne(db, 'scenes', toScene, sceneId, advId) : null;
  if ((scene?.regions.length ?? 0) + regions.length > REGIONS_MAX)
    throw new ActionError('tooManyRegions');
  if ((scene?.loot.length ?? 0) + loot.length > LOOT_MAX) throw new ActionError('tooManyLoot');
  const { n } = db
    .prepare('SELECT COUNT(*) AS n FROM encounters WHERE adventure_id = ?')
    .get(advId) as { n: number };
  if (encounters > 0 && Number(n) + encounters > MAX_ENCOUNTERS)
    throw new ActionError('tooManyEncounters');
}

/** Bilder der Monster: eigenes Bild des Eintrags, sonst gemaltes Porträt (einmal je Abenteuer). */
async function monsterImages(
  db: Db,
  dataDir: string,
  advId: string,
  encounters: readonly LayoutEncounter[],
) {
  const entries = [...new Set(encounters.flatMap((e) => e.groups.map((g) => g.entryId)))].map(
    (id) => {
      const entry = findEntry(db, advId, id);
      if (!entry) throw new ActionError('notFound', { what: 'compendium' });
      if (entry.kind !== 'monster') throw new ActionError('notAMonster');
      return entry;
    },
  );
  const images = new Map<string, string | null>();
  const portraits: AssetRow[] = [];
  for (const entry of entries) {
    const kind = entryPortrait(entry);
    if (entry.assetId || !kind) {
      images.set(entry.id, entry.assetId);
      continue;
    }
    const { row, created } = await ensurePortrait(db, dataDir, advId, kind);
    images.set(entry.id, row.id);
    if (created) portraits.push(row);
  }
  return { images, portraits };
}

/** Prüft den Inhalt und bereitet ihn auf; schreibt außer neuen Porträts noch nichts. */
export async function prepareItems(
  db: Db,
  dataDir: string,
  advId: string,
  items: readonly LayoutItem[],
  sceneId: string | undefined,
): Promise<{ portraits: AssetRow[]; content: Content }> {
  const traps = only(items, 'trap');
  for (const t of traps) if (t.damage) checkDice(t.damage);
  const regions = traps.map(trapRegion);
  const loot = only(items, 'loot').map(lootPile);
  const planned = only(items, 'encounter');
  checkLimits(db, advId, sceneId, { regions, loot }, planned.length);
  const { images, portraits } = await monsterImages(db, dataDir, advId, planned);
  const encounters = planned.map((e) => ({
    name: e.name || 'Begegnung',
    groups: e.groups.map((g): EncounterGroup => ({
      ...{ entryId: g.entryId, count: g.count, x: centre(e.x), y: centre(e.y) },
      ...{ formation: 'cluster', hidden: true, assetId: images.get(g.entryId) ?? null },
    })),
  }));
  return { portraits, content: { regions, loot, encounters } };
}

/** Schreibt den Inhalt zur Szene dazu; liefert die neuen Begegnungen. */
export function insertItems(db: Db, advId: string, sceneId: string, content: Content): string[] {
  const scene = getOne(db, 'scenes', toScene, sceneId, advId);
  if (!scene) return [];
  // Noch einmal: Während des Zeichnens kann eine zweite Spielleitung etwas angelegt haben.
  checkLimits(db, advId, sceneId, content, content.encounters.length);
  if (content.regions.length > 0 || content.loot.length > 0)
    db.prepare('UPDATE scenes SET regions = ?, loot = ? WHERE id = ?').run(
      JSON.stringify([...scene.regions, ...content.regions]),
      JSON.stringify([...scene.loot, ...content.loot]),
      sceneId,
    );
  return content.encounters.map((e) => {
    const id = newId();
    db.prepare(
      'INSERT INTO encounters (id, adventure_id, scene_id, name, groups, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
    ).run(id, advId, sceneId, e.name, JSON.stringify(e.groups), Date.now());
    return id;
  });
}
