import { describe, expect, it } from 'vitest';
import { computeAc } from '../src/armor';
import { uncritExpression, critExpression } from '../src/attack';
import {
  classLevel,
  damageParts,
  layPool,
  levelFeatureItems,
  rageEnds,
  ragedExpression,
  smiteDice,
  sneakDice,
  spendFeature,
  weaponByLabel,
  type AttackExtra,
} from '../src/class-features';
import { damageDefense } from '../src/damage';
import { brutalTerm, rageTerm, strengthAttack } from '../src/melee';
import { rollDice } from '../src/dice';
import { setSlot, spend } from '../src/economy';
import { fightingStyles, greatWeaponDice, styleSlots } from '../src/fighting-styles';
import { imposeDisadvantage } from '../src/luck';
import type { Combatant } from '../src/combat';
import type { Character, SheetItem } from '../src/types';
import { itemQuickRolls, weaponAttack, weaponQuickRolls } from '../src/weapons';

const item = (it: Partial<SheetItem> & { name: string }): SheetItem => ({
  kind: 'item',
  qty: 1,
  note: '',
  roll: '',
  uses: null,
  usesMax: null,
  ...it,
});
const sheet = (values: Character['values'], items: SheetItem[] = []) =>
  ({ templateId: 'dnd5e', values, items, quickRolls: [] }) as unknown as Character;

/** Würfel in fester Reihenfolge. */
const dice = (...list: number[]) => {
  const queue = [...list];
  return () => queue.shift()!;
};

const SWORD = item({ name: 'Langschwert', roll: '1d8', weapon: 'str' });
const GREAT = item({ name: 'Zweihänder', roll: '2d6', weapon: 'str', note: 'zweihändig' });
const BOW = item({ name: 'Langbogen', roll: '1d8', weapon: 'dex' });
const SHORT = item({
  name: 'Kurzschwert',
  roll: '1d6',
  weapon: 'finesse',
  note: 'finesse, leicht',
});

describe('Klassenmerkmale', () => {
  it('Stufen aus „Klasse & Stufe“, auch bei mehreren Klassen und nur in D&D', () => {
    const c = sheet({ class: 'Barbar 3 / Schurke 2' });
    expect(classLevel(c, 'barbarian')).toBe(3);
    expect(classLevel(c, 'rogue')).toBe(2);
    expect(classLevel({ ...c, templateId: 'shadowdark' }, 'rogue')).toBe(0);
  });

  it('Würfel nach Stufe und Zauberplatz', () => {
    expect([1, 2, 3, 19].map(sneakDice)).toEqual([1, 1, 2, 10]);
    expect([1, 3, 4, 9].map((s) => smiteDice('2014', s, false))).toEqual([2, 4, 5, 5]);
    expect(smiteDice('2014', 4, true)).toBe(6);
  });

  it('Kampfrausch: Zusatzschaden nur im Nahkampf mit Stärke', () => {
    const c = sheet({ class: 'Barbar 9', rage: 5, str: 16, dex: 12 }, [SWORD, SHORT, BOW]);
    expect(rageTerm('2014', c, SWORD, false)).toBe('+3');
    expect(rageTerm('2014', c, SHORT, false)).toBe('+3');
    expect(rageTerm('2014', c, SWORD, true)).toBe('');
    expect(rageTerm('2014', c, BOW, false)).toBe('');
    expect(rageTerm('2014', { ...c, values: { ...c.values, dex: 18 } }, SHORT, false)).toBe('');
    expect(rageTerm('2014', { ...c, values: { ...c.values, rage: 0 } }, SWORD, false)).toBe('');
  });

  it('Kampfrausch: Resistenz, Vorteil auf Stärke, hungert ohne Angriff', () => {
    const values = { class: 'Barbar 1', rage: 5 };
    expect(damageDefense(values, 'slashing')).toBe('resist');
    expect(damageDefense(values, 'fire')).toBeNull();
    expect(damageDefense({ ...values, dmgVuln: 'Hieb' }, 'slashing')).toBeNull();
    expect(ragedExpression('d20+3', values, 'saveStr')).toBe('2d20kh1+3');
    expect(ragedExpression('2d20kl1+3', values, 'athletics')).toBe('1d20+3');
    expect(ragedExpression('d20+3', values, 'dex')).toBe('d20+3');
    expect(rageEnds('2014', { ...sheet(values), conditions: [] })).toBe(true);
    expect(rageEnds('2014', { ...sheet({ ...values, rageFed: true }), conditions: [] })).toBe(
      false,
    );
    expect(rageEnds('2014', { ...sheet({ class: 'Barbar 15', rage: 5 }), conditions: [] })).toBe(
      false,
    );
  });

  it('Waffe zum Namen des Wurfs, auch Schaden und zweite Waffe', () => {
    for (const label of ['Kurzschwert', 'Kurzschwert ⚔', 'Kurzschwert (BA)', 'Kurzschwert (BA) ⚔'])
      expect(weaponByLabel([SWORD, SHORT], label)).toBe(SHORT);
    expect(weaponByLabel([SWORD], 'Faust')).toBeNull();
  });

  it('Schaden je Art, Gleiches zusammen', () => {
    const extra = (total: number, damageType: AttackExtra['damageType']): AttackExtra => ({
      feature: 'smite',
      dice: '2d8',
      roll: { expression: '2d8', terms: [], total },
      ...(damageType ? { damageType } : {}),
    });
    expect(
      damageParts({ amount: 5, damageType: 'slashing' }, [
        extra(7, 'radiant'),
        extra(4, 'slashing'),
      ]),
    ).toEqual([
      { amount: 9, damageType: 'slashing' },
      { amount: 7, damageType: 'radiant' },
    ]);
    expect(damageParts({ amount: 0 }, [extra(7, 'radiant')])).toEqual([
      { amount: 7, damageType: 'radiant' },
    ]);
  });

  it('Vorrat: Eintrag im Bogen, sonst 5 je Stufe', () => {
    const lay = item({ kind: 'ability', name: 'Handauflegen', uses: 7, usesMax: 15 });
    expect(layPool(sheet({ class: 'Paladin 3' }))).toBe(15);
    expect(layPool(sheet({ class: 'Paladin 3' }, [lay]))).toBe(7);
    expect(spendFeature([lay], 'layOnHands', 10)[0]!.uses).toBe(0);
  });

  it('Stufenaufstieg passt Einträge an und ergänzt neue', () => {
    const items = [item({ kind: 'ability', name: 'Handauflegen (Vorrat 5)', uses: 2, usesMax: 5 })];
    const up = (from: string, to: string, list: SheetItem[]) =>
      levelFeatureItems(list, sheet({ class: from }), sheet({ class: to }), 'de');
    expect(up('Paladin 1', 'Paladin 2', items)).toMatchObject([
      { name: 'Handauflegen (Vorrat 10)', uses: 7, usesMax: 10 },
    ]);
    const surge = up('Kämpfer 1', 'Kämpfer 2', []);
    expect(surge).toMatchObject([{ name: 'Tatendrang', uses: 1, usesMax: 1 }]);
    const sneak = item({ kind: 'ability', name: 'Hinterhältiger Angriff (1W6)', roll: '1d6' });
    expect(up('Schurke 2', 'Schurke 3', [sneak])[0]).toMatchObject({
      name: 'Hinterhältiger Angriff (2W6)',
      roll: '2d6',
    });
  });
});

describe('Tatendrang', () => {
  const fighter = {
    id: 'x',
    name: 'Kai',
    effects: [],
    action: 'attack',
    attacks: 1,
  } as unknown as Combatant;

  it('gibt eine volle Aktion samt Mehrfachangriff', () => {
    const go = (c: Combatant) => spend(c, 'attack', 2, true, undefined)!;
    const second = go(fighter);
    expect(second.over).toBeNull();
    expect(go(second.combatant).over).not.toBeNull();
    const surged = go({ ...second.combatant, surge: 'ready' });
    expect(surged.combatant).toMatchObject({ surge: 'used', attacks: 1 });
    const last = go(surged.combatant);
    expect(last.over).toBeNull();
    expect(go(last.combatant).over).not.toBeNull();
  });

  it('von Hand verbraucht zuerst die Zusatzaktion', () => {
    expect(setSlot({ ...fighter, surge: 'ready' }, 'action', true)).toMatchObject({
      surge: 'used',
      action: 'attack',
    });
  });
});

describe('Kampfstile', () => {
  const fighter = (style: string, items: SheetItem[] = []) =>
    sheet({ class: 'Kämpfer 1', str: 16, dex: 14, prof: 2, fightingStyle1: style }, items);

  it('nur, was die Klasse auf dieser Stufe hat', () => {
    expect(styleSlots(sheet({ class: 'Kämpfer 1' }))).toHaveLength(1);
    expect(styleSlots(sheet({ class: 'Paladin 1' }))).toHaveLength(0);
    expect(fightingStyles(sheet({ class: 'Paladin 2', fightingStyle1: 'archery' }))).toEqual([]);
    expect(fightingStyles(fighter('archery'))).toEqual(['archery']);
  });

  it('Bogenschießen, Duellieren und große Waffen im Angriff', () => {
    expect(weaponAttack(fighter('archery'), BOW)).toMatchObject({
      attack: 'd20+6',
      damage: '1d8+2',
    });
    expect(weaponAttack(fighter('archery'), SWORD)!.attack).toBe('d20+5');
    expect(weaponAttack(fighter('dueling'), SWORD)!.damage).toBe('1d8+5');
    expect(weaponAttack(fighter('dueling'), GREAT)!.damage).toBe('2d6+3');
    expect(weaponAttack(fighter('greatWeapon'), GREAT)!.damage).toBe('2d6r2+3');
    expect(weaponAttack(fighter('greatWeapon'), SWORD)!.damage).toBe('1d8+3');
    expect(greatWeaponDice('2d6+1d6')).toBe('2d6r2+1d6');
  });

  it('zweite leichte Waffe als Bonusaktion, Bonus erst mit dem Kampfstil', () => {
    const pair = { ...SHORT, qty: 2 };
    const offhand = (style: string) =>
      weaponQuickRolls(fighter(style, [pair])).filter((q) => q.label.includes('(BA)'));
    expect(offhand('')).toMatchObject([
      { label: 'Kurzschwert (BA)', expression: 'd20+5', cost: 'bonus' },
      { label: 'Kurzschwert (BA) ⚔', expression: '1d6' },
    ]);
    expect(offhand('twoWeapon')[1]!.expression).toBe('1d6+3');
    expect(weaponQuickRolls(fighter('', [SHORT]))).toHaveLength(2);
  });

  it('Verteidigung nur in Rüstung', () => {
    const mail = item({ name: 'Kettenhemd', note: 'RK 13 + GE (max. 2)', equipped: true });
    const plain = computeAc(fighter('', [mail]));
    const styled = computeAc(fighter('defense', [mail]));
    expect(plain.armor).not.toBeNull();
    expect(styled.ac).toBe(plain.ac + 1);
    expect(styled.defenseStyle).toBe(1);
    expect(computeAc(fighter('defense')).ac).toBe(computeAc(fighter('')).ac);
  });
});

describe('Schutz: nachträglicher Nachteil', () => {
  it('normaler Wurf: zweiter W20, der niedrigere gilt', () => {
    const roll = rollDice('d20+5', dice(15));
    expect(imposeDisadvantage(roll, dice(4))!.total).toBe(9);
    expect(imposeDisadvantage(roll, dice(18))!.total).toBe(20);
  });

  it('mit Vorteil: der erste W20 gilt', () => {
    const roll = rollDice('2d20kh1+5', dice(3, 17));
    expect(roll.total).toBe(22);
    expect(imposeDisadvantage(roll, dice())!.total).toBe(8);
    expect(imposeDisadvantage(rollDice('2d6', dice(1, 2)), dice())).toBeNull();
  });

  it('kritischen Schaden zurückrechnen', () => {
    for (const x of ['1d8+3', '2d6r2+3+1d4', '1d6-1'])
      expect(uncritExpression(critExpression(x))).toBe(x);
  });
});

describe('Nahkampf der Barbaren und Mönche', () => {
  it('Brutaler kritischer Treffer: Stufe und Würfel der Waffe', () => {
    const of = (level: number, damage: string) =>
      brutalTerm('2014', sheet({ class: `Barbar ${level}` }), damage);
    expect(of(8, '1d12+4')).toBeNull();
    expect(of(9, '1d12+4')).toBe('1d12');
    expect(of(13, '2d6r2+4')).toBe('2d6r2');
    expect(of(17, '1d8+3+1d4')).toBe('3d8');
    expect(of(17, '5')).toBeNull();
  });

  const STAFF = item({ name: 'Kampfstab', roll: '1d6', weapon: 'str' });
  const monk = (level: number, items: SheetItem[]) =>
    sheet({ class: `Mönch ${level}`, str: 10, dex: 16, prof: 2 }, items);

  it('Kampfkunst mit Mönchswaffen: Geschick und größerer Würfel', () => {
    expect(weaponAttack(monk(1, [STAFF]), STAFF)).toMatchObject({
      attack: 'd20+5',
      damage: '1d6+3',
    });
    expect(weaponAttack(monk(11, [STAFF]), STAFF)!.damage).toBe('1d8+3');
    const mace = item({ name: 'Morgenkeule', roll: '1d6', weapon: 'str' });
    const noted = { ...mace, note: 'Einfache Nahkampfwaffe' };
    expect(weaponAttack(monk(1, [mace]), mace)!.damage).toBe('1d6');
    expect(weaponAttack(monk(1, [noted]), noted)!.damage).toBe('1d6+3');
    const big = { ...noted, note: 'Einfache Nahkampfwaffe · zweihändig' };
    expect(weaponAttack(monk(1, [big]), big)!.damage).toBe('1d6');
  });

  it('nicht in Rüstung, nicht mit Schild, nicht für andere', () => {
    for (const name of ['Lederrüstung', 'Schild']) {
      const c = monk(11, [STAFF, item({ name, equipped: true })]);
      expect(weaponAttack(c, STAFF)!.damage).toBe('1d6');
    }
    const rogue = sheet({ class: 'Schurke 11', str: 10, dex: 16 }, [STAFF]);
    expect(weaponAttack(rogue, STAFF)!.damage).toBe('1d6');
  });

  it('Mönchswaffe mit Geschick zählt nicht als Angriff mit Stärke', () => {
    expect(strengthAttack('2014', monk(1, [STAFF]), STAFF, false)).toBe(false);
    expect(strengthAttack('2014', sheet({ str: 10, dex: 16 }), STAFF, false)).toBe(true);
    expect(strengthAttack('2014', sheet({}), STAFF, true)).toBe(false);
    expect(strengthAttack('2014', sheet({}), null, false)).toBe(false);
  });
});

describe('Durchatmen als Schnellwurf', () => {
  it('Kämpfer nutzen den eigenen Knopf, andere behalten den Wurf', () => {
    const items = [item({ name: 'Durchatmen (Bonusaktion)', kind: 'ability', roll: '1d10+1' })];
    const labels = (cls: string) =>
      itemQuickRolls({ templateId: 'dnd5e', values: { class: cls }, items }).map((q) => q.label);
    expect(labels('Kämpfer 1')).toEqual([]);
    expect(labels('Schurke 1')).toEqual(['Durchatmen (Bonusaktion)']);
  });
});
