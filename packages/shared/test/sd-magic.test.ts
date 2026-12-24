import { describe, expect, it } from 'vitest';
import {
  SD_MISHAP_SIDES,
  areaForSpell,
  buffForSpell,
  characterQuickRolls,
  deathTimer,
  deathTimerExpression,
  entryToSheetItem,
  itemStats,
  markSpell,
  mishapText,
  resolveSpellCheck,
  restSheet,
  rollDice,
  sdCastExpression,
  sdDying,
  summonForSpell,
  type SheetItem,
} from '../src';
import { SYSTEM_ENTRIES } from '../src/compendium-systems';

const spell = (p: Partial<SheetItem> = {}): SheetItem => ({
  kind: 'ability',
  name: 'Frostpfeil',
  qty: 1,
  note: '',
  roll: '1d6',
  uses: null,
  usesMax: null,
  level: 1,
  ...p,
});
const sheet = (values: Record<string, string | number | boolean>, items: SheetItem[] = []) => ({
  templateId: 'shadowdark',
  values,
  items,
  quickRolls: [],
});
const d20 = (n: number, expression = '1d20') => rollDice(expression, () => n);

describe('Shadowdark: Zauberprobe', () => {
  it('nimmt das Attribut der Klasse und den Talentbonus', () => {
    const scores = { int: 16, wis: 12 };
    expect(sdCastExpression(sheet({ ...scores, class: 'Magier' }))).toBe('1d20+3');
    expect(sdCastExpression(sheet({ ...scores, class: 'Priest' }))).toBe('1d20+1');
    expect(sdCastExpression(sheet({ ...scores, class: 'Runenwirker' }))).toBe('1d20+3');
    expect(sdCastExpression(sheet({ ...scores, class: 'Priester', castBonus: 1 }))).toBe('1d20+2');
    expect(sdCastExpression(sheet({}))).toBe('1d20');
  });

  it('vergleicht mit SG 10 + Stufe; Misserfolg sperrt bis zur Rast', () => {
    const c = sheet({ class: 'Magier' });
    const cast = (n: number, tier: number) =>
      resolveSpellCheck(c, { name: 'X', tier }, d20(n), () => 1);
    expect(cast(12, 2).ok).toBe(true);
    expect(cast(12, 3)).toEqual({ ok: false, result: { name: 'X', tier: 3, lost: 'rest' } });
  });

  it('natürliche 20 gelingt immer, natürliche 1 nie', () => {
    const x = { name: 'X', tier: 5 };
    const wizard = sheet({ class: 'Magier' });
    expect(resolveSpellCheck(wizard, x, d20(20, '1d20-8'), () => 1)).toEqual({
      ok: true,
      result: { ...x, crit: true },
    });
    expect(resolveSpellCheck(wizard, x, d20(1, '1d20+30'), () => 4)).toEqual({
      ok: false,
      result: { ...x, lost: 'rest', mishap: { table: 'high', n: 4 } },
    });
    expect(resolveSpellCheck(sheet({ class: 'Priester' }), x, d20(1), () => 4).result).toEqual({
      ...x,
      lost: 'penance',
    });
  });

  it('hat zu jeder Augenzahl ein Missgeschick in beiden Sprachen', () => {
    for (const table of ['low', 'high'] as const)
      for (let n = 1; n <= SD_MISHAP_SIDES; n++) {
        expect(mishapText({ table, n }, 'de')).not.toBe('');
        expect(mishapText({ table, n }, 'en')).not.toBe(mishapText({ table, n }, 'de'));
      }
  });

  it('Schnellwurf ist die Probe, ohne Schaden und gesperrt nach Misserfolg', () => {
    const c = sheet({ class: 'Magier', int: 14 }, [spell(), spell({ name: 'Y', lost: 'rest' })]);
    expect(characterQuickRolls(c)).toEqual([
      { label: 'Frostpfeil', expression: '1d20+2', spellDc: 11, usable: true },
      { label: 'Y', expression: '1d20+2', spellDc: 11, usable: false },
    ]);
    expect(characterQuickRolls({ ...c, templateId: 'dnd5e' })[0]!.spellDc).toBeUndefined();
  });

  it('lange Rast bringt verlorene Zauber zurück, Buße bleibt', () => {
    const c = sheet({ hp: 1, hpMax: 5, mageArmor: true }, [
      spell({ lost: 'rest' }),
      spell({ lost: 'penance' }),
    ]);
    expect(restSheet('2014', c, 'short').items.map((x) => x.lost)).toEqual(['rest', 'penance']);
    const rested = restSheet('2014', c, 'long');
    expect(rested.items.map((x) => x.lost)).toEqual([undefined, 'penance']);
    expect(rested.values['mageArmor']).toBe(false);
  });

  it('die Sperre gehört nicht zu den Werten des Eintrags', () => {
    expect(itemStats(markSpell(spell(), 'rest'))).toEqual(itemStats(spell()));
  });
});

describe('Shadowdark: eigene Zauber', () => {
  const spells = SYSTEM_ENTRIES.filter((e) => e.system === 'shadowdark' && e.kind === 'spell');

  it('gibt es auf jeder Stufe für Magier und Priester', () => {
    for (const level of [2, 3, 4, 5])
      for (const cls of ['Magier', 'Priester'])
        expect(
          spells.filter((e) => e.level === level && e.meta.includes(cls)).length,
          `${cls} ${level}`,
        ).toBeGreaterThanOrEqual(2);
  });

  it('nennen den passenden SG und lösen keine D&D-Automatik aus', () => {
    for (const e of spells) {
      expect(e.text, e.id).toContain(`Zauberprobe SG ${10 + e.level!}`);
      if (e.level === 1) continue;
      expect(
        [buffForSpell(e.name), areaForSpell('2014', e.name), summonForSpell('2014', e.name)],
        e.id,
      ).toEqual([null, null, null]);
    }
    const focus = spells.find((e) => e.id === 'sd-s-bat-wings')!;
    expect(entryToSheetItem(focus)).toMatchObject({ level: 3, concentration: true });
  });
});

describe('Shadowdark: Sterbeuhr', () => {
  it('würfelt 1W4 + KO und liest die Runden vom Bogen', () => {
    expect(deathTimerExpression({ values: { con: 14 } })).toBe('1d4+2');
    expect(deathTimerExpression({ values: {} })).toBe('1d4');
    expect(deathTimer({ values: { deathTimer: '' } })).toBeNull();
    expect(deathTimer({ values: { deathTimer: 3 } })).toBe(3);
  });

  it('gilt nur auf Shadowdark-Bögen', () => {
    expect(sdDying({ templateId: 'shadowdark', conditions: ['dying'] })).toBe(true);
    expect(sdDying({ templateId: 'dnd5e', conditions: ['dying'] })).toBe(false);
  });
});
