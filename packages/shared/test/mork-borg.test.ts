import { describe, expect, it } from 'vitest';
import {
  characterQuickRolls,
  checkRoll,
  isMbPower,
  mbAgilityPenalty,
  mbArmorTier,
  mbDefenseDr,
  mbMoraleOutcome,
  mbMoraleShaken,
  mbOmenUses,
  mbPowerBlock,
  mbRest,
  mbVerdict,
  mbWeaponOf,
  rollBroken,
  rollDice,
  type AttackResult,
  type Character,
  type MbAttack,
  type SheetItem,
} from '../src';

const seq =
  (...n: number[]) =>
  () =>
    n.shift()!;
const sheet = (values: Character['values'], items: SheetItem[] = []) => ({
  id: 'c1',
  templateId: 'morkborg',
  values,
  items,
  quickRolls: [] as Character['quickRolls'],
});
const item = (name: string, roll: string, extra: Partial<SheetItem> = {}): SheetItem => ({
  kind: 'item',
  name,
  qty: 1,
  note: '',
  roll,
  uses: null,
  usesMax: null,
  ...extra,
});
const d20 = (n: number, bonus = '') => rollDice(`d20${bonus}`, seq(n));

describe('Mörk Borg: Rüstung', () => {
  it('liest die Stufe aus dem Feld, sonst aus dem Text', () => {
    expect(mbArmorTier(sheet({ armorTier: 2, armor: 'Platte −W6' }))).toBe(2);
    expect(mbArmorTier(sheet({ armorTier: 0, armor: 'Platte −W6' }))).toBe(0);
    expect(mbArmorTier(sheet({ armor: 'Schuppen −W4' }))).toBe(2);
    expect(mbArmorTier(sheet({ armor: 'Leder' }))).toBe(1);
    expect(mbArmorTier(sheet({ armor: 'Lumpen' }))).toBe(0);
    expect(mbArmorTier(sheet({ armorTier: 9 }))).toBe(3);
  });

  it('schwere Rüstung erschwert Gewandtheit und Abwehr', () => {
    expect([0, 1, 2, 3].map(mbAgilityPenalty)).toEqual([0, 0, 2, 4]);
    const heavy = sheet({ armorTier: 3, agility: 1 });
    expect(mbDefenseDr(null, heavy)).toBe(14);
    expect(mbDefenseDr(sheet({ defenseDr: 10 }), sheet({}))).toBe(10);
    expect(rollDice(checkRoll('2014', heavy, 'agility')!.expression, seq(10)).total).toBe(7);
    expect(rollDice(checkRoll('2014', heavy, 'strength')!.expression, seq(10)).total).toBe(10);
  });
});

describe('Mörk Borg: Waffen und Kräfte', () => {
  it('Waffenfeld und Inventar ergeben Angriffe mit Stärke bzw. Präsenz', () => {
    const c = sheet({ weapon: 'Flegel (W8)', strength: 2, presence: -1 }, [
      item('Bogen', '1d6', { weapon: 'dex' }),
      item('Seil', ''),
      item('Fackel', '1d4'),
    ]);
    expect(characterQuickRolls(c).map((q) => [q.label, q.expression, q.mb?.melee])).toEqual([
      ['Flegel', 'd20+2', true],
      ['Flegel ⚔', '1d8', undefined],
      ['Bogen', 'd20-1', false],
      ['Bogen ⚔', '1d6', undefined],
      ['Fackel', '1d4', undefined],
    ]);
    expect(mbWeaponOf(c, item('Messer', '1d4', { note: 'Nahkampfwaffe' }))).toEqual({
      melee: true,
    });
    expect(
      mbWeaponOf({ templateId: 'dnd5e' }, item('Messer', '1d4', { weapon: 'str' })),
    ).toBeNull();
  });

  it('Kreaturen bekommen zum Schaden den Angriff dazu', () => {
    const c = { ...sheet({}), quickRolls: [{ label: 'Biss ⚔', expression: '1d6' }] };
    expect(characterQuickRolls(c).map((q) => q.label)).toEqual(['Biss', 'Biss ⚔']);
  });

  it('Kräfte brauchen Vorrat und höchstens leichte Rüstung', () => {
    const scroll = item('Schwarze Flamme', '1d8', { kind: 'ability', level: 1 });
    expect(isMbPower(sheet({}), scroll)).toBe(true);
    expect(isMbPower(sheet({}), { ...scroll, level: undefined })).toBe(false);
    expect(mbPowerBlock(sheet({ powersLeft: 1, armorTier: 1 }))).toBeNull();
    expect(mbPowerBlock(sheet({ powersLeft: 1, armorTier: 2 }))).toBe('armor');
    expect(mbPowerBlock(sheet({}))).toBe('spent');
    const [q] = characterQuickRolls(sheet({ powersLeft: 1, presence: 1 }, [scroll]));
    expect(q).toMatchObject({ expression: 'd20+1', spellDc: 12, power: true, usable: true });
  });
});

describe('Mörk Borg: Wurf auswerten', () => {
  const verdict = (mb: Partial<MbAttack>, n: number) =>
    mbVerdict({ side: 'attack', dr: 12, ...mb }, d20(n));

  it('Angriff: DR, Krit und Patzer', () => {
    expect(verdict({}, 12).hit).toBe(true);
    expect(verdict({}, 11).hit).toBe(false);
    expect(verdict({ dr: 25 }, 20)).toMatchObject({ hit: true, crit: true, doubled: true });
    expect(verdict({ dr: 1 }, 1)).toMatchObject({ hit: false, fumble: true, doubled: false });
  });

  it('Abwehr: misslungen heißt getroffen, der Patzer verdoppelt', () => {
    expect(verdict({ side: 'defense' }, 12).hit).toBe(false);
    expect(verdict({ side: 'defense' }, 11)).toMatchObject({ hit: true, doubled: false });
    expect(verdict({ side: 'defense' }, 1)).toMatchObject({ hit: true, doubled: true });
  });

  it('Omen: DR −4 rettet, Aufheben nimmt nur die Verdopplung', () => {
    expect(verdict({ eased: true }, 8).hit).toBe(true);
    expect(verdict({ calmed: true }, 20)).toEqual({
      hit: true,
      crit: false,
      fumble: false,
      doubled: false,
    });
    expect(verdict({ side: 'defense', calmed: true }, 1)).toMatchObject({
      hit: true,
      doubled: false,
    });
  });
});

describe('Mörk Borg: Omen', () => {
  const attack = (
    mb: Partial<MbAttack>,
    outcome: 'hit' | 'miss',
    damage?: number,
  ): AttackResult => ({
    targets: [{ tokenId: 't', name: 'x', ac: null, outcome }],
    damage: damage === undefined ? null : rollDice('1d8', seq(damage)),
    crit: false,
    mb: { side: 'attack', dr: 12, attacker: 'c1', ...mb },
  });
  const uses = (a: AttackResult, n: number, omens = 1) =>
    mbOmenUses(sheet({ omens }), { roll: d20(n), attack: a });

  it('Angreifer: höchster Schaden, neu würfeln, knapp daneben erleichtern', () => {
    expect(uses(attack({}, 'hit', 3), 15)).toEqual(['max', 'reroll']);
    expect(uses(attack({}, 'hit', 8), 15)).toEqual(['reroll']);
    expect(uses(attack({}, 'miss'), 9)).toEqual(['reroll', 'ease']);
    expect(uses(attack({}, 'miss'), 7)).toEqual(['reroll']);
    expect(uses(attack({ fumble: true }, 'miss'), 1)).toEqual(['reroll', 'calm']);
  });

  it('Verteidiger: Schaden mindern; ohne Omen oder unbeteiligt nichts', () => {
    const hit = attack({ side: 'defense', attacker: 'm', defender: 'c1' }, 'hit', 5);
    expect(uses(hit, 10)).toEqual(['reroll', 'less', 'ease']);
    expect(uses(hit, 10, 0)).toEqual([]);
    expect(uses(attack({ attacker: 'm', defender: 'n' }, 'hit', 5), 10)).toEqual([]);
    expect(uses(attack({ open: true }, 'miss'), 10)).toEqual([]);
  });
});

describe('Mörk Borg: Zusammenbruch, Rast, Moral', () => {
  it('Tabelle „Zerbrochen“', () => {
    expect(rollBroken(seq(1, 3))).toEqual({ n: 1, kind: 'out', rounds: 3 });
    expect(rollBroken(seq(2, 5, 2))).toEqual({ n: 2, kind: 'limb', rounds: 2 });
    expect(rollBroken(seq(2, 6, 1))).toEqual({ n: 2, kind: 'eye', rounds: 1 });
    expect(rollBroken(seq(3, 2))).toEqual({ n: 3, kind: 'bleed', hours: 2 });
    expect(rollBroken(seq(4))).toEqual({ n: 4, kind: 'dead' });
  });

  it('Nacht: 1W6 TP bis zum Maximum, Kräfte, Omen nur wenn verbraucht', () => {
    const c = { hp: 2, hpMax: 5, presence: 1, omens: 0, omenDie: 4 };
    const r = mbRest(sheet(c), 'long', seq(6, 3, 4));
    expect(r).toMatchObject({ hp: 3, powers: 4, omens: 4 });
    expect(r.values).toMatchObject({ hp: 5, powersLeft: 4, omens: 4, dizzy: false });
    expect(mbRest(sheet({ ...c, omens: 1 }), 'long', seq(1, 1)).values).toMatchObject({ omens: 1 });
    expect(mbRest(sheet({ ...c, presence: -3 }), 'long', seq(1, 1, 1)).powers).toBe(0);
  });

  it('Entzündung: Durchatmen heilt nicht, die Nacht zehrt', () => {
    const c = sheet({ hp: 3, hpMax: 5, infected: true, omens: 1 });
    expect(mbRest(c, 'short', seq(4))).toMatchObject({ hp: 0, values: { hp: 3 } });
    expect(mbRest(c, 'long', seq(5, 1))).toMatchObject({ hp: -3, values: { hp: 0 } });
  });

  it('Moral: über dem Wert bricht der Mut', () => {
    expect(mbMoraleOutcome(7, 7, seq())).toBe('holds');
    expect(mbMoraleOutcome(8, 7, seq(3))).toBe('flees');
    expect(mbMoraleOutcome(8, 7, seq(4))).toBe('yields');
    expect(mbMoraleShaken(6, 3, 9)).toBe(true);
    expect(mbMoraleShaken(3, 2, 9)).toBe(false);
    expect(mbMoraleShaken(6, 0, 9)).toBe(false);
  });
});
