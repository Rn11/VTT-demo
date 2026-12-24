import { describe, expect, it } from 'vitest';
import {
  SRD_ENTRIES,
  compendiumDataSchema,
  formatBonuses,
  lairOptions,
  legendaryInfo,
  legendaryResistance,
  monsterQuickRolls,
  monsterSheetValues,
  multiattackPlan,
  parseBonuses,
  parseSave,
  parseStatblock,
  type MonsterStats,
} from '../src';
import * as texts from './statblock-fixtures';

const read = (text: string) => parseStatblock(text)!;
const monster = (text: string): MonsterStats => read(text).entry.monster!;
const roll = (m: MonsterStats, label: string) =>
  monsterQuickRolls(m).find((q) => q.label === label)!;
const values = (m: MonsterStats) => monsterSheetValues(m, 'HG');
const plan = (m: MonsterStats) =>
  multiattackPlan(
    values(m),
    m.actions.filter((a) => a.hit !== null).map((a) => a.name),
  );

describe('Werteblock D&D 5e', () => {
  it.each(Object.entries(texts))(
    '%s ergibt einen speicherbaren Eintrag ohne Lücken',
    (_n, text) => {
      const r = read(text);
      expect(compendiumDataSchema.safeParse(r.entry).error).toBeUndefined();
      expect(r.missing).toEqual([]);
    },
  );

  it('liest einen Drachen aus einem PDF samt legendärer Aktionen', () => {
    const m = monster(texts.SRD_DRAGON);
    expect(m).toMatchObject({
      type: 'Huge dragon',
      alignment: 'chaotic evil',
      ac: 19,
      hp: 256,
      hitDice: '19d12+133',
      speed: 12,
      speedNote: 'climb 40 ft, fly 80 ft',
      abilities: [27, 10, 25, 16, 13, 21],
      cr: '17',
      immune: ['fire'],
      portrait: 'dragon',
      bonuses: { saveDex: 6, saveCon: 13, saveWis: 7, saveCha: 11, perception: 13, stealth: 6 },
    });
    expect(values(m)).toMatchObject({ flySpeed: 24, blindsight: 18, darkvision: 36 });
    expect(plan(m)).toEqual(['Bite', 'Claw', 'Claw']);
    expect(roll(m, 'Bite ⚔').expression).toBe('2d10+8+2d6');
    expect(roll(m, 'Fire Breath (Recharge 5–6) ⚔')).toMatchObject({
      expression: '18d6',
      damageType: 'fire',
      save: { ability: 'dex', dc: 21, half: true },
    });
    expect(roll(m, 'Wing Attack ⚔').save).toMatchObject({
      dc: 22,
      half: false,
      condition: 'prone',
    });
    expect(legendaryResistance(values(m))).toBe(3);
    expect(legendaryInfo(values(m))).toEqual({
      actions: 3,
      options: [
        { name: 'Detect', cost: 1 },
        { name: 'Tail Attack', cost: 1 },
        { name: 'Wing Attack', cost: 2 },
      ],
    });
  });

  it('gleicht dem eingebauten Eintrag desselben Monsters', () => {
    const built = SRD_ENTRIES.find((e) => e.nameEn === 'Adult Red Dragon')!.monster!;
    const m = monster(texts.SRD_DRAGON);
    for (const key of [
      'ac',
      'hp',
      'hitDice',
      'speed',
      'abilities',
      'cr',
      'bonuses',
      'immune',
    ] as const)
      expect(m[key], key).toEqual(built[key]);
    expect(m.actions.map((a) => a.damage).filter(Boolean)).toEqual(
      built.actions.map((a) => a.damage),
    );
  });

  it('liest Attribute untereinander, Markdown und eine lähmende Klaue', () => {
    const m = monster(texts.SRD_GHOUL);
    expect(m.abilities).toEqual([13, 15, 10, 7, 10, 6]);
    expect(m.traits).toEqual([
      { name: 'Condition Immunities', text: 'charmed, exhaustion, poisoned' },
    ]);
    expect(m.actions[1]!.onHit).toEqual({
      ability: 'con',
      dc: 10,
      half: false,
      condition: 'paralyzed',
      rounds: 10,
      repeat: true,
    });
  });

  it('trennt Bissschaden, Gift und die Folge bei 0 TP', () => {
    const m = monster(texts.SRD_SPIDER);
    expect(m.languages).toBe('');
    expect(m.actions[0]).toMatchObject({
      hit: 5,
      damage: '1d8+3',
      onHit: { ability: 'con', dc: 11, half: true, damage: '2d8', damageType: 'poison' },
    });
    expect(m.actions[0]!.onHit).not.toHaveProperty('condition');
    expect(m.actions[1]).toMatchObject({ name: 'Web (Recharge 5–6)', hit: 5, damage: '' });
  });

  it('liest deutsche Bücher: Trennstriche, SG im Wort, Hort', () => {
    const m = monster(texts.GERMAN_BOOK);
    expect(read(texts.GERMAN_BOOK).entry.name).toBe('Nebelschreiter');
    expect(m).toMatchObject({
      hp: 95,
      hitDice: '10d10+40',
      speed: 9,
      abilities: [18, 14, 18, 8, 12, 10],
      resist: ['cold', 'acid'],
      immune: ['poison'],
      bonuses: { saveCon: 7, saveWis: 4, stealth: 5, perception: 4 },
    });
    expect(m.traits.map((t) => t.name)).toEqual([
      'Immun gegen Zustände',
      'Weitere Resistenzen',
      'Mehrfachangriff',
      'Feuchte Gestalt',
      'Ausweichen im Dunst (Reaktion)',
      'Legendäre Aktionen (2)',
      'Hortaktionen',
    ]);
    expect(m.traits[3]!.text).toContain('Ritzen bewegen, die');
    expect(m.actions.map((a) => a.name)).toEqual(['Biss', 'Klaue', 'Eisiger Atem (Aufladung 5–6)']);
    expect(plan(m)).toEqual(['Biss', 'Klaue', 'Klaue']);
    expect(m.actions[0]!.damage).toBe('2d8+4+2d6');
    expect(m.actions[1]!.onHit).toEqual({
      ability: 'str',
      dc: 15,
      half: false,
      condition: 'prone',
    });
    expect(roll(m, 'Eisiger Atem (Aufladung 5–6) ⚔').save).toMatchObject({
      ability: 'con',
      half: true,
    });
    expect(lairOptions(values(m))).toEqual(['Dichter Nebel steigt auf', 'Der Boden gefriert']);
    expect(legendaryInfo(values(m))?.actions).toBe(2);
  });

  it('liest den Aufbau von 2024', () => {
    const m = monster(texts.MODERN);
    expect(m).toMatchObject({
      ac: 16,
      cr: '4',
      abilities: [16, 12, 16, 8, 14, 6],
      immune: ['poison', 'psychic'],
      bonuses: { saveStr: 5, saveWis: 4, perception: 4, init: 4 },
    });
    expect(plan(m)).toEqual(['Hooked Spear', 'Hooked Spear']);
    expect(legendaryResistance(values(m))).toBe(2);
    expect(roll(m, 'Light Bolt').range).toEqual({ normal: 18, long: 18 });
    expect(roll(m, 'Blinding Flare (Recharge 6) ⚔').save).toMatchObject({ dc: 13, half: true });
    expect(m.actions.at(-1)).toMatchObject({ name: 'Riposte (Reaction)', hit: 5 });
  });

  it('behält Zauberlisten und zeigt Unbekanntes', () => {
    const r = read(texts.CASTER);
    const m = r.entry.monster!;
    expect(m.traits.map((t) => t.name)).toEqual(['Spellcasting', 'Sure Step']);
    expect(m.traits[0]!.text).toContain(
      '\n1st level (4 slots): entangle, fog cloud, healing word\n',
    );
    expect(m.bonuses).toEqual({ nature: 4, spellDc: 13 });
    expect(m.actions[0]!.damage).toBe('1');
    expect(r.unknown).toEqual(['Basket Weaving +9']);
    expect(r.entry.text).toContain('Basket Weaving +9');
  });

  it('meldet Lücken statt sie zu verschweigen', () => {
    const r = read('Schlammkriecher\nRK 11\nTP 9 (2W8)');
    expect(r.entry).toMatchObject({ name: 'Schlammkriecher', monster: { ac: 11, hp: 9 } });
    expect(r.missing).toEqual(['type', 'speed', 'abilities', 'cr', 'actions']);
  });

  it('hält Merkmale mit Feldnamen, bedingte Abwehr und Einleitungen fest', () => {
    const r = read(`Dusk Beast
Large monstrosity, unaligned
AC 13
HP 30 (4d10 + 8)
Speed 30 ft.
Damage Resistances piercing and slashing while in dim light; fire
Challenge 3 (700 XP)
Initiative Advantage. The beast has advantage on initiative rolls.
Senses of the Hunter. The beast cannot be surprised.
Actions
Bite. Melee Weapon Attack: +5 to hit, reach 5 ft., one target. Hit: 5 (1d6 + 2) piercing damage.
Legendary Actions
The beast can take 2 legendary actions. It cannot use them while frightened.
Dash. The beast moves.
Lair Actions
On initiative count 20 the lair acts. It cannot repeat an effect.
• Rocks fall from the ceiling.`);
    const m = r.entry.monster!;
    const text = (name: string) => m.traits.find((t) => t.name === name)?.text;
    expect(m.resist).toEqual(['fire']);
    expect(text('Other Resistances')).toBe('piercing and slashing while in dim light');
    expect(text('Initiative Advantage')).toContain('advantage on initiative');
    expect(text('Senses of the Hunter')).toContain('cannot be surprised');
    expect(text('Legendary Actions (2)')).toContain('while frightened');
    expect(text('Lair Actions')).toContain('cannot repeat an effect');
    expect(lairOptions(values(m))).toEqual(['Rocks fall from the ceiling']);
  });

  it('bleibt bei sinnlosem Text schnell', () => {
    const junk = 'repeat end of Ende Zug wiederhol Ende '.repeat(700);
    const start = Date.now();
    read(`AC 10\nHP 5\nActions\nBite. +5 to hit. DC 12 Wisdom saving throw or stunned ${junk}`);
    expect(Date.now() - start).toBeLessThan(5000);
  });

  it('kürzt Überlanges und bleibt speicherbar', () => {
    const many = Array.from({ length: 25 }, (_, i) => `Trait Number ${i + 1}. It hums.`);
    const r = read(
      [
        'Blob',
        'Large ooze, unaligned',
        'AC 999',
        'HP 0',
        'CR 1',
        ...many,
        `Long One. ${'x '.repeat(3000)}`,
      ].join('\n'),
    );
    expect(compendiumDataSchema.safeParse(r.entry).success).toBe(true);
    expect(r.entry.monster!.traits).toHaveLength(20);
    expect(r.unknown.join('\n')).toContain('Trait Number 25');
  });

  it.each(['', 'Nur eine kleine Geschichte.', '\n\n---\n'])(
    'erkennt keinen Block in %j',
    (text) => {
      expect(parseStatblock(text)).toBeNull();
    },
  );
});

describe('Kurzform Shadowdark', () => {
  it('liest englisch mit Umbruch', () => {
    const { entry } = read(texts.SHADOWDARK_EN);
    expect(entry).toMatchObject({
      system: 'shadowdark',
      monster: null,
      name: 'Root Stalker',
      text: 'A knot of wet roots that walks on three legs.',
      creature: {
        values: { ac: 13, hp: 14, hpMax: 14, level: 3, str: 16, int: 4, cha: 2, alignment: 'C' },
        attacks: [
          { name: 'Lash', skill: 4, damage: '1d8', text: '2× · 1d8 + grab' },
          { name: 'Thorn', skill: 2, damage: '1d4', text: 'far · 1d4' },
        ],
      },
    });
    expect(entry.creature!.values['talents']).toBe(
      'Movement: near (climb)\nGrab: The target is stuck until it passes a DC 12 Strength check.\nMudborn: Half damage from fire.',
    );
  });

  it('liest deutsche Kürzel', () => {
    const { creature } = read(texts.SHADOWDARK_DE).entry;
    expect(creature!.values).toMatchObject({ ac: 12, level: 1, str: 6, dex: 14, alignment: 'N' });
    expect(creature!.attacks).toEqual([{ name: 'Schwall', text: '1W6', skill: 2, damage: '1d6' }]);
  });
});

describe('Kurzform Shadowdark: Dauer', () => {
  it('nimmt eine Dauer nicht als Schaden', () => {
    const r = read(
      'Spitter\nAC 11, HP 5, ATK 1 spit (near) +2 (paralyzed 1d4 rounds), MV near, S +0, LV 1',
    );
    expect(r.entry.creature!.attacks[0]).toMatchObject({ name: 'Spit', damage: '' });
  });
});

describe('Rettungswürfe und Fertigkeiten als Text', () => {
  it('liest die Anzeige aller SRD-Monster zurück', () => {
    for (const e of SRD_ENTRIES)
      for (const lang of ['de', 'en'] as const)
        if (e.monster) {
          const back = parseBonuses(formatBonuses(e.monster.bonuses, lang));
          expect.soft(back, `${e.id} ${lang}`).toEqual({ bonuses: e.monster.bonuses, rest: '' });
        }
  });
});

describe('Rettungswurf aus Buchtexten', () => {
  it('hält „innerhalb“ und halbe Bewegung nicht für halben Schaden', () => {
    expect(parseSave('GE-Rettungswurf SG 12, innerhalb von 3 m')?.half).toBe(false);
    expect(parseSave('GE-Rettungswurf SG 12, anderthalb Meter')?.half).toBe(false);
    expect(parseSave('DC 12 Dex save; then flies up to half its flying speed')?.half).toBe(false);
    expect(parseSave('GE-Rettungswurf SG 12, bei Erfolg die Hälfte')?.half).toBe(true);
    expect(parseSave('DC 12 Dex save, half as much damage')?.half).toBe(true);
  });

  it('erkennt die Wiederholung in ganzen Sätzen', () => {
    const text =
      'KO-Rettungswurf SG 12 oder 1 Minute gelähmt. Am Ende jedes eigenen Zugs kann das Ziel den Wurf wiederholen.';
    expect(parseSave(text)).toMatchObject({ condition: 'paralyzed', rounds: 10, repeat: true });
  });
});
