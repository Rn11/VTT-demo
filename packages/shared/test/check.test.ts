import { describe, expect, it } from 'vitest';
import {
  checkField,
  checkFields,
  checkOutcome,
  checkRoll,
  groupOutcome,
  checkInfo,
  hasCheck,
  isPercentCheck,
  sharedSkillLines,
  type CheckTarget,
} from '../src';

const sheet = (templateId: string, values: Record<string, string | number | boolean>) => ({
  templateId,
  values,
  items: [],
});

describe('Proben anfordern', () => {
  it('listet nur würfelbare Felder der Vorlage', () => {
    const keys = checkFields('dnd5e').map((f) => f.key);
    expect(keys).toContain('perception');
    expect(keys).toContain('saveDex');
    expect(keys).not.toContain('hp');
    expect(checkField('dnd5e', 'hp')).toBeNull();
    expect(checkFields('free')).toEqual([]);
  });

  it('baut W20 + Bonus aus dem Bogen (leer = Grundattribut)', () => {
    expect(checkRoll('2014', sheet('dnd5e', { wis: 14 }), 'perception')).toEqual({
      expression: 'd20+2',
      target: null,
    });
    expect(checkRoll('2014', sheet('dnd5e', { perception: 5 }), 'perception')?.expression).toBe(
      'd20+5',
    );
    expect(checkRoll('2014', sheet('dnd5e', { str: 8 }), 'str')?.expression).toBe('d20-1');
  });

  it('Vorteil, Nachteil und Erschöpfung wirken auf W20-Proben', () => {
    expect(
      checkRoll('2014', sheet('dnd5e', { wis: 10 }), 'perception', 'advantage')?.expression,
    ).toBe('2d20kh1+0');
    // Erschöpfung 1: Nachteil auf Attributsproben, nicht auf Rettungswürfe.
    const tired = sheet('dnd5e', { exhaustion: 1, dex: 12 });
    expect(checkRoll('2014', tired, 'stealth')?.expression).toBe('2d20kl1+1');
    expect(checkRoll('2014', tired, 'saveDex')?.expression).toBe('d20+1');
  });

  it('Prozentwürfe zielen auf den Wert (Delta Green ×5)', () => {
    expect(isPercentCheck('coc7', 'dex')).toBe(true);
    expect(checkRoll('2014', sheet('coc7', { dex: 60 }), 'dex', 'advantage')).toEqual({
      expression: 'd100',
      target: 60,
    });
  });

  it('unbekanntes Feld = null', () => {
    expect(checkRoll('2014', sheet('dnd5e', {}), 'nope')).toBeNull();
  });

  it('wertet SG und Prozentziel aus', () => {
    expect(checkOutcome(15, 15, null)).toBe('success');
    expect(checkOutcome(14, 15, null)).toBe('fail');
    expect(checkOutcome(14, undefined, null)).toBe('rolled');
    expect(checkOutcome(40, undefined, 40)).toBe('success');
    expect(checkOutcome(41, 10, 40)).toBe('fail');
  });

  it('Gruppenprobe: bestanden ab der Hälfte', () => {
    const t = (outcome: CheckTarget['outcome']): CheckTarget => ({
      characterId: outcome,
      name: outcome,
      outcome,
      roll: null,
    });
    expect(groupOutcome([t('success'), t('fail')])).toEqual({
      successes: 1,
      total: 2,
      success: true,
    });
    expect(groupOutcome([t('success'), t('fail'), t('fail')]).success).toBe(false);
    expect(groupOutcome([t('success'), t('pending')]).success).toBeNull();
  });

  it('Zeilen aus „Weitere Fertigkeiten“ sind Prozentproben, nur wo es sie gibt', () => {
    const c = (otherSkills: string, templateId = 'coc7') => ({
      templateId,
      values: { otherSkills },
    });
    expect(checkInfo('coc7', 'line:Latein')).toEqual({ label: 'Latein', percent: true });
    expect(checkInfo('dnd5e', 'line:Latein')).toBeNull();
    expect(hasCheck(c('Latein 40 %'), 'line:Latein')).toBe(true);
    expect(hasCheck(c('Reiten 40 %'), 'line:Latein')).toBe(false);
    expect(hasCheck(c('Latein 40 %', 'dnd5e'), 'line:Latein')).toBe(false);
    expect(sharedSkillLines([c('Reiten 5 %\nLatein 40 %'), c('Latein 10 %')])).toEqual([
      { key: 'line:Latein', name: 'Latein' },
      { key: 'line:Reiten', name: 'Reiten' },
    ]);
  });
});
