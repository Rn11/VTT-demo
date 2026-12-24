import { describe, expect, it } from 'vitest';
import {
  addMark,
  ageMarks,
  consumeMarks,
  cunningCost,
  cunningOptions,
  dropMarksOf,
  flurryBlows,
  isVexedBy,
  kiActions,
  kiStepOf,
  markedSpeed,
  martialDie,
  masteredKinds,
  masteryChoices,
  masteryOf,
  masterySlots,
  metaCost,
  metaProblem,
  metaSlots,
  maySlot,
  smiteDice,
  weaponAttack,
  weaponKindOf,
  withGraze,
  type AttackResult,
  type Combat,
  type SheetItem,
} from '../src';

const item = (name: string, p: Partial<SheetItem> = {}): SheetItem => ({
  kind: 'item',
  name,
  qty: 1,
  note: '',
  roll: '1d8',
  weapon: 'str',
  uses: null,
  usesMax: null,
  ...p,
});
const sheet = (values: Record<string, string | number>, items: SheetItem[] = []) => ({
  templateId: 'dnd5e' as const,
  values,
  items,
});

describe('Waffenbeherrschung', () => {
  it('erkennt die Waffenart am Namen', () => {
    const kind = (name: string) => weaponKindOf(item(name));
    expect(kind('Langschwert +1')).toBe('longsword');
    expect(kind('Mondklinge (Langschwert)')).toBe('longsword');
    expect(kind('Speer (zweihändig)')).toBe('spear');
    expect(kind('+2 Dagger')).toBe('dagger');
    expect(kind('Zahnstocher')).toBeNull();
    expect(weaponKindOf({ name: 'Dolch' })).toBeNull();
  });

  it('Plätze je Klasse und Stufe, nur 2024', () => {
    expect(masterySlots('2014', sheet({ class: 'Kämpfer 5' }))).toBe(0);
    expect(masterySlots('2024', sheet({ class: 'Kämpfer 1' }))).toBe(3);
    expect(masterySlots('2024', sheet({ class: 'Kämpfer 16' }))).toBe(6);
    expect(masterySlots('2024', sheet({ class: 'Barbar 4' }))).toBe(3);
    expect(masterySlots('2024', sheet({ class: 'Magier 9' }))).toBe(0);
  });

  it('gewählte Arten zuerst, freie Plätze aus dem Inventar', () => {
    const items = [item('Dolch'), item('Glefe'), item('Peitsche')];
    const c = sheet({ class: 'Schurke 1', mastery2: 'glaive' }, items);
    expect(masteredKinds('2024', c)).toEqual(['glaive', 'dagger']);
    expect(masteryOf('2024', c, items[1]!)).toBe('graze');
    expect(masteryOf('2024', c, items[2]!)).toBeNull();
    expect(masteryChoices(sheet({ class: 'Barbar 1' }))).not.toContain('longbow');
    expect(masteryChoices(sheet({ class: 'Kämpfer 1' }))).toContain('longbow');
  });

  it('Streifen nur bei Fehlschlag', () => {
    const attack = (outcome: 'hit' | 'miss') =>
      ({
        targets: [{ tokenId: 't', name: 'Ork', ac: null, outcome }],
        features: { as: 'c', graze: 3 },
        damageType: 'slashing',
        damage: null,
      }) as unknown as AttackResult;
    expect(withGraze(attack('miss')).graze).toEqual({ amount: 3, damageType: 'slashing' });
    expect(withGraze({ ...attack('hit'), graze: { amount: 3 } }).graze).toBeUndefined();
  });

  it('Spalten ohne Attributsmodifikator im Schaden', () => {
    const c = sheet({ class: 'Kämpfer 1', str: 16, prof: 2 });
    const axe = item('Zweihandaxt', { roll: '1d12' });
    expect(weaponAttack(c, axe, false, '2024')?.damage).toBe('1d12+3');
    expect(weaponAttack(c, axe, false, '2024', true)?.damage).toBe('1d12');
  });
});

describe('Marken', () => {
  const combat = {
    active: true,
    round: 1,
    currentId: 'a',
    combatants: ['a', 'b'].map((id) => ({ id, name: id, effects: [] })),
  } as unknown as Combat;
  const marks = (c: Combat) => (c.combatants[1]!.marks ?? []).map((m) => m.kind);
  const turn = (c: Combat, leaving: string, acting: string) =>
    ageMarks(c, new Set([leaving]), new Set([acting]));

  it('dieselbe Art desselben Urhebers steht nur einmal, Rücknahme nach Nachricht', () => {
    const one = addMark(combat, 'b', { kind: 'sap', by: 'a', src: 'm1' });
    const two = addMark(one, 'b', { kind: 'sap', by: 'a', src: 'm2' });
    expect(marks(two)).toEqual(['sap']);
    expect(marks(dropMarksOf(two, 'm1'))).toEqual(['sap']);
    expect(marks(dropMarksOf(two, 'm2'))).toEqual([]);
  });

  it('Auslaugen endet mit dem Zugbeginn des Urhebers, Plagen erst nach dessen nächstem Zug', () => {
    const both = addMark(addMark(combat, 'b', { kind: 'sap', by: 'a' }), 'b', {
      kind: 'vex',
      by: 'a',
      fresh: true,
    });
    const away = turn(both, 'a', 'b');
    expect(marks(away)).toEqual(['sap', 'vex']);
    const back = turn(away, 'b', 'a');
    expect(marks(back)).toEqual(['vex']);
    expect(isVexedBy(back.combatants[1], 'a')).toBe(true);
    expect(marks(turn(back, 'a', 'b'))).toEqual([]);
  });

  it('der nächste Angriff verbraucht sie', () => {
    const c = addMark(addMark(combat, 'b', { kind: 'vex', by: 'a' }), 'b', {
      kind: 'sap',
      by: 'a',
    });
    expect(marks(consumeMarks(c, 'x', 'b'))).toEqual(['vex', 'sap']);
    expect(marks(consumeMarks(c, 'a', 'b'))).toEqual(['sap']);
    expect(marks(consumeMarks(c, 'b', 'a'))).toEqual(['vex']);
  });

  it('Bewegungsrate', () => {
    expect(markedSpeed(9, undefined)).toBe(9);
    expect(markedSpeed(9, [{ kind: 'slow' }, { kind: 'slow' }])).toBe(6);
    expect(markedSpeed(9, [{ kind: 'slow' }, { kind: 'hamstring' }])).toBe(1.5);
    expect(markedSpeed(9, [{ kind: 'shaken' }])).toBe(4.5);
  });
});

describe('Klassenmerkmale 2024', () => {
  it('Raffinierter Schlag ab Stufe 5 und nur, was die Würfel hergeben', () => {
    const rogue = (n: number) => sheet({ class: `Schurke ${n}` });
    expect(cunningOptions('2014', rogue(14), 7)).toEqual([]);
    expect(cunningOptions('2024', rogue(4), 2)).toEqual([]);
    expect(cunningOptions('2024', rogue(5), 2)).toEqual(['poison', 'trip', 'withdraw']);
    expect(cunningOptions('2024', rogue(14), 6)).toHaveLength(5);
    expect(cunningCost(['trip', 'obscure'])).toBe(4);
  });

  it('Mönch: größere Würfel, dritter Schlag, Schritte ohne Punkt', () => {
    expect([martialDie('2014', 1), martialDie('2024', 1), martialDie('2024', 17)]).toEqual([
      4, 6, 12,
    ]);
    expect(flurryBlows('2014', sheet({ class: 'Mönch 10' }))).toBe(2);
    expect(flurryBlows('2024', sheet({ class: 'Mönch 10' }))).toBe(3);
    expect(kiActions('2014')).not.toContain('freeDash');
    expect(kiStepOf('2024', 'freeDash')).toEqual({ cost: 0, dash: true });
    expect(kiStepOf('2024', 'stepDisengage')).toBeUndefined();
  });

  it('Metamagie: mehr Plätze, andere Kosten, Zwilling für steigerbare Zauber', () => {
    const c = sheet({ class: 'Zauberer 10' });
    expect([metaSlots('2014', c), metaSlots('2024', c)]).toEqual([3, 4]);
    expect([metaCost('2014', 'twinned', 3), metaCost('2024', 'twinned', 3)]).toEqual([3, 1]);
    expect([metaCost('2014', 'heightened', 1), metaCost('2024', 'heightened', 1)]).toEqual([3, 2]);
    const cast = { targets: 2, save: true };
    const hold = { name: 'Person festhalten', note: '18 m, +1 Ziel je höherem Grad' };
    expect(metaProblem('2024', 'twinned', hold, cast)).toBeNull();
    expect(metaProblem('2024', 'twinned', { name: 'Feuerpfeil', note: '36 m' }, cast)).toBe(
      'metaTwinUpcast',
    );
  });

  it('Niederstrecken 2024 ohne Deckel, Plätze aus Punkten nach Zaubererstufe', () => {
    expect([smiteDice('2014', 5, false), smiteDice('2024', 5, false)]).toEqual([5, 6]);
    expect(maySlot('2014', sheet({ class: 'Zauberer 2' }), 3)).toBe(true);
    expect(maySlot('2024', sheet({ class: 'Zauberer 2' }), 3)).toBe(false);
  });
});
