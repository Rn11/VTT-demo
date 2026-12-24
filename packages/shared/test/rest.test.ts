import { describe, expect, it } from 'vitest';
import type { Character, SheetItem } from '../src/types';
import { hitDicePools, refreshesOnShortRest, RestError, restSheet, spendHitDie } from '../src/rest';
import { spellSlots } from '../src/uses';

type Sheet = Pick<Character, 'templateId' | 'values' | 'items'>;
const sheet = (
  values: Character['values'],
  items: SheetItem[] = [],
  templateId = 'dnd5e',
): Sheet => ({
  templateId,
  values,
  items,
});
const feature = (name: string, uses = 0, usesMax = 1, note = ''): SheetItem => ({
  kind: 'ability',
  name,
  qty: 1,
  note,
  roll: '',
  uses,
  usesMax,
});
const fixed = (n: number) => () => n;

describe('Trefferwürfel', () => {
  it('liest Gesamtzahl aus dem Feld, große Würfel zuerst', () => {
    const c = sheet({ hitDice: '2W8 + 3W10', hdSpent10: 1 });
    expect(hitDicePools(c)).toEqual([
      { die: 10, max: 3, left: 2 },
      { die: 8, max: 2, left: 2 },
    ]);
  });

  it('ohne Feld aus „Klasse & Stufe“', () => {
    expect(hitDicePools(sheet({ class: 'Kämpfer 3 / Magier 2' }))).toEqual([
      { die: 10, max: 3, left: 3 },
      { die: 6, max: 2, left: 2 },
    ]);
  });

  it('nur D&D 5e', () => {
    expect(hitDicePools(sheet({ hitDice: '3W8' }, [], 'shadowdark'))).toEqual([]);
  });

  it('ausgeben: Wurf + KO heilt bis Maximum und bucht ab', () => {
    const c = sheet({ hitDice: '3d10', hp: 5, hpMax: 30, con: 14 });
    const r = spendHitDie('2014', c, 10, fixed(6));
    expect(r).toMatchObject({ roll: 6, conMod: 2, healed: 8 });
    expect(r.values).toMatchObject({ hp: 13, hdSpent10: 1 });
    const capped = spendHitDie('2014', { ...c, values: { ...c.values, hp: 28 } }, 10, fixed(10));
    expect(capped.healed).toBe(2);
  });

  it('negativer KO-Mod heilt mindestens 0', () => {
    const r = spendHitDie('2014', sheet({ hitDice: '1W6', hp: 1, hpMax: 9, con: 6 }), 6, fixed(1));
    expect(r.healed).toBe(0);
  });

  it('keine übrig oder TP voll → Fehler', () => {
    const empty = sheet({ hitDice: '1W8', hdSpent8: 1, hp: 1, hpMax: 9 });
    expect(() => spendHitDie('2014', empty, 8, fixed(3))).toThrow(RestError);
    const full = sheet({ hitDice: '1W8', hp: 9, hpMax: 9 });
    expect(() => spendHitDie('2014', full, 8, fixed(3))).toThrow(RestError);
    expect(() => spendHitDie('2014', full, 12, fixed(3))).toThrow(RestError);
  });
});

describe('Rast (D&D 5e)', () => {
  it('kurze Rast frischt bekannte Kurzrast-Merkmale auf, Kampfrausch nicht', () => {
    const c = sheet({}, [
      feature('Durchatmen'),
      feature('Tatendrang (1×)'),
      feature('Ki', 0, 3),
      feature('Kampfrausch (Bonusaktion)', 0, 2),
    ]);
    expect(restSheet('2014', c, 'short').items.map((i) => i.uses)).toEqual([1, 1, 3, 0]);
    expect(restSheet('2014', c, 'long').items.map((i) => i.uses)).toEqual([1, 1, 3, 2]);
    expect(refreshesOnShortRest(feature('Second Wind'))).toBe(true);
  });

  it('kurze Rast füllt Paktmagie, andere Plätze nicht', () => {
    const c = sheet({ class: 'Hexenmeister 5', slotMax3: 2, slot3: 0, slotMax1: 2, slot1: 0 });
    const v = restSheet('2014', c, 'short').values;
    expect(spellSlots(v)).toEqual([
      { level: 1, left: 0, max: 2 },
      { level: 3, left: 2, max: 2 },
    ]);
  });

  it('lange Rast: halbe Trefferwürfel zurück (mind. 1), Erschöpfung −1, Todesrettungen 0', () => {
    const c = sheet({
      hitDice: '5W10',
      hdSpent10: 5,
      exhaustion: 2,
      deathSuccess: 1,
      deathFail: 2,
      hp: 0,
      hpMax: 40,
    });
    const v = restSheet('2014', c, 'long').values;
    expect(v).toMatchObject({ hdSpent10: 3, exhaustion: 1, deathSuccess: 0, deathFail: 0, hp: 40 });
    const one = restSheet('2014', sheet({ hitDice: '1W8', hdSpent8: 1 }), 'long').values;
    expect(one['hdSpent8']).toBe(0);
  });

  it('lange Rast verteilt Rückgabe auf große Würfel zuerst', () => {
    const c = sheet({ hitDice: '4W10 + 2W6', hdSpent10: 2, hdSpent6: 2 });
    const v = restSheet('2014', c, 'long').values;
    expect(v).toMatchObject({ hdSpent10: 0, hdSpent6: 1 });
  });
});
