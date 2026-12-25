import { describe, expect, it } from 'vitest';
import { INITIATIVE_LABEL, type Message } from '@vtt/shared';
import { rollDice } from '@vtt/shared/dice';
import { offersHp } from '../src/lib/rollHpButtons';

const message = (expression: string, more: Partial<Message> = {}) =>
  ({ text: '', roll: rollDice(expression, () => 0.5), ...more }) as Message;

describe('Knöpfe für Schaden und Heilung im Protokoll', () => {
  it('stehen bei freien Würfen', () => {
    expect(offersHp(message('2d6+3'))).toBe(true);
    expect(offersHp(message('1d8', { text: 'Nebelschlag' }))).toBe(true);
  });

  it('fehlen bei Proben, Initiative und Rettungswürfen', () => {
    expect(offersHp(message('1d20+5'))).toBe(false);
    expect(offersHp(message('d100'))).toBe(false);
    expect(offersHp(message('1d6', { text: INITIATIVE_LABEL }))).toBe(false);
    expect(offersHp(message('8d6', { save: {} as Message['save'] }))).toBe(false);
  });

  it('fehlen, wenn der Server schon gebucht hat (Durchatmen, Effekt je Runde)', () => {
    for (const key of ['secondWindRoll', 'logEffectDamage', 'logEffectHeal'])
      expect(offersHp(message('1d10+5', { i18n: { key, params: {} } }))).toBe(false);
  });
});
