import { describe, expect, it } from 'vitest';
import {
  MB_CLASSES,
  MB_CLASS_KEYS,
  MB_GEAR,
  MB_GIFT_NAMES,
  MB_WEAPONS,
  buildMorkBorg,
  checkRoll,
  mbAbilityChange,
  mbBreakWeapon,
  mbEntryItem,
  mbEntryOf,
  mbGiftsWith,
  mbHandsFull,
  mbImprove,
  mbLoad,
  mbMayEase,
  mbMendWeapon,
  mbRescues,
  mbRest,
  restSheet,
  rollDice,
  type Character,
  type CheckResult,
  type SheetItem,
} from '../src';

const seq =
  (...n: number[]) =>
  () =>
    n.shift()!;
const item = (name: string, extra: Partial<SheetItem> = {}): SheetItem => ({
  kind: 'item',
  name,
  qty: 1,
  note: '',
  roll: '',
  uses: null,
  usesMax: null,
  ...extra,
});
const hero = (items: SheetItem[] = [], values: Character['values'] = {}) => ({
  id: 'c1',
  templateId: 'morkborg',
  values,
  items,
  quickRolls: [] as Character['quickRolls'],
});

describe('Mörk Borg: Verbessern', () => {
  it('bis +1 misslingt nur die 1, darüber muss der Wurf den Wert erreichen', () => {
    expect(mbAbilityChange(-3, 1)).toBe(0);
    expect(mbAbilityChange(-3, 2)).toBe(1);
    expect(mbAbilityChange(1, 1)).toBe(-1);
    expect(mbAbilityChange(1, 2)).toBe(1);
    expect(mbAbilityChange(4, 3)).toBe(-1);
    expect(mbAbilityChange(4, 4)).toBe(1);
    expect(mbAbilityChange(6, 6)).toBe(0);
  });

  it('von Hand höher eingetragene Werte sinken nicht auf die Grenze', () => {
    expect(mbAbilityChange(30, 6)).toBe(-1);
    expect(mbAbilityChange(-10, 1)).toBe(0);
  });

  it('Silber zählt dazu; ohne TP und in anderen Systemen nichts', () => {
    const r = mbImprove(hero([], { silver: 5 }), seq(1, 1, 1, 1, 4, 3, 3, 3))!;
    expect(r).toMatchObject({ hp: 0, silver: 9, scroll: null, values: { silver: 14 } });
    expect(r.values).not.toHaveProperty('hpMax');
    expect(mbImprove({ templateId: 'dnd5e', values: {} }, seq())).toBeNull();
  });
});

describe('Mörk Borg: Last', () => {
  it('Stärke + 8; Kleinkram stapelt, Behälter zählen nicht', () => {
    const items = [
      item('Rucksack'),
      item('Fackel', { qty: 4 }),
      item('Seil'),
      item('Pfeile', { qty: 21 }),
    ];
    expect(mbLoad(hero(items, { strength: -2 }))).toEqual({
      used: 4,
      max: 6,
      over: false,
      stuck: false,
    });
    expect(mbLoad({ ...hero(items), templateId: 'dnd5e' })).toBeNull();
  });

  it('zu viel erschwert Stärke und Gewandtheit; Esel und Knappe helfen', () => {
    const heavy = [item('Steine', { qty: 9 })];
    const c = hero(heavy, { strength: 0, agility: 1, presence: 1 });
    expect(checkRoll('2014', c, 'strength')!.expression).toMatch(/-2$/);
    expect(checkRoll('2014', c, 'agility')!.expression).toMatch(/-2$/);
    expect(checkRoll('2014', c, 'presence')!.expression).not.toMatch(/-2/);
    expect(mbLoad(hero([...heavy, item('Störrischer Esel')]))).toMatchObject({ used: 9, max: 18 });
    const squire = item('Treuer Knappe', { kind: 'ability' });
    expect(mbLoad(hero([...heavy, squire]))).toMatchObject({ max: 16, over: false });
  });

  it('kein frisch gewürfelter Held startet mehr als doppelt beladen', () => {
    const built = buildMorkBorg({
      scores: { strength: 3, agility: 10, presence: 10, toughness: 10 },
      cls: 'nobody',
      boosts: [],
      gift: null,
      body: 0,
      flaw: 0,
      habit: 0,
      weapon: 0,
      armor: 0,
      container: 3,
      tool: 0,
      oddity: 0,
      powers: [],
      hp: 4,
      powersLeft: 1,
      omens: 1,
      silver: 10,
      food: 4,
    });
    expect(mbLoad(hero(built.items, built.values))).toMatchObject({ over: false });
  });
});

describe('Mörk Borg: Waffen', () => {
  it('Zweihänder aus Kompendium und Waffenfeld; weggesteckt sind die Hände frei', () => {
    for (const lang of ['de', 'en'] as const) {
      const two = MB_WEAPONS.map((w) => mbEntryItem(mbEntryOf('i', w.key), 1, lang)).filter((it) =>
        mbHandsFull(hero([it])),
      );
      expect(two).toHaveLength(1);
      expect(mbHandsFull(hero([{ ...two[0]!, equipped: false }]))).toBe(false);
    }
    expect(mbHandsFull(hero([], { weapon: 'Zweihänder W10' }))).toBe(true);
    expect(mbHandsFull(hero([], { weapon: 'Dolch W4' }))).toBe(false);
  });

  it('zerbrechen und flicken; Klauen zerbrechen nicht, Ersetztes bleibt', () => {
    const c = hero([], { weapon: 'Flegel W8' });
    const broken = mbBreakWeapon(c, 'Flegel')!;
    expect(mbBreakWeapon({ ...c, ...broken }, 'Flegel')).toBeNull();
    expect(mbMendWeapon({ ...c, ...broken }, 'Flegel', broken.broke)!.values).toEqual(c.values);
    expect(mbMendWeapon(c, 'Flegel', broken.broke)).toBeNull();
    expect(mbBreakWeapon(c, 'Klauen')).toBeNull();
    const armed = hero([item('Beil', { roll: '1d6', weapon: 'str' })]);
    const lost = mbBreakWeapon(armed, 'Beil')!;
    expect(lost.items![0]!.qty).toBe(0);
    expect(mbMendWeapon({ ...armed, ...lost }, 'Beil', lost.broke)!.items).toEqual(armed.items);
    expect(mbMendWeapon(armed, 'Beil', lost.broke)).toBeNull();
  });
});

describe('Mörk Borg: Gaben', () => {
  it('jeder Name steht in den Klassen oder im Kompendium', () => {
    const known = new Set([
      ...MB_CLASS_KEYS.flatMap((k) => MB_CLASSES[k].gifts.map((g) => g.name.join('|'))),
      ...MB_GEAR.map((g) => g.name.join('|')),
    ]);
    for (const names of MB_GIFT_NAMES) expect(known).toContain(names.join('|'));
  });

  it('Heilmittel füllen sich nachts nicht auf, Gaben „einmal am Tag“ schon', () => {
    const spent = { uses: 0, usesMax: 2 };
    const c = hero([item('Bitterwurz', { ...spent, roll: '1d6' }), item('Brandbibel', spent)]);
    expect(restSheet('2014', c, 'long').items.map((it) => it.uses)).toEqual([0, 2]);
    expect(mbGiftsWith(c, 'heal')).toEqual([]);
  });

  it('Seuchenfest: Eine Entzündung zehrt nicht', () => {
    const values = { hp: 3, hpMax: 9, infected: true };
    expect(mbRest(hero([], values), 'short', seq(2)).hp).toBe(0);
    const tough = hero([item('Seuchenfest', { kind: 'ability' })], values);
    expect(mbRest(tough, 'short', seq(2)).hp).toBe(2);
  });

  it('Omen und Gaben nur an misslungenen Proben, bei verdeckter DR immer', () => {
    const vow = item('Haltung bewahren', { kind: 'ability', uses: 1, usesMax: 1 });
    const c = hero([vow]);
    const failed = (n: number, extra: Partial<CheckResult> = {}) => ({
      check: {
        templateId: 'morkborg',
        field: 'toughness',
        dc: 12,
        targets: [
          { characterId: 'c1', name: '', outcome: 'fail' as const, roll: rollDice('d20', seq(n)) },
        ],
        ...extra,
      },
    });
    expect(mbMayEase(c, failed(8))).toBe(true);
    expect(mbMayEase(c, failed(7))).toBe(false);
    expect(mbMayEase(c, failed(2, { dcHidden: true }))).toBe(true);
    expect(mbMayEase(c, failed(1, { dcHidden: true, power: { name: 'x' } }))).toBe(false);
    expect(mbRescues(c, failed(2))).toEqual([vow]);
    expect(mbRescues(c, failed(2, { deed: 'force' }))).toEqual([]);
    expect(mbMayEase(c, { roll: rollDice('d20', seq(4)) })).toBe(true);
    expect(mbMayEase(c, { roll: rollDice('d6', seq(4)) })).toBe(false);
  });
});
