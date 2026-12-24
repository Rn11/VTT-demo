import { describe, expect, it } from 'vitest';
import {
  builtinEntry,
  guessBase,
  monsterQuickRolls,
  monsterSheetValues,
  refreshSheet,
  sheetLikeness,
  type SheetItem,
  type SheetParts,
} from '../src';

const wolf = builtinEntry('srd-m-wolf')!.monster!;
const sheet = (m = wolf): SheetParts => ({
  values: monsterSheetValues(m, 'HG'),
  items: [],
  quickRolls: monsterQuickRolls(m),
});
const spell = (o: Partial<SheetItem>): SheetItem => ({
  ...{ kind: 'ability', name: 'Feuerball', qty: 1, note: 'alt', roll: '8d6' },
  ...{ uses: null, usesMax: null, level: 3 },
  ...o,
});

describe('Monster auffrischen: Abgleich', () => {
  it('ändert nichts, wenn das Kompendium gleich blieb', () => {
    const now = { ...sheet(), values: { ...sheet().values, hp: 3, ac: 18 } };
    const r = refreshSheet(now, sheet(), sheet());
    expect(r).toMatchObject({ changes: [], kept: [], next: now });
  });

  it('zieht Unverändertes nach und lässt von Hand Geändertes stehen', () => {
    const base = sheet();
    const mine = { ...base, values: { ...base.values, ac: 18 } };
    const r = refreshSheet(mine, base, sheet({ ...wolf, ac: 15, speed: 15 }));
    expect(r.next.values).toMatchObject({ ac: 18, speed: 15 });
    expect(r.changes).toEqual([
      { part: 'value', name: 'speed', how: 'changed', from: '12', to: '15' },
    ]);
    expect(r.kept.map((k) => k.name)).toEqual(['ac']);
  });

  it.each([
    [wolf.hp, 40, 40],
    [3, 40, 3],
    [0, 40, 0],
    [9, 5, 5],
  ])('TP %i bei neuem Maximum %i: %i', (hp, max, expected) => {
    const mine = { ...sheet(), values: { ...sheet().values, hp } };
    const r = refreshSheet(mine, sheet(), sheet({ ...wolf, hp: max }));
    expect(r.next.values).toMatchObject({ hp: expected, hpMax: max });
  });

  it('ergänzt Folgen bei Treffer an alten Schnellwürfen und behält deren Änderungen', () => {
    const fresh = sheet({
      ...wolf,
      actions: [
        {
          name: 'Biss',
          text: 'Nahkampf, 1,5 m. Ziel gepackt (Entkommen SG 12).',
          hit: 4,
          damage: '2d4+2',
        },
      ],
    });
    const mine: SheetParts = {
      ...fresh,
      quickRolls: [
        { label: 'Biss', expression: 'd20+9' },
        { label: 'Biss ⚔', expression: '2d4+2' },
        { label: 'Eigener Trick', expression: 'd6' },
      ],
    };
    const r = refreshSheet(mine, guessBase(mine, fresh), fresh);
    expect(r.next.quickRolls).toHaveLength(3);
    expect(r.next.quickRolls[0]).toMatchObject({
      expression: 'd20+9',
      hitEffect: { escapeDc: 12 },
    });
    expect(r.kept).toEqual([
      { part: 'roll', name: 'Biss', how: 'changed', fields: ['expression'] },
    ]);
  });

  it('von Hand Gelöschtes kommt nicht wieder, Weggefallenes geht nur unverändert', () => {
    const base = sheet();
    const none = { ...base, quickRolls: [] };
    expect(refreshSheet(none, base, sheet()).next.quickRolls).toEqual([]);
    expect(refreshSheet(base, base, none).next.quickRolls).toEqual([]);
    const own = base.quickRolls.map((q) => ({ ...q, expression: `${q.expression}+1` }));
    expect(refreshSheet({ ...base, quickRolls: own }, base, none).next.quickRolls).toEqual(own);
  });

  it('Zauberzeilen: neuer Text, verbrauchte Nutzungen und Plätze bleiben', () => {
    const at = (note: string, max: number, slots: number): SheetParts => ({
      values: { slotMax3: slots, slot3: slots },
      items: [spell({ note, uses: max, usesMax: max })],
      quickRolls: [],
    });
    const mine: SheetParts = {
      values: { slotMax3: 3, slot3: 1 },
      items: [spell({ uses: 1, usesMax: 3 }), spell({ name: 'Eigener' })],
      quickRolls: [],
    };
    const r = refreshSheet(mine, at('alt', 3, 3), at('neu', 2, 4));
    expect(r.next.values).toEqual({ slotMax3: 4, slot3: 1 });
    expect(r.next.items).toEqual([
      spell({ note: 'neu', uses: 1, usesMax: 2 }),
      spell({ name: 'Eigener' }),
    ]);
  });

  it('Zauber wird „beliebig oft“: Nutzungen werden leer, nicht gelöscht', () => {
    const at = (o: Partial<SheetItem>): SheetParts => ({
      ...{ values: {}, quickRolls: [] },
      items: [spell(o)],
    });
    const daily = at({ uses: 1, usesMax: 1 });
    const r = refreshSheet(daily, daily, at({ atWill: true }));
    expect(r.next.items).toStrictEqual([spell({ atWill: true })]);
  });

  it('mehr TP als das Maximum bleiben, wenn es sich nicht ändert', () => {
    const mine = { ...sheet(), values: { ...sheet().values, hp: 30 } };
    const r = refreshSheet(mine, sheet(), sheet({ ...wolf, ac: 15 }));
    expect(r.next.values).toMatchObject({ hp: 30, ac: 15 });
  });

  it('neue Zauberzeilen ersetzen den gleichnamigen Schnellwurf', () => {
    const mine: SheetParts = {
      ...{ values: {}, items: [] },
      quickRolls: [{ label: 'Feuerball ⚔', expression: '8d6' }],
    };
    const fresh: SheetParts = { values: {}, items: [spell({})], quickRolls: [] };
    const r = refreshSheet(mine, guessBase(mine, fresh), fresh, true);
    // Mit Vermerk ist derselbe Wurf Handarbeit und bleibt.
    const noted = refreshSheet(mine, { values: {}, items: [], quickRolls: [] }, fresh);
    expect(noted.next.quickRolls).toEqual(mine.quickRolls);
    expect(r.next).toMatchObject({ items: [{ name: 'Feuerball' }], quickRolls: [] });
    expect(r.changes.map((c) => [c.part, c.how])).toEqual([
      ['roll', 'gone'],
      ['item', 'new'],
    ]);
  });

  it('Ähnlichkeit: laufende TP zählen nicht, ein fremder Bogen fällt durch', () => {
    const mine = { ...sheet(), values: { ...sheet().values, hp: 1 } };
    expect(sheetLikeness(mine, sheet())).toBe(1);
    expect(sheetLikeness({ ...mine, values: { hp: 11, notes: 'Wirt' } }, sheet())).toBe(0);
  });
});
