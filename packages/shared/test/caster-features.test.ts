import { describe, expect, it } from 'vitest';
import {
  canRecover,
  changePool,
  destroyCr,
  empowerRoll,
  kiDc,
  knownMetamagic,
  levelCasterItems,
  metaCost,
  metaProblem,
  poolLeft,
  poolMax,
  recoverable,
  resistsTurning,
  rollDice,
  sheetCr,
  spellByLabel,
  turnedKinds,
  unarmedRolls,
  unarmedStrike,
  isUnarmed,
  type Character,
  type SheetItem,
} from '../src';

const item = (it: Partial<SheetItem> & { name: string }): SheetItem => ({
  kind: 'ability',
  qty: 1,
  note: '',
  roll: '',
  uses: null,
  usesMax: null,
  ...it,
});
const sheet = (values: Character['values'], items: SheetItem[] = []) => ({
  templateId: 'dnd5e' as const,
  values,
  items,
});

describe('Vorräte', () => {
  it('Höchstwerte je Klasse und Stufe', () => {
    expect(poolMax(sheet({ class: 'Zauberer 1' }), 'sorcery')).toBe(0);
    expect(poolMax(sheet({ class: 'Zauberer 5' }), 'sorcery')).toBe(5);
    expect(poolMax(sheet({ class: 'Mönch 2' }), 'ki')).toBe(2);
    expect(poolMax(sheet({ class: 'Kleriker 6' }), 'channel')).toBe(2);
    expect(poolMax(sheet({ class: 'Paladin 3' }), 'channel')).toBe(1);
    expect(poolMax(sheet({ class: 'Magier 1' }), 'recovery')).toBe(1);
  });

  it('zählt den vorhandenen Eintrag oder legt ihn an', () => {
    const bare = sheet({ class: 'Mönch 3' });
    expect(poolLeft(bare, 'ki')).toBe(3);
    expect(changePool(bare, 'ki', -1)).toMatchObject([{ name: 'Ki', uses: 2, usesMax: 3 }]);
    const own = sheet({ class: 'Mönch 3' }, [
      item({ name: 'Ki-verstärkte Schläge' }),
      item({ name: 'Ki (3 Punkte)', uses: 1, usesMax: 3 }),
    ]);
    expect(poolLeft(own, 'ki')).toBe(1);
    expect(changePool(own, 'ki', -5)[1]).toMatchObject({ uses: 0 });
    expect(changePool(own, 'ki', 9)[1]).toMatchObject({ uses: 3 });
  });

  it('wächst beim Stufenaufstieg, von Hand geänderte Höchstzahl bleibt', () => {
    const [was, now] = [sheet({ class: 'Zauberer 2' }), sheet({ class: 'Zauberer 3' })];
    const spent = item({ name: 'Zauberpunkte', uses: 0, usesMax: 2 });
    expect(levelCasterItems([spent], was, now, 'de')).toMatchObject([{ uses: 1, usesMax: 3 }]);
    const manual = { ...spent, usesMax: 9 };
    expect(levelCasterItems([manual], was, now, 'de')).toEqual([manual]);
    const first = levelCasterItems([], sheet({ class: 'Zauberer 1' }), was, 'en');
    expect(first).toMatchObject([{ name: 'Sorcery Points', uses: 2, usesMax: 2 }]);
  });
});

describe('Mönch', () => {
  const monk = sheet({ class: 'Mönch 5', dex: 16, str: 10, wis: 14, prof: 3 });

  it('waffenloser Schlag mit Kampfkunstwürfel und besserem Attribut', () => {
    expect(unarmedStrike('2014', monk)).toEqual({ attack: 'd20+6', damage: '1d6+3' });
    expect(kiDc(monk)).toBe(13);
    const rolls = unarmedRolls('2014', monk);
    expect(rolls.map((r) => r.cost)).toEqual(['attack', undefined, 'bonus', undefined]);
    expect(isUnarmed(monk, rolls[2]!.label)).toBe(true);
    expect(isUnarmed(monk, 'Kampfstab')).toBe(false);
    const fists = unarmedRolls('2014', sheet({ class: 'Kämpfer 5', str: 16, prof: 3 }));
    expect(fists.map((r) => [r.expression, r.cost])).toEqual([
      ['d20+6', 'attack'],
      ['4', undefined],
    ]);
  });
});

describe('Metamagie', () => {
  const chosen = { metamagic1: 'quickened', metamagic2: 'twinned', metamagic3: 'subtle' };

  it('nur gewählte Arten, so viele wie die Stufe erlaubt', () => {
    expect(knownMetamagic('2014', sheet({ class: 'Zauberer 2', ...chosen }))).toEqual([]);
    expect(knownMetamagic('2014', sheet({ class: 'Zauberer 3', ...chosen }))).toEqual([
      'quickened',
      'twinned',
    ]);
    expect(knownMetamagic('2014', sheet({ class: 'Zauberer 10', ...chosen }))).toHaveLength(3);
  });

  it('Kosten', () => {
    expect([metaCost('2014', 'twinned', 0), metaCost('2014', 'twinned', 3)]).toEqual([1, 3]);
    expect([metaCost('2014', 'quickened', 5), metaCost('2014', 'heightened', 1)]).toEqual([2, 3]);
  });

  it('prüft, ob sie zum Zauber passt', () => {
    const at = (note: string, name = 'Zauber') => ({ name, note });
    const cast = { targets: 1, save: true };
    expect(metaProblem('2014', 'quickened', at('Aktion, 36 m'), cast)).toBeNull();
    expect(metaProblem('2014', 'quickened', at('Bonusaktion, 18 m'), cast)).toBe('metaAction');
    expect(metaProblem('2014', 'careful', at(''), { targets: 1, save: false })).toBe('metaSave');
    expect(metaProblem('2014', 'extended', at(''), { ...cast, rounds: 1 })).toBe('metaDuration');
    expect(metaProblem('2014', 'extended', at(''), { ...cast, rounds: 10 })).toBeNull();
    expect(metaProblem('2014', 'twinned', at('Aktion, 36 m'), { ...cast, targets: 2 })).toBeNull();
    for (const it of [at('Aktion, 36 m', 'Sengender Strahl'), at('Aktion, selbst')])
      expect(metaProblem('2014', 'twinned', it, { ...cast, targets: 2 })).toBe('metaTwin');
    expect(metaProblem('2014', 'twinned', at('Aktion, 36 m'), cast)).toBe('metaTwin');
    expect(
      metaProblem('2014', 'twinned', at('Aktion, 45 m, 6 m Radius'), { ...cast, targets: 2 }),
    ).toBe('metaTwin');
    expect(metaProblem('2014', 'twinned', at(''), { targets: 2, save: false, buff: 'bless' })).toBe(
      'metaTwin',
    );
  });

  it('findet den Zauber auch mit Gradangabe', () => {
    const c = sheet({}, [item({ name: 'Feuerball', level: 3 }), item({ name: 'Ausfall' })]);
    expect(spellByLabel(c, 'Feuerball (Grad 4)')?.name).toBe('Feuerball');
    expect(spellByLabel(c, 'Feuerball')?.name).toBe('Feuerball');
    expect(spellByLabel(c, 'Ausfall')).toBeNull();
  });

  it('verstärkt die niedrigsten Würfel, ohne den alten Wurf zu ändern', () => {
    const values = [1, 6, 2, 5];
    const roll = rollDice('4d6+2', () => values.shift()!);
    expect(roll.total).toBe(16);
    const next = empowerRoll(roll, 1, () => 6)!;
    expect(next.dice).toBe(1);
    expect(next.roll.total).toBe(21);
    expect(roll.total).toBe(16);
    const high = rollDice('2d6', () => 6);
    expect(empowerRoll(high, 3, () => 1)).toBeNull();
  });
});

describe('Arkane Erholung', () => {
  it('halbe Stufe aufgerundet, nur verbrauchte Plätze', () => {
    const c = sheet({
      class: 'Magier 5',
      slotMax1: 4,
      slot1: 2,
      slotMax2: 3,
      slot2: 2,
      slotMax3: 2,
    });
    expect(recoverable(c)).toEqual([
      { level: 1, spent: 2 },
      { level: 2, spent: 1 },
    ]);
    expect(canRecover(c, [1, 2])).toBe(true);
    expect(canRecover(c, [1, 1, 1])).toBe(false);
    expect(canRecover(c, [2, 2])).toBe(false);
    expect(canRecover(c, [3])).toBe(false);
    expect(canRecover(c, [])).toBe(false);
  });

  it('Natürliche Erholung zählt die Druidenstufe', () => {
    const c = sheet({ class: 'Druide (Zirkel des Landes) 3 / Magier 1', slotMax1: 4, slot1: 1 });
    expect(canRecover(c, [1, 1], 'natural')).toBe(true);
    expect(canRecover(c, [1, 1])).toBe(false);
  });
});

describe('Göttliche Macht', () => {
  it('Arten je Klasse, Zerstören ab Stufe 5', () => {
    expect(turnedKinds('2014', sheet({ class: 'Kleriker 2' }), 'turnUndead')).toEqual(['undead']);
    expect(turnedKinds('2014', sheet({ class: 'Kleriker 1' }), 'turnUndead')).toEqual([]);
    expect(turnedKinds('2014', sheet({ class: 'Kleriker 9' }), 'turnUnholy')).toEqual([]);
    expect([4, 5, 8, 17].map((n) => destroyCr('2014', sheet({ class: `Kleriker ${n}` })))).toEqual([
      null,
      0.5,
      1,
      4,
    ]);
  });

  it('liest HG und Vorteil vom Monsterbogen', () => {
    expect(sheetCr({ values: { class: 'HG 1/4' } })).toBe(0.25);
    expect(sheetCr({ values: { class: 'Kleriker 5' } })).toBeNull();
    const features = 'Trotz: Vorteil auf Rettungswürfe gegen Untote vertreiben.';
    expect(resistsTurning({ values: { features } })).toBe(true);
    expect(resistsTurning({ values: { features: 'Vorteil auf Wahrnehmung.' } })).toBe(false);
  });
});
