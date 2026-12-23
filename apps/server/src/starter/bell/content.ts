import {
  HOUR,
  creatureQuickRolls,
  daylightAt,
  type Calendar,
  type Macro,
  type PlanTarget,
} from '@vtt/shared';
import { LAYOUT_CELL, type MapLayout } from '@vtt/shared/mapgen';
import {
  area,
  at,
  baseScene,
  passage,
  pin,
  treasure,
  water,
  type Cell,
  type Data,
  type SceneData,
  type StarterLang,
} from '../build';
import { CREATURE_KEYS, bellCreature, type CreatureKey } from './creatures';
import { INVESTIGATOR_KEYS, buildInvestigatorSheet, type InvestigatorKey } from './investigators';
import type { BellScene } from './maps';
import type { BellTexts } from './texts';

/** „Die Glocke unter dem Watt“ in der Form eines Exports (#198). */

/** Ankunft mit der letzten Fähre, kurz vor Sonnenuntergang. */
const START_TIME = 16 * HOUR;
/** Taschenlampen der Ermittler (helles Licht in Feldern). */
const FLASHLIGHT = 4;
/** Petersens Laterne steht neben ihm. */
const LANTERN = 3;

/** Ufer des Höhlensees als Vieleck (Ecken in Feldern). */
const LAKE = [
  ...[17, 2, 21, 2, 21, 3, 22, 3, 22, 4, 23, 4, 23, 5, 22, 5, 22, 6, 21, 6, 21, 7],
  ...[19, 7, 19, 6, 17, 6, 17, 5, 16, 5, 16, 3, 17, 3],
].map((n) => n * LAYOUT_CELL);

const MONTH_DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31] as const;

/** Freitag, 19. November 1926: Der Mond steht 13,4 Tage nach Neumond, also fast voll. */
const calendar = ({ months, weekdays, moon }: BellTexts['calendar']): Calendar => ({
  months: MONTH_DAYS.map((days, i) => ({ name: months[i]!, days })),
  weekdays: [...weekdays],
  leap: { month: 1, rule: 'gregorian' },
  moons: [{ name: moon, cycle: 29.530588, age: 13.4 }],
  start: { year: 1926, month: 10, day: 19, weekday: 4 },
  suffix: '',
});

function scenes(
  t: BellTexts,
  lang: StarterLang,
  maps: Record<BellScene, MapLayout>,
  dusk: number,
): SceneData[] {
  const { pins, regions, loot } = t;
  const things = (key: keyof BellTexts['loot']) => loot[key].items.map((it) => ({ ...it, qty: 1 }));
  return [
    {
      ...baseScene('inn', t.scenes.inn, 0, maps.inn),
      pins: [
        pin('landlady', [6, 3], pins.landlady, 'star'),
        pin('room', [16, 4], pins.room, 'info', 'diary'),
      ],
      regions: [passage('inn-out', regions.leaveInn, area(20, 13, 2, 1), 'chapel-road')],
      loot: [
        {
          ...{ ...at([4, 2]), title: loot.shotgun.title, icon: 'chest', state: 'hidden' },
          ...{ coins: 0, items: [treasure('coc-i-shotgun', 1, lang), ...things('shotgun')] },
        },
        {
          ...{ ...at([14, 5]), title: loot.chest.title, icon: 'chest', state: 'closed' },
          ...{ coins: 0, pickDc: 12, forceDc: 12, items: things('chest') },
        },
      ],
    },
    {
      ...baseScene('chapel', t.scenes.chapel, 1, maps.chapel),
      ...{ daylight: true, darkness: dusk, weather: 'mist' },
      pins: [
        pin('grave', [4, 8], pins.grave, 'alert'),
        pin('chapel', [11, 8], pins.chapel, 'info', 'sketch'),
        pin('hut', [22, 8], pins.hut, 'info', 'farewell'),
      ],
      regions: [
        passage('chapel-road', regions.toInn, area(0, 15, 1, 1), 'inn-out'),
        // Verborgen, sonst sähen Spieler den Ausgang schon vor der verschlossenen Tür; wirkt trotzdem.
        {
          ...passage('chapel-steps', regions.toCrypt, area(16, 5, 1, 1), 'crypt-steps'),
          visible: false,
        },
        water('chapel-surf', regions.surf, area(0, 0, 28, 1)),
      ],
      loot: [
        {
          ...{ ...at([24, 10]), title: loot.seaChest.title, icon: 'chest', state: 'closed' },
          ...{ coins: 0, pickDc: 12, forceDc: 12, items: things('seaChest') },
        },
      ],
    },
    {
      ...baseScene('crypt', t.scenes.crypt, 2, maps.crypt),
      ...{ darkness: 1, particles: 'dust' },
      crawl: { minutes: 10, tableId: 'unrest', chance: 25, every: 1 },
      pins: [
        pin('ossuary', [4, 4], pins.ossuary, 'info'),
        pin('cell', [8, 9], pins.cell, 'star'),
        pin('bell', [19, 2], pins.bell, 'alert'),
        pin('sexton', [20, 8], pins.sexton, 'star'),
      ],
      regions: [
        passage('crypt-steps', regions.toChapel, area(2, 3, 1, 1), 'chapel-steps'),
        water('crypt-flood', regions.flooded, area(11, 4, 3, 1)),
        water('crypt-lake', regions.lake, LAKE),
      ],
    },
  ];
}

/** Startfeld und Ringfarbe der Ermittler in der Gaststube. */
const SEATS: Readonly<Record<InvestigatorKey, readonly [Cell, string]>> = {
  doctor: [[5, 8], '#3b6fd8'],
  journalist: [[6, 8], '#c0392b'],
  mechanic: [[7, 8], '#d08a2e'],
  scholar: [[8, 8], '#7d4bc4'],
};

function investigators(t: BellTexts, lang: StarterLang) {
  const built = INVESTIGATOR_KEYS.map((key, sort) => {
    const { name, why } = t.investigators[key];
    const { values, items } = buildInvestigatorSheet(key, t, lang);
    const [cell, color] = SEATS[key];
    const hp = Number(values['hp']);
    const id = `hero-${key}`;
    return {
      character: {
        ...{ id, name, templateId: 'coc7', values, items, sort, folder: t.folder },
        ...{ custom: [{ label: t.whyLabel, value: why }], portrait: `portrait-${key}` },
      },
      token: {
        ...{ id: `token-${key}`, sceneId: 'inn', characterId: id, name, ...at(cell), color },
        ...{ assetId: `portrait-${key}`, size: 1, hidden: false, hp, hpMax: hp, hpVisible: true },
        light: FLASHLIGHT,
      },
    };
  });
  return { characters: built.map((h) => h.character), tokens: built.map((h) => h.token) };
}

/** Der Küster steht schon an der Glocke: Bogen und Figur, damit die Gruppe zuerst mit ihm redet. */
function sexton(t: BellTexts, lang: StarterLang) {
  const { creature } = bellCreature('sexton', t, lang);
  const { values, attacks } = creature!;
  const hp = Number(values['hp']);
  const id = 'sexton';
  return {
    character: {
      ...{ id, name: t.npcs.sexton, templateId: 'coc7', values: { hpMax: hp, ...values } },
      ...{ custom: [], portrait: 'portrait-sexton', sort: INVESTIGATOR_KEYS.length },
      quickRolls: creatureQuickRolls('coc7', { portrait: 'npc', size: 1, values, attacks }),
    },
    token: {
      ...{ id: 'token-sexton', sceneId: 'crypt', characterId: id, name: t.npcs.sexton },
      ...{ ...at([19, 7]), assetId: 'portrait-sexton', color: '#8a5a32', size: 1, hidden: false },
      ...{ hp, hpMax: hp, light: LANTERN },
    },
  };
}

const extra = (
  key: 'landlady' | 'teacher' | 'bell',
  name: string,
  sceneId: BellScene,
  cell: Cell,
  more: { hidden: boolean; size?: number; locked?: boolean },
) => ({
  ...{ id: `token-${key}`, sceneId, name, assetId: `portrait-${key}`, color: '#2e8b57' },
  ...{ size: 1, ...more, ...at(cell) },
});

const group = (key: CreatureKey, count: number, cell: Cell) => ({
  ...{ entryId: `creature-${key}`, count, ...at(cell), formation: 'line' as const },
  ...{ hidden: false, assetId: `portrait-${key}` },
});

function plan(p: BellTexts['plan']) {
  const step = (key: keyof BellTexts['plan'], kind?: PlanTarget, id?: string) => ({
    ...{ id: `step-${key}`, text: p[key], done: false },
    target: kind && id ? { kind, id } : null,
  });
  return [
    step('assign'),
    step('inn', 'scene', 'inn'),
    step('welcome', 'handout', 'welcome'),
    step('letter', 'handout', 'letter'),
    step('rumours', 'table', 'rumours'),
    step('chronicle', 'handout', 'chronicle'),
    step('diary', 'handout', 'diary'),
    step('chapel', 'scene', 'chapel'),
    step('grave', 'encounter', 'grave'),
    step('farewell', 'handout', 'farewell'),
    step('sketch', 'handout', 'sketch'),
    step('crypt', 'scene', 'crypt'),
    step('visions', 'table', 'visions'),
    step('finale', 'encounter', 'finale'),
    step('ending', 'note', 'ending'),
  ];
}

/** Makroleiste der SL: Stabilitätswürfe und häufige Proben für die ganze Gruppe mit einem Klick. */
function macros(m: BellTexts['macros']): Macro[] {
  const request = (key: keyof BellTexts['macros'], field: string, more = {}): Macro => ({
    ...{ kind: 'request', label: m[key], templateId: 'coc7', field },
    ...more,
  });
  const sanity = (key: keyof BellTexts['macros'], success: string, fail: string) =>
    request(key, 'san', { sanity: { success, fail } });
  return [
    sanity('grave', '0', '1d3'),
    sanity('drowned', '0', '1d6'),
    sanity('bell', '1', '1d4+1'),
    sanity('listener', '1d3', '1d10'),
    request('spot', 'spot'),
    request('listen', 'listen'),
    request('library', 'library'),
    request('psychology', 'psychology', { blind: true }),
    request('luck', 'luck'),
    { kind: 'table', label: m.unrest, tableId: 'unrest', hidden: true },
  ];
}

const HANDOUTS = ['welcome', 'letter', 'chronicle', 'diary', 'sketch', 'farewell'] as const;
const NOTES = ['start', 'rules', 'inn', 'chapel', 'crypt', 'ending'] as const;
const NOTE_SCENE: Readonly<Record<(typeof NOTES)[number], BellScene | null>> = {
  ...{ start: null, rules: null, inn: 'inn', chapel: 'chapel', crypt: 'crypt', ending: 'crypt' },
};
/** Notizen und Szenen teilen sich Namen: Nur das Ziel im Ablaufplan heißt ohne Zusatz. */
const noteId = (key: (typeof NOTES)[number]) => (key === 'ending' ? key : `note-${key}`);

export function bellContent(
  t: BellTexts,
  lang: StarterLang,
  maps: Record<BellScene, MapLayout>,
): Data {
  const party = investigators(t, lang);
  const keeper = sexton(t, lang);
  const dates = calendar(t.calendar);
  const dusk = daylightAt(START_TIME, dates).darkness;
  return {
    format: 'vtt-adventure',
    version: 1,
    adventure: {
      name: t.name,
      activeSceneId: 'inn',
      time: { seconds: START_TIME, shown: true },
      calendar: { calendar: dates, events: [] },
      plan: plan(t.plan),
      quests: (['teacher', 'bell'] as const).map((id) => ({
        ...{ id, title: t.quests[id].title, text: t.quests[id].body },
        ...{ status: 'open' as const, shown: false },
      })),
    },
    assets: [],
    scenes: scenes(t, lang, maps, dusk),
    tokens: [
      ...party.tokens,
      extra('landlady', t.npcs.landlady, 'inn', [5, 3], { hidden: false }),
      extra('teacher', t.npcs.teacher, 'crypt', [9, 10], { hidden: true }),
      // Zwei Felder groß: Mitte liegt auf einem Gitterkreuz.
      extra('bell', t.npcs.bell, 'crypt', [19.5, 3.5], { hidden: false, size: 2, locked: true }),
      keeper.token,
    ],
    characters: [...party.characters, keeper.character],
    handouts: HANDOUTS.map((key) => ({
      ...{ id: key, ...t.handouts[key], assetId: key === 'sketch' ? 'picture-sketch' : null },
      visibility: 'none' as const,
    })),
    notes: NOTES.map((key) => ({ id: noteId(key), ...t.notes[key], sceneId: NOTE_SCENE[key] })),
    rollTables: (['rumours', 'unrest', 'visions'] as const).map((id) => ({
      ...{ id, name: t.tables[id].name, rows: [...t.tables[id].rows], once: id !== 'unrest' },
    })),
    clocks: [
      { id: 'clock', name: t.clock, segments: 6, filled: 0, visible: false, playersCanEdit: false },
    ],
    compendium: CREATURE_KEYS.map((key) => bellCreature(key, t, lang)),
    encounters: [
      {
        id: 'grave',
        sceneId: 'chapel',
        name: t.encounters.grave,
        groups: [group('drowned', 1, [5, 8])],
      },
      {
        ...{ id: 'finale', sceneId: 'crypt', name: t.encounters.finale },
        groups: [group('drowned', 2, [17, 6]), { ...group('drowned', 1, [22, 3]), fromRound: 3 }],
      },
    ],
    macros: macros(t.macros),
  };
}
