import {
  DEFAULT_EDITION,
  HOUR,
  daylightAt,
  entryPortrait,
  metersToCells,
  presetEntryIds,
  wareOfEntry,
  type Edition,
  type PlanTarget,
} from '@vtt/shared';
import { LAYOUT_CELL, type MapLayout } from '@vtt/shared/mapgen';
import {
  GRID,
  PLAIN,
  area,
  at,
  baseScene,
  entryOf,
  passage,
  pin,
  srdId,
  treasure,
  water,
  type Cell,
  type Data,
  type SceneData,
  type StarterLang,
} from './build';
import { HERO_KEYS, buildHero, type HeroKey } from './heroes';
import type { StarterTexts } from './texts';

/** Einstiegsabenteuer in der Form eines Exports: Kennungen sind sprechend, beim Einfügen entstehen neue. */

type SceneKey = 'inn' | 'mill' | 'shrine';

/** Später Nachmittag: Bis zur Mühle wird es dämmrig. */
const START_TIME = 16 * HOUR;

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

function scenes(
  t: StarterTexts,
  lang: StarterLang,
  maps: Record<SceneKey, MapLayout>,
  edition: Edition,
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
            treasure(srdId('i', 'potion-healing', edition), 1, lang),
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
            treasure(srdId('i', 'potion-healing', edition), 1, lang),
          ],
        },
        {
          ...{ ...at([19, 4]), title: loot.gift, icon: 'sack', state: 'hidden', coins: 0 },
          items: [treasure(srdId('i', 'cloak-of-protection', edition), 1, lang)],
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

function heroes(t: StarterTexts, lang: StarterLang, edition: Edition) {
  const built = HERO_KEYS.map((key, sort) => {
    const { name, why } = t.heroes[key];
    const { values, items } = buildHero(key, t, lang, edition);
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

function shop(t: StarterTexts, lang: StarterLang, edition: Edition) {
  const wares = [...presetEntryIds('general', edition), srdId('i', 'potion-healing', edition)].map(
    (id) => ({
      ...wareOfEntry(entryOf(id, lang)),
      id: `ware-${id}`,
    }),
  );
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
  edition: Edition = DEFAULT_EDITION,
): Data {
  const party = heroes(t, lang, edition);
  return {
    format: 'vtt-adventure',
    version: 1,
    adventure: {
      name: t.name,
      edition,
      activeSceneId: 'inn',
      time: { seconds: START_TIME, shown: true },
      shops: [shop(t, lang, edition)],
      plan: plan(t.plan),
      quests: (['miller', 'bowl'] as const).map((id) => ({
        ...{ id, title: t.quests[id].title, text: t.quests[id].body },
        ...{ status: 'open' as const, shown: false },
      })),
    },
    assets: [],
    scenes: scenes(t, lang, maps, edition),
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
        groups: [encounterGroup(srdId('m', 'bandit', edition), 3, [9, 8])],
      },
      {
        ...{ id: 'guards', sceneId: 'shrine', name: t.encounters.guards },
        groups: [encounterGroup(srdId('m', 'skeleton', edition), 2, [4, 5])],
      },
      {
        ...{ id: 'drowned', sceneId: 'shrine', name: t.encounters.drowned },
        groups: [
          encounterGroup(srdId('m', 'zombie', edition), 2, [19, 6]),
          { ...encounterGroup(srdId('m', 'skeleton', edition), 1, [19, 8]), fromRound: 3 },
        ],
      },
    ],
    drawings: millwheel(),
  };
}
