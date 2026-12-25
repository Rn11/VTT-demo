import { describe, expect, it } from 'vitest';
import type { Character, SheetItem } from '../src/types';
import {
  canPrepare,
  keepPrepared,
  PrepareError,
  preparedLimit,
  prepareSpells,
} from '../src/prepare';
import { isReady, PREP_OPEN_KEY } from '../src/prep-flags';
import { restSheet } from '../src/rest';
import { characterQuickRolls } from '../src/weapons';

type Sheet = Pick<Character, 'templateId' | 'values' | 'items'>;
const spell = (name: string, level: number, p: Partial<SheetItem> = {}): SheetItem => ({
  kind: 'ability',
  name,
  qty: 1,
  note: '',
  roll: '1d8',
  uses: null,
  usesMax: null,
  level,
  ...p,
});
const sheet = (
  values: Character['values'],
  items: SheetItem[] = [],
): Sheet & {
  quickRolls: [];
} => ({ templateId: 'dnd5e', values, items, quickRolls: [] });

const cleric = () =>
  sheet({ class: 'Kleriker 3', wis: 16 }, [
    spell('Heilige Flamme', 0),
    spell('Wunden heilen', 1),
    spell('Lenkendes Geschoss', 1),
    spell('Geistliche Waffe', 2),
  ]);

describe('Vorbereitbare Zauber', () => {
  it('Grenze = Modifikator + Stufe, Paladin halb, ab Stufe 2', () => {
    expect(preparedLimit('2014', sheet({ class: 'Kleriker 3', wis: 16 }))).toBe(6);
    expect(preparedLimit('2014', sheet({ class: 'Magierin 1', int: 8 }))).toBe(1);
    expect(preparedLimit('2014', sheet({ class: 'Paladin 5', cha: 14 }))).toBe(4);
    expect(preparedLimit('2014', sheet({ class: 'Paladin 1', cha: 14 }))).toBeNull();
    expect(preparedLimit('2014', sheet({ class: 'Zauberer 5', cha: 18 }))).toBeNull();
    expect(preparedLimit('2014', sheet({ class: 'Druide 2 / Magier 3', wis: 12, int: 14 }))).toBe(
      3 + 5,
    );
    expect(
      preparedLimit('2014', { templateId: 'shadowdark', values: { class: 'Priest 3' } }),
    ).toBeNull();
  });

  it('alter Bogen: alles bereit; nach Vorbereitung nur markierte Zauber als Schnellwurf', () => {
    const c = cleric();
    expect(characterQuickRolls(c).map((q) => q.label)).toHaveLength(6);
    expect(canPrepare(c)).toBe(true);
    const next = prepareSpells('2014', c, ['Wunden heilen']);
    const after = { ...c, ...next };
    expect(characterQuickRolls(after).map((q) => q.label)).toEqual([
      'Heilige Flamme',
      'Wunden heilen',
      'Waffenloser Schlag',
      'Waffenloser Schlag ⚔',
    ]);
    expect(isReady(after, after.items[2]!)).toBe(false);
    expect(canPrepare(after)).toBe(false);
  });

  it('prüft Anzahl und Namen', () => {
    const c = sheet({ class: 'Magier 1', int: 10 }, [spell('A', 1), spell('B', 1)]);
    expect(() => prepareSpells('2014', c, ['A', 'B'])).toThrow(PrepareError);
    expect(() => prepareSpells('2014', c, ['C'])).toThrow(PrepareError);
    expect(() =>
      prepareSpells('2014', sheet({ class: 'Kämpfer 3' }, [spell('A', 1)]), ['A']),
    ).toThrow(PrepareError);
  });

  it('lange Rast öffnet neue Vorbereitung, kurze nicht', () => {
    const c = cleric();
    const prepared = { ...c, ...prepareSpells('2014', c, ['Wunden heilen']) };
    expect(restSheet('2014', prepared, 'short').values[PREP_OPEN_KEY]).toBeUndefined();
    const rested = { ...prepared, ...restSheet('2014', prepared, 'long') };
    expect(canPrepare(rested)).toBe(true);
    const again = prepareSpells('2014', rested, ['Geistliche Waffe']);
    expect(again.values[PREP_OPEN_KEY]).toBeUndefined();
    expect(
      restSheet('2014', sheet({ class: 'Kämpfer 3' }), 'long').values[PREP_OPEN_KEY],
    ).toBeUndefined();
  });

  it('Spieler-Bearbeitung übernimmt Markierungen nicht', () => {
    const old = [spell('A', 1, { prepared: false }), spell('B', 1, { prepared: true })];
    const sent = [
      spell('A', 1, { prepared: true }),
      spell('B', 1, { prepared: true }),
      spell('Neu', 1, { prepared: true }),
    ];
    expect(keepPrepared(old, sent).map((it) => it.prepared)).toEqual([false, true, undefined]);
    // Grad 0 / Gegenstand machen einen unvorbereiteten Zauber nicht bereit.
    const sneaky = keepPrepared(old, [spell('A', 0, { kind: 'item' })])[0]!;
    expect(sneaky).toMatchObject({ kind: 'ability', level: 1, prepared: false });
  });

  it('Domänenzauber: immer bereit, zählen nicht, Spieler kann Markierung weder setzen noch löschen', () => {
    const c = sheet({ class: 'Kleriker 1', wis: 10, prepActive: true }, [
      spell('Segnen', 1, { prepared: true, alwaysPrepared: true }),
      spell('A', 1),
      spell('B', 1),
    ]);
    expect(isReady(c, c.items[0]!)).toBe(true);
    // Grenze 1: Segnen zählt nicht mit, auch wenn es genannt wird.
    const next = prepareSpells('2014', c, ['Segnen', 'A']);
    expect(next.items.map((it) => it.prepared)).toEqual([true, true, false]);
    expect(() => prepareSpells('2014', c, ['A', 'B'])).toThrow(PrepareError);
    const kept = keepPrepared(c.items, [
      spell('Segnen', 1),
      spell('A', 1, { alwaysPrepared: true }),
    ]);
    expect(kept[0]).toMatchObject({ prepared: true, alwaysPrepared: true });
    expect(kept[1]!.alwaysPrepared).toBeUndefined();
  });
});
