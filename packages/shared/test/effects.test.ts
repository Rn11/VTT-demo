import { describe, expect, it } from 'vitest';
import {
  PLAYER_ACTIONS,
  ageEffects,
  boostedSpeed,
  clientMessage,
  effectAc,
  effectBonusSchema,
  effectDiceSchema,
  effectExpression,
  effectFields,
  effectSources,
  effectTarget,
  effectTens,
  normalizeEffects,
  publicEffects,
  type EffectMods,
  type TokenEffect,
} from '../src';

const fx = (mods: EffectMods, more: Partial<TokenEffect> = {}): TokenEffect => ({
  id: 'e',
  name: 'Test',
  icon: '🌀',
  rounds: 3,
  mods,
  ...more,
});

describe('Eigene Effekte', () => {
  it('liest Boni mit und ohne Vorzeichen, deutsch und englisch', () => {
    expect(effectBonusSchema.parse('1W4')).toBe('+1d4');
    expect(effectBonusSchema.parse('−2')).toBe('-2');
    expect(effectBonusSchema.parse('+1d4 - 1')).toBe('+1d4-1');
    for (const bad of ['', 'abc', '1d0', '+', '2*3', '1d20kh1', '999d6'])
      expect(effectBonusSchema.safeParse(bad).success, bad).toBe(false);
    expect(effectDiceSchema.parse('2W6+1')).toBe('2d6+1');
    expect(effectDiceSchema.safeParse('-1d6').success).toBe(false);
  });

  it('rechnet Boni und Vorteil in den W20-Ausdruck', () => {
    const list = [fx({ save: '+1d4', saveMode: 'advantage' }), fx({ save: '-2' })];
    expect(effectExpression('d20+3', list, 'save')).toBe('2d20kh1+3+1d4-2');
    expect(effectExpression('d20+3', list, 'attack')).toBe('d20+3');
    // Vorteil und Nachteil heben sich auf.
    expect(effectExpression('2d20kl1+3', [list[0]!], 'save')).toBe('1d20+3+1d4');
  });

  it('kennzeichnet verdeckte Gründe', () => {
    expect(effectSources([fx({ attackMode: 'disadvantage' }, { hidden: true })], 'attack')).toEqual(
      [{ reason: 'effect', effect: 'disadvantage', secret: true }],
    );
  });

  it('Prozentsysteme: Bonuswürfel bzw. ±20, nie auf Stabilität', () => {
    const good = [fx({ checkMode: 'advantage' })];
    expect(effectTens('coc7', 'spot', 0, good)).toBe(1);
    expect(effectTens('coc7', 'spot', 2, good)).toBe(2);
    expect(effectTens('coc7', 'san', 0, good)).toBe(0);
    expect(effectTarget('coc7', 'spot', 50, good)).toBe(50);
    expect(effectTarget('deltagreen', 'alertness', 50, good)).toBe(70);
    expect(effectTarget('deltagreen', 'alertness', 90, good)).toBe(99);
    expect(effectTarget('deltagreen', 'san', 50, good)).toBe(50);
  });

  it('RK und Bewegung; wer festsitzt, bleibt sitzen', () => {
    expect(effectAc([fx({ ac: 2 }), fx({ ac: -1 })])).toBe(1);
    expect(boostedSpeed(9, { effects: [fx({ speed: 3 })] })).toBe(12);
    expect(boostedSpeed(9, { effects: [fx({ speed: -12 })] })).toBe(0);
    expect(boostedSpeed(0, { effects: [fx({ speed: 3 })] })).toBe(0);
  });

  it('altert Runden, ohne Ende bleibt', () => {
    const open = fx({}, { id: 'o', rounds: null });
    const r = ageEffects([fx({}, { rounds: 1 }), fx({}, { id: 'b' }), open], 1);
    expect(r.expired.map((e) => e.id)).toEqual(['e']);
    expect(r.effects).toEqual([fx({}, { id: 'b', rounds: 2 }), open]);
  });

  it('Spieler: Verdecktes fehlt, Zahlen nur an der Gruppe', () => {
    const list = [fx({ ac: 2 }), fx({ ac: 5 }, { id: 'h', hidden: true })];
    expect(publicEffects(list, true)).toEqual([list[0]]);
    expect(publicEffects(list, false)).toEqual([{ ...list[0], mods: {} }]);
  });

  it('zeigt je System nur bekannte Felder', () => {
    expect(effectFields('dnd5e')).toEqual(expect.arrayContaining(['save', 'ac', 'speed', 'check']));
    expect(effectFields('shadowdark')).not.toContain('save');
    expect(effectFields('coc7')).toEqual(['damage', 'attackMode', 'checkMode', 'turn']);
    expect(effectFields('morkborg')).not.toContain('attackMode');
    expect(effectFields('free')).not.toContain('ac');
    expect(effectFields(null)).toContain('speed');
  });

  it('nur SL-Nachrichten; Unbrauchbares aus der Datenbank fällt weg', () => {
    for (const type of ['effect.add', 'effect.remove', 'effect.template.save'] as const)
      expect(PLAYER_ACTIONS.has(type)).toBe(false);
    expect(normalizeEffects([fx({ ac: 1 }), { id: 'x' }, null])).toEqual([fx({ ac: 1 })]);
    expect(normalizeEffects('kaputt')).toEqual([]);
    const add = { type: 'effect.add', tokenIds: ['a'], name: 'X', icon: '🌀', rounds: null };
    expect(clientMessage.safeParse({ ...add, mods: { ac: 1 } }).success).toBe(true);
    expect(clientMessage.safeParse({ ...add, mods: { ac: 99 } }).success).toBe(false);
  });
});
