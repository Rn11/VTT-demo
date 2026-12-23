import {
  EMPTY_FOG,
  HOUR,
  builtinEntry,
  daylightAt,
  entryPortrait,
  entryToSheetItem,
  itemStats,
  localizeEntry,
  metersToCells,
  presetEntryIds,
  statsField,
  wareOfEntry,
  type CompendiumEntry,
  type PartyItemInput,
  type PlanTarget,
  type RegionInput,
} from '@vtt/shared';
import { LAYOUT_CELL, layoutWalls, type MapLayout } from '@vtt/shared/mapgen';
import type { z } from 'zod';
import type { exportSchema } from '../exporter';
import { layoutDoors, mergeLights } from '../mapbuild';
import { HERO_KEYS, buildHero, type HeroKey } from './heroes';
import type { StarterTexts, Titled } from './texts';

/** Einstiegsabenteuer in der Form eines Exports: Kennungen sind sprechend, beim Einfügen entstehen neue. */

export type StarterLang = 'de' | 'en';
type Data = z.input<typeof exportSchema>;
type SceneData = Data['scenes'][number];
type SceneKey = 'inn' | 'mill' | 'shrine';
type Cell = readonly [x: number, y: number];

/** Später Nachmittag: Bis zur Mühle wird es dämmrig. */
const START_TIME = 16 * HOUR;
/** Feld und Einheit der Karten (Vorgabe neuer Szenen). */
const GRID = { gridDistance: 1.5, gridUnit: 'm' } as const;

/** Mitte eines Felds in Kartenpixeln. */
const mid = (cell: number): number => Math.round((cell + 0.5) * LAYOUT_CELL);
const at = ([x, y]: Cell) => ({ x: mid(x), y: mid(y) });

/** Rechteck in Feldern als Vieleck. */
function area(x: number, y: number, w: number, h: number): number[] {
  const [x0, y0, x1, y1] = [x, y, x + w, y + h].map((n) => n * LAYOUT_CELL) as [
    ...[number, number, number, number],
  ];
  return [x0, y0, x1, y0, x1, y1, x0, y1];
}

function entryOf(id: string, lang: StarterLang): CompendiumEntry {
  const entry = builtinEntry(id);
  if (!entry) throw new Error(`Kompendium-Eintrag ${id} fehlt`);
  const local = localizeEntry(entry, lang);
  return lang === 'en' ? { ...local, name: entry.nameEn || entry.name } : local;
}

/** Gegenstand aus dem Kompendium als Beute, mit seinen Werten. */
function treasure(id: string, qty: number, lang: StarterLang): PartyItemInput {
  const it = entryToSheetItem(entryOf(id, lang));
  return { name: it.name, qty, note: it.note, ...statsField(itemStats(it)) };
}

const pin = (
  key: string,
  cell: Cell,
  { title, body }: Titled,
  icon: 'info' | 'door' | 'star' | 'alert' | 'secret',
  handoutId: string | null = null,
) => ({
  ...at(cell),
  ...{ id: `pin-${key}`, title, text: body, icon, visible: false, handoutId },
});

const PLAIN = { trap: null, targetId: null, soundId: null, volume: 0.8 } as const;

/** Ausgang, der die ganze Gruppe in eine andere Szene mitnimmt. */
const passage = (id: string, name: string, points: number[], targetId: string) =>
  ({
    ...PLAIN,
    id,
    name,
    points,
    effect: 'teleport',
    visible: true,
    targetId,
    group: true,
  }) satisfies RegionInput;

const water = (id: string, name: string, points: number[]) =>
  ({ ...PLAIN, id, name, points, effect: 'difficult', visible: true }) satisfies RegionInput;

/** Kennung des gemalten Porträts zu einem Monster (`index.ts` legt die Bilder an). */
export function monsterPicture(entryId: string): string {
  const kind = entryPortrait(entryOf(entryId, 'de'));
  if (!kind) throw new Error(`Kein Porträt für ${entryId}`);
  return `monster-${kind}`;
}

const encounterGroup = (entryId: string, count: number, cell: Cell) => ({
  ...{
    entryId,
    count,
    ...at(cell),
    formation: 'line' as const,
    hidden: false,
    assetId: monsterPicture(entryId),
  },
});

function baseScene(id: SceneKey, name: string, sort: number, layout: MapLayout) {
  return {
    ...{ id, name, sort, layout, mapAssetId: `map-${id}`, ...GRID },
    mapWidth: layout.w * LAYOUT_CELL,
    mapHeight: layout.h * LAYOUT_CELL,
    gridSize: LAYOUT_CELL,
    gridVisible: true,
    walls: layoutWalls(layout),
    doors: layoutDoors(layout),
    lights: mergeLights(layout, []),
    fog: EMPTY_FOG,
  } satisfies SceneData;
}

function scenes(
  t: StarterTexts,
  lang: StarterLang,
  maps: Record<SceneKey, MapLayout>,
): SceneData[] {
  const { pins, regions, loot } = t;
  return [
    {
      ...baseScene('inn', t.scenes.inn, 0, maps.inn),
      pins: [
        pin('host', [22, 9], pins.host, 'star'),
        pin('merchant', [3, 6], pins.merchant, 'alert'),
      ],
      regions: [passage('inn-out', regions.leaveInn, area(8, 17, 4, 1), 'mill-road')],
    },
    {
      ...baseScene('mill', t.scenes.mill, 1, maps.mill),
      ...{ daylight: true, darkness: daylightAt(START_TIME, null).darkness, weather: 'rain' },
      pins: [
        pin('wheel', [18, 8], pins.wheel, 'info'),
        pin('grinding', [8, 7], pins.grinding, 'info', 'slip'),
        pin('chamber', [14, 6], pins.chamber, 'info', 'debt'),
      ],
      regions: [
        passage('mill-road', regions.toInn, area(0, 12, 1, 2), 'inn-out'),
        passage('mill-steps', regions.toShrine, area(12, 8, 1, 1), 'shrine-steps'),
        water('mill-brook-north', regions.brook, area(19, 0, 2, 12)),
        water('mill-brook-south', regions.brook, area(19, 14, 2, 4)),
      ],
      loot: [
        {
          ...{ ...at([16, 5]), title: loot.chest.title, icon: 'chest', state: 'closed' },
          ...{ coins: 12, pickDc: 12, forceDc: 13 },
          items: [
            { name: loot.chest.diary, qty: 1, note: loot.chest.diaryNote },
            treasure('srd-i-potion-healing', 1, lang),
          ],
        },
      ],
    },
    {
      ...baseScene('shrine', t.scenes.shrine, 2, maps.shrine),
      ...{ darkness: 1, particles: 'dust' },
      crawl: { minutes: 10, tableId: 'unrest', chance: 17, every: 1 },
      pins: [
        pin('tomb', [4, 5], pins.tomb, 'alert'),
        pin('well', [13, 8], pins.well, 'secret', 'sketch'),
        pin('hideout', [12, 11], pins.hideout, 'star'),
        pin('altar', [19, 4], pins.altar, 'star'),
      ],
      regions: [
        passage('shrine-steps', regions.toMill, area(3, 16, 1, 1), 'mill-steps'),
        water('shrine-pool', regions.pool, area(12, 4, 3, 2)),
        {
          ...{ ...PLAIN, id: 'shrine-trap', name: regions.trap, points: area(9, 6, 1, 1) },
          ...{ effect: 'trap', visible: false },
          trap: {
            ...{ ability: 'dex', dc: 12, half: true, damage: '1d6', damageType: 'piercing' },
            ...{ once: true, armed: true, auto: true, findDc: 12, disarmDc: 12 },
          },
        },
      ],
      loot: [
        {
          ...{ ...at([14, 14]), title: loot.niche.title, icon: 'chest', state: 'hidden' },
          ...{ coins: 18, pickDc: 11, forceDc: 12 },
          items: [
            { name: loot.niche.brooch, qty: 1, note: loot.niche.broochNote },
            treasure('srd-i-potion-healing', 1, lang),
          ],
        },
        {
          ...{ ...at([19, 4]), title: loot.gift, icon: 'sack', state: 'hidden', coins: 0 },
          items: [treasure('srd-i-cloak-of-protection', 1, lang)],
        },
      ],
    },
  ];
}

/** Startfeld und Ringfarbe der Helden im Gasthaus. */
const HERO_SEATS: Readonly<Record<HeroKey, readonly [Cell, string]>> = {
  fighter: [[5, 14], '#d08a2e'],
  cleric: [[6, 14], '#3b6fd8'],
  rogue: [[7, 14], '#c0392b'],
  wizard: [[8, 14], '#7d4bc4'],
};

function heroes(t: StarterTexts, lang: StarterLang) {
  const built = HERO_KEYS.map((key, sort) => {
    const { name, why } = t.heroes[key];
    const { values, items } = buildHero(key, t, lang);
    const [cell, color] = HERO_SEATS[key];
    const hp = Number(values['hp']);
    const id = `hero-${key}`;
    return {
      character: {
        ...{ id, name, templateId: 'dnd5e', values, items, sort, folder: t.heroFolder },
        ...{ custom: [{ label: t.whyLabel, value: why }], portrait: `portrait-${key}` },
      },
      token: {
        ...{ id: `token-${key}`, sceneId: 'inn', characterId: id, name, ...at(cell), color },
        ...{ assetId: `portrait-${key}`, size: 1, hidden: false, hp, hpMax: hp, hpVisible: true },
        darkvision: metersToCells(GRID, Number(values['darkvision'] ?? 0)),
      },
    };
  });
  return { characters: built.map((h) => h.character), tokens: built.map((h) => h.token) };
}

const npc = (
  key: 'host' | 'merchant' | 'miller',
  name: string,
  sceneId: SceneKey,
  cell: Cell,
  hidden: boolean,
) => ({
  ...{ id: `token-${key}`, sceneId, name, assetId: `portrait-${key}`, color: '#2e8b57' },
  ...{ ...at(cell), size: 1, hidden },
});

/** Schaufelrad am Bach: Das Kartenbild kennt keins. */
function millwheel(): NonNullable<Data['drawings']> {
  const [left, right, top, bottom] = [18.4, 20.4, 5.2, 8.8].map((n) => n * LAYOUT_CELL) as [
    ...[number, number, number, number],
  ];
  const PADDLES = 6;
  const step = (bottom - top) / PADDLES;
  const wood = { sceneId: 'mill', color: '#5e3818', text: '', gmOnly: false };
  return [
    { ...wood, id: 'wheel', kind: 'rect', points: [left, top, right, bottom], width: 10 },
    ...Array.from({ length: PADDLES - 1 }, (_, i) => {
      const y = top + step * (i + 1);
      const points = [left, y, right, y];
      return { ...wood, id: `wheel-${i}`, kind: 'line' as const, points, width: 6 };
    }),
  ];
}

function shop(t: StarterTexts, lang: StarterLang) {
  const wares = [...presetEntryIds('general'), 'srd-i-potion-healing'].map((id) => ({
    ...wareOfEntry(entryOf(id, lang)),
    id: `ware-${id}`,
  }));
  return { id: 'shop', name: t.shop, open: false, buyPct: 100, sellPct: 50, wares };
}

function plan(p: StarterTexts['plan']) {
  const step = (key: keyof StarterTexts['plan'], kind?: PlanTarget, id?: string) => ({
    ...{ id: `step-${key}`, text: p[key], done: false },
    target: kind && id ? { kind, id } : null,
  });
  return [
    step('assign'),
    step('inn', 'scene', 'inn'),
    step('welcome', 'handout', 'welcome'),
    step('rumours', 'table', 'rumours'),
    step('leave'),
    step('mill', 'scene', 'mill'),
    step('thugs', 'encounter', 'thugs'),
    step('slip', 'handout', 'slip'),
    step('debt', 'handout', 'debt'),
    step('shrine', 'scene', 'shrine'),
    step('guards', 'encounter', 'guards'),
    step('sketch', 'handout', 'sketch'),
    step('drowned', 'encounter', 'drowned'),
    step('ending', 'note', 'ending'),
  ];
}

const handouts = (t: StarterTexts) =>
  (['welcome', 'slip', 'debt', 'sketch'] as const).map((key) => ({
    ...{ id: key, ...t.handouts[key], assetId: key === 'sketch' ? 'picture-sketch' : null },
    visibility: 'none' as const,
  }));

const notes = (t: StarterTexts) =>
  (['start', 'inn', 'mill', 'shrine', 'ending'] as const).map((key) => ({
    ...{ id: key === 'ending' ? key : `note-${key}`, ...t.notes[key] },
    sceneId: key === 'start' ? null : key === 'ending' ? 'shrine' : key,
  }));

export function starterContent(
  t: StarterTexts,
  lang: StarterLang,
  maps: Record<SceneKey, MapLayout>,
): Data {
  const party = heroes(t, lang);
  return {
    format: 'vtt-adventure',
    version: 1,
    adventure: {
      name: t.name,
      activeSceneId: 'inn',
      time: { seconds: START_TIME, shown: true },
      shops: [shop(t, lang)],
      plan: plan(t.plan),
      quests: (['miller', 'bowl'] as const).map((id) => ({
        ...{ id, title: t.quests[id].title, text: t.quests[id].body },
        ...{ status: 'open' as const, shown: false },
      })),
    },
    assets: [],
    scenes: scenes(t, lang, maps),
    tokens: [
      ...party.tokens,
      npc('host', t.npcs.host, 'inn', [21, 9], false),
      npc('merchant', t.npcs.merchant, 'inn', [3, 7], false),
      npc('miller', t.npcs.miller, 'shrine', [11, 11], true),
    ],
    characters: party.characters,
    handouts: handouts(t),
    notes: notes(t),
    rollTables: (['rumours', 'unrest', 'debris'] as const).map((id) => ({
      ...{ id, name: t.tables[id].name, rows: [...t.tables[id].rows], once: id === 'rumours' },
    })),
    clocks: [
      { id: 'clock', name: t.clock, segments: 6, filled: 0, visible: false, playersCanEdit: false },
    ],
    encounters: [
      {
        ...{ id: 'thugs', sceneId: 'mill', name: t.encounters.thugs },
        groups: [encounterGroup('srd-m-bandit', 3, [9, 8])],
      },
      {
        ...{ id: 'guards', sceneId: 'shrine', name: t.encounters.guards },
        groups: [encounterGroup('srd-m-skeleton', 2, [4, 5])],
      },
      {
        ...{ id: 'drowned', sceneId: 'shrine', name: t.encounters.drowned },
        groups: [
          encounterGroup('srd-m-zombie', 2, [19, 6]),
          { ...encounterGroup('srd-m-skeleton', 1, [19, 8]), fromRound: 3 },
        ],
      },
    ],
    drawings: millwheel(),
  };
}
