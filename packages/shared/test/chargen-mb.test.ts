import { describe, expect, it } from 'vitest';
import {
  MB_ABILITY_ROLL_EXPRESSION,
  MB_BODIES,
  MB_CLASSES,
  MB_CLASS_KEYS,
  MB_CONTAINERS,
  MB_FLAWS,
  MB_GIFT_SIDES,
  MB_HABITS,
  MB_ODDITIES,
  MB_POWERS,
  MB_RANDOM_CHOICE,
  MB_TOOLS,
  MB_WEAPONS,
  MbChargenError,
  buildMorkBorg,
  isMbPower,
  mbAbilities,
  mbAbilityValue,
  mbArmorTier,
  mbGearDice,
  mbPowerBlock,
  mbWeaponOf,
  mbWeaponRolls,
  parseDice,
  rollMorkBorg,
  sheetItemSchema,
  validateMbChoice,
  type Character,
  type MbChoice,
} from '../src';

const scores = { strength: 10, agility: 13, presence: 8, toughness: 16 };
const choice = (o: Partial<MbChoice> = {}): MbChoice => ({ ...MB_RANDOM_CHOICE, scores, ...o });
/** Gleichmäßiger, wiederholbarer Zufall. */
const seeded = (seed: number) => {
  let s = seed;
  return (sides: number) => {
    s = (s * 48271) % 2147483647;
    return (s % sides) + 1;
  };
};
const sheet = (b: ReturnType<typeof buildMorkBorg>) =>
  ({ templateId: 'morkborg', ...b }) as unknown as Character;

describe('Mörk-Borg-Erstellung: Werte', () => {
  it('würfelt vier Gruppen 3W6', () => {
    const terms = parseDice(MB_ABILITY_ROLL_EXPRESSION);
    expect(terms).toHaveLength(4);
    expect(terms.every((x) => x.type === 'dice' && x.count === 3 && x.sides === 6)).toBe(true);
  });

  it('rechnet die Summe in −3 bis +3 um', () => {
    const at = [1, 4, 5, 6, 7, 8, 9, 12, 13, 14, 15, 16, 17, 20];
    expect(at.map(mbAbilityValue)).toEqual([-3, -3, -2, -2, -1, -1, 0, 0, 1, 1, 2, 2, 3, 3]);
  });

  it('Klasse und gewählte Fähigkeiten ändern die Summe vor dem Umrechnen', () => {
    expect(mbAbilities(scores, 'butcher', [])).toEqual({
      strength: 0,
      agility: 0,
      presence: -1,
      toughness: 2,
    });
    expect(mbAbilities(scores, 'nobody', ['presence', 'toughness'])).toEqual({
      strength: 0,
      agility: 1,
      presence: 0,
      toughness: 3,
    });
    // Nur ohne Klasse gibt es den freien Aufschlag.
    expect(mbAbilities(scores, 'butcher', ['toughness']).toughness).toBe(2);
  });
});

describe('Mörk-Borg-Erstellung: Wahl prüfen', () => {
  const bad = (o: Partial<MbChoice>) =>
    expect(() => validateMbChoice(choice(o)), JSON.stringify(o)).toThrow(MbChargenError);

  it('lehnt ab, was die Klasse nicht hergibt', () => {
    bad({ cls: 'nobody', gift: 0 });
    bad({ cls: 'butcher', boosts: ['strength', 'agility'] });
    bad({ cls: 'nobody', boosts: ['strength', 'strength'] });
    bad({ cls: 'gravedigger', weapon: 9 });
    bad({ cls: 'gallowsbird', armor: 2 });
    bad({ weapon: 0 });
    bad({ gift: 0 });
  });

  it('eine Schriftrolle begrenzt Waffe und Rüstung', () => {
    const tool = MB_TOOLS.indexOf('scrollBlack');
    expect(mbGearDice('butcher', true)).toEqual({ weapon: 6, armor: 2 });
    expect(() => validateMbChoice(choice({ cls: 'butcher', weapon: 9, armor: 3 }))).not.toThrow();
    bad({ cls: 'butcher', weapon: 9, tool });
    bad({ cls: 'butcher', armor: 3, tool });
  });
});

describe('Mörk-Borg-Erstellung: Bogen', () => {
  it('baut aus fester Wahl einen spielfertigen Bogen', () => {
    const pick = choice({
      cls: 'butcher',
      gift: 0,
      body: 0,
      flaw: 1,
      habit: 2,
      weapon: 9,
      armor: 2,
      container: 3,
      tool: MB_TOOLS.indexOf('torch'),
      oddity: MB_ODDITIES.indexOf('shield'),
    });
    const r = rollMorkBorg(pick, () => 3);
    const b = buildMorkBorg(r, 'de');
    expect(b.values).toMatchObject({
      class: 'Schlachtknecht',
      hpMax: 5,
      hp: 5,
      omenDie: 2,
      powersLeft: 2,
      silver: 60,
      armorTier: 2,
      armor: 'Kettenrock (−W4)',
      shield: true,
    });
    expect(b.values['traits']).toContain(MB_FLAWS[1]![0]);
    expect(b.items.map((i) => [i.name, i.qty])).toEqual([
      ['Henkersklinge', 1],
      ['Rucksack', 1],
      ['Wasserschlauch', 1],
      ['Trockenes Brot', 3],
      ['Fackel', 4],
      ['Fleischerhaken', 1],
    ]);
    const attacks = mbWeaponRolls(sheet(b), () => ({})).map((q) => q.label);
    expect(attacks).toEqual([
      'Henkersklinge',
      'Henkersklinge ⚔',
      'Fleischerhaken',
      'Fleischerhaken ⚔',
    ]);
    expect(buildMorkBorg(r, 'en').values['armor']).toBe('Ring coat (−d4)');
  });

  it('TP mindestens 1, Kräfte nie unter 0', () => {
    const low = { strength: 3, agility: 3, presence: 3, toughness: 3 };
    const b = buildMorkBorg(rollMorkBorg(choice({ scores: low, cls: 'debtknight' }), () => 1));
    expect(b.values).toMatchObject({ hpMax: 1, hp: 1, powersLeft: 0 });
  });

  it('doppelter Fund zählt zusammen, zwei Schriftrollen sind verschieden', () => {
    const rope = { tool: MB_TOOLS.indexOf('rope'), oddity: MB_ODDITIES.indexOf('rope') };
    const twice = buildMorkBorg(rollMorkBorg(choice({ cls: 'nobody', ...rope }), () => 1));
    expect(twice.items.find((i) => i.name.startsWith('Seil'))?.qty).toBe(2);
    const scrolls = {
      tool: MB_TOOLS.indexOf('scrollBlack'),
      oddity: MB_ODDITIES.indexOf('scrollWhite'),
    };
    const { powers } = rollMorkBorg(choice({ cls: 'ashmonk', ...scrolls }), () => 1);
    expect(new Set(powers).size).toBe(3);
    const side = (k: string) => MB_POWERS.find((p) => p.key === k)!.side;
    expect(powers.slice(0, 2).map(side)).toEqual(['black', 'white']);
  });

  it('schwer Gewähltes schließt gewürfelte Schriftrollen aus', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const heavy = choice({ cls: 'nobody', weapon: 9, armor: 3 });
      const r = rollMorkBorg(heavy, seeded(seed * 7919));
      expect(r.powers).toEqual([]);
      expect([r.weapon, r.armor]).toEqual([9, 3]);
    }
  });

  it('doppelte Salbe behält alle Anwendungen', () => {
    const salve = { tool: MB_TOOLS.indexOf('salve'), oddity: MB_ODDITIES.indexOf('salve') };
    const b = buildMorkBorg(rollMorkBorg(choice({ cls: 'nobody', ...salve }), () => 1));
    expect(b.items.find((i) => i.name === 'Wundsalbe')).toMatchObject({
      qty: 2,
      uses: 6,
      usesMax: 6,
    });
  });

  it('alles zufällig ergibt immer einen gültigen Helden', () => {
    const seen = new Set<string>();
    for (let seed = 1; seed <= 400; seed++) {
      const r = rollMorkBorg(MB_RANDOM_CHOICE, seeded(seed * 7919));
      seen.add(r.cls);
      for (const lang of ['de', 'en'] as const) {
        const b = buildMorkBorg(r, lang);
        const c = sheet(b);
        for (const i of b.items) expect(sheetItemSchema.safeParse(i).success, i.name).toBe(true);
        expect(mbWeaponOf(c, b.items[0]!), b.items[0]!.name).not.toBeNull();
        const powers = b.items.filter((i) => isMbPower(c, i));
        expect(powers).toHaveLength(r.powers.length);
        // Wer Kräfte hat, trägt nichts, was sie stört.
        if (powers.length) {
          expect(mbArmorTier(c)).toBeLessThanOrEqual(1);
          expect(mbPowerBlock(c)).not.toBe('armor');
        }
      }
    }
    expect(seen.size).toBe(MB_CLASS_KEYS.length);
  });
});

describe('Mörk-Borg-Erstellung: Daten', () => {
  it('Listen sind vollständig und zweisprachig', () => {
    expect(MB_CONTAINERS).toHaveLength(6);
    expect([MB_TOOLS.length, MB_ODDITIES.length]).toEqual([12, 12]);
    for (const list of [MB_BODIES, MB_FLAWS, MB_HABITS]) {
      expect(list).toHaveLength(20);
      expect(new Set(list.map((n) => n[0])).size).toBe(20);
      for (const [de, en] of list) expect(de && en && de !== en).toBe(true);
    }
    expect(MB_WEAPONS).toHaveLength(10);
  });

  it('Gaben passen in den Bogen und gelten nicht als Kraft', () => {
    for (const k of MB_CLASS_KEYS) {
      const { gifts, boosts } = MB_CLASSES[k];
      expect(gifts.length).toBe(boosts ? 0 : MB_GIFT_SIDES);
      for (const g of gifts)
        for (const i of [0, 1] as const)
          expect(
            isMbPower(
              { templateId: 'morkborg' },
              { kind: g.kind, name: g.name[i], note: g.note[i] },
            ),
          ).toBe(false);
    }
  });
});
