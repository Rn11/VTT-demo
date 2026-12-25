import { describe, expect, test } from 'vitest';
import {
  BUILD_KINDS,
  DND_CLASS_KEYS,
  EDITIONS,
  blankBuild,
  blankFeature,
  buildCharacter,
  buildCharacter2024,
  buildCopy,
  buildNameTaken,
  buildNamesOk,
  buildSchema,
  buildSources,
  classNameOk,
  classSpellOptions,
  compendiumDataSchema,
  freeName,
  gainFeatures,
  materialKey,
  ownRef,
  parseClasses,
  planLevelUp,
  preparedLimit,
  restSheet,
  rulebook,
  type Build,
  type BuildFeature,
  type BuildOf,
  type Character,
  type ChargenChoice,
  type Chargen2024Choice,
  type CompendiumEntry,
} from '../src';

const entry = (id: string, name: string, build: Build): CompendiumEntry => ({
  ...{ id, adventureId: 'a', kind: build.type, name, nameEn: '', system: 'dnd5e', tags: [] },
  ...{ text: '', source: 'custom', meta: '', roll: '', level: null, uses: null, build },
  ...{ monster: null, creature: null, assetId: null },
});

const runes: BuildFeature = {
  ...blankFeature(1),
  ...{ name: 'Runen', text: 'Eine Rune glüht.', roll: '1d6', uses: 'int', refresh: 'shortOne' },
};
const warden: BuildOf<'class'> = {
  ...(blankBuild('class') as BuildOf<'class'>),
  ...{
    die: 10,
    saves: ['con', 'int'],
    skills: ['arcana', 'athletics', 'history'],
    gear: 'fighter',
  },
  cast: { like: 'wizard', list: 'wizard', ability: 'int' },
  subName: 'Glyphe',
  features: [
    { ...runes, spells: ['Schild'] },
    { ...runes, level: 3, roll: '2d6', spells: [] },
    { ...blankFeature(2), name: 'Steinhaut' },
  ],
};
const ember: Build = {
  ...{ type: 'subclass', cls: 'own:Runenwart' },
  features: [{ ...blankFeature(3), name: 'Glutrune', uses: 'prof', refresh: 'long' }],
};
const ash: BuildOf<'species'> = {
  ...(blankBuild('species') as BuildOf<'species'>),
  ...{ speed: 10.5, darkvision: 18, resist: 'fire', hpPerLevel: 1, freeSkills: 1 },
  bonus: { str: 0, dex: 0, con: 2, int: 1, wis: 0, cha: 0 },
  features: [{ ...blankFeature(1), name: 'Aschehaut', text: 'Riecht nach Rauch.' }],
};
const smith: BuildOf<'background'> = {
  ...(blankBuild('background') as BuildOf<'background'>),
  ...{ skills: ['history', 'persuasion'], freeSkills: 0, tool: 'Schmiedewerkzeug', gold: 7 },
  items: [
    { name: 'Dolch', qty: 1 },
    { name: 'Rußiger Hammer', qty: 2 },
  ],
  ...{ abilities: ['str', 'con', 'int'], feat: 'alert' },
};
const custom = [
  entry('c1', 'Runenwart', warden),
  entry('s1', 'Glut', ember),
  entry('v1', 'Aschling', ash),
  entry('b1', 'Schmiedin', smith),
];
const book = rulebook(custom);
const scores = { str: 15, dex: 13, con: 14, int: 12, wis: 10, cha: 8 };

const choice: ChargenChoice = {
  ...{ species: ownRef('v1'), speciesBonus: [], cls: ownRef('c1'), background: ownRef('b1') },
  ...{ method: 'standard', scores, speciesSkills: ['stealth'], backgroundSkills: [] },
  ...{ skills: ['arcana', 'athletics'], expertise: [], pack: 0 },
  cantrips: classSpellOptions('2014', ownRef('c1'), 0, book)
    .slice(0, 3)
    .map((e) => e.id.replace(/^srd-s-/, '')),
  spells: classSpellOptions('2014', ownRef('c1'), 1, book)
    .slice(0, 6)
    .map((e) => e.id.replace(/^srd-s-/, '')),
};

const sheet = (values: Character['values'], items: Character['items']) =>
  ({ templateId: 'dnd5e', values, items }) as Character;

describe('Schema', () => {
  test('leere Einträge aller Arten sind gültig', () => {
    for (const kind of BUILD_KINDS)
      expect(buildSchema.safeParse(blankBuild(kind)).error).toBeUndefined();
  });

  test('Klassenname ohne Trennzeichen und ohne Zahl am Ende', () => {
    expect(classNameOk('Runenwart')).toBe(true);
    for (const bad of ['Runen/Wart', 'Runenwart (Glut)', 'Runenwart 2', ''])
      expect(classNameOk(bad)).toBe(false);
  });

  test('Kompendium-Eintrag trägt den Bau mit', () => {
    const parsed = compendiumDataSchema.parse(entry('c1', 'Runenwart', warden));
    expect(parsed.build).toEqual(warden);
  });
});

describe('Namen', () => {
  const named = (name: string, build: Build, nameEn = '') => ({
    ...entry('x', name, build),
    nameEn,
  });

  test('nichts darf wie etwas aus dem SRD heißen', () => {
    for (const [name, build] of [
      ['Zwerg', ash],
      ['Dwarf', ash],
      ['Soldat', smith],
      ['Champion', { ...ember, cls: 'fighter' }],
      ['Druidenwache', warden],
    ] as const)
      expect(buildNamesOk(named(name, build)), name).toBe(false);
    expect(buildNamesOk(named('Aschling', ash, 'Dwarf'))).toBe(false);
    // Anderer Klasse, darum eindeutig.
    expect(buildNamesOk(named('Champion', { ...ember, cls: 'wizard' }))).toBe(true);
    expect(buildNamesOk(named('Aschling (Küste)', ash))).toBe(true);
  });

  test('je Art nur einmal, Unterklassen je Klasse', () => {
    expect(buildNameTaken(named('runenwart ', warden), custom)).toBe(true);
    expect(buildNameTaken(named('Wächter', warden, 'Runenwart'), custom)).toBe(true);
    expect(buildNameTaken(named('Runenwart', ash), custom)).toBe(false);
    expect(buildNameTaken(named('Glut', { ...ember, cls: 'wizard' }), custom)).toBe(false);
  });

  test('„beide behalten“ gibt einen Namen, den der Bogen wieder liest', () => {
    const e = named('Runenwart', warden);
    const name = freeName(e, new Set([materialKey(e), materialKey({ ...e, name: 'Runenwart B' })]));
    expect(name).toBe('Runenwart C');
    expect(classNameOk(name)).toBe(true);
  });

  test('ein Klassenname in der Unterklasse ändert die Klasse nicht', () => {
    expect(parseClasses('Kämpfer (Druidenwache) 3')[0]!.key).toBe('fighter');
  });
});

describe('Kopie eines SRD-Eintrags', () => {
  test('jede Vorlage beider Regelstände und Sprachen ist gültig', () => {
    for (const edition of EDITIONS)
      for (const kind of BUILD_KINDS)
        for (const lang of ['de', 'en'] as const)
          for (const { key } of buildSources(kind, edition, lang)) {
            const copy = buildCopy(kind, key, edition, lang);
            expect(buildSchema.safeParse(copy).error, `${edition} ${kind} ${key}`).toBeUndefined();
          }
  });

  test('Kampfrausch bringt Nutzungen je Stufe mit', () => {
    const copy = buildCopy('class', 'barbarian', '2014', 'de') as BuildOf<'class'>;
    const rage = copy.features.filter((f) => f.name.startsWith('Kampfrausch') && f.uses);
    expect(rage.map((f) => [f.level, f.uses])).toEqual([
      [1, 2],
      [3, 3],
      [6, 4],
      [9, 4],
      [12, 5],
      [16, 5],
      [17, 6],
    ]);
    expect(copy).toMatchObject({ die: 12, cast: null, asi: [4, 8, 12, 16, 19] });
  });

  test('Unterklasse bringt Domänenzauber, Abstammung ihre Zauber', () => {
    const life = buildCopy('subclass', 'cleric', '2014', 'de') as BuildOf<'subclass'>;
    expect(life.features.find((f) => f.level === 1 && f.spells.length)?.spells).toContain('Segnen');
    const key = buildSources('species', '2024', 'de').find((s) => s.key.startsWith('elf/'))!.key;
    const any = buildCopy('species', key, '2024', 'de') as BuildOf<'species'>;
    expect(any.features.some((f) => f.uses === 1 && f.spells.length === 1)).toBe(true);
  });

  test('unbekannter Schlüssel ergibt nichts', () => {
    expect(buildCopy('class', 'constructor', '2014', 'de')).toBeNull();
  });
});

describe('Erstellung mit eigenem Material', () => {
  test('2014: Werte, Merkmale, Zauber und Ausrüstung stehen auf dem Bogen', () => {
    const { values, items } = buildCharacter(choice, 'de', '2014', book);
    expect(values).toMatchObject({
      ...{ class: 'Runenwart 1', species: 'Aschling', background: 'Schmiedin' },
      ...{ con: 16, int: 13, speed: 10.5 },
    });
    // W10 + KO 3 + 1 je Stufe (Volk)
    expect(values['hpMax'] ?? values['hp']).toBe(14);
    expect(items.find((i) => i.name === 'Runen')).toMatchObject({
      ...{ roll: '1d6', uses: 1, usesMax: 1, refresh: 'shortOne' },
    });
    expect(items.find((i) => i.name === 'Schild' && i.level)).toMatchObject({
      alwaysPrepared: true,
    });
    expect(items.find((i) => i.name === 'Aschehaut')).toMatchObject({ usesMax: null });
    expect(items.find((i) => i.name === 'Rußiger Hammer')).toMatchObject({ qty: 2 });
    expect(items.find((i) => i.name === 'Dolch')?.roll).toMatch(/d4/);
  });

  test('gelöschter Eintrag wird mit eigenem Fehler abgelehnt', () => {
    expect(() => buildCharacter(choice, 'de', '2014')).toThrow('buildGone');
    expect(() => buildCharacter({ ...choice, cls: 'toString' }, 'de', '2014', book)).toThrow(
      'buildGone',
    );
  });

  test('2024: Attributspunkte und Talent kommen vom eigenen Hintergrund', () => {
    const pick = (level: 0 | 1, n: number) =>
      classSpellOptions('2024', ownRef('c1'), level, book)
        .slice(0, n)
        .map((e) => e.id.replace(/^srd(24)?-s-/, ''));
    const c: Chargen2024Choice = {
      ...{ species: ownRef('v1'), cls: ownRef('c1'), background: ownRef('b1') },
      ...{ method: 'standard', scores, boost: ['int', 'int', 'con'], speciesSkill: 'stealth' },
      ...{ skills: ['arcana', 'athletics'], languages: ['dwarvish', 'elvish'], masteries: [] },
      ...{ backgroundFeat: { pick: 'alert' }, backgroundPack: 0, pack: 0 },
      ...{ cantrips: pick(0, 3), spells: pick(1, 6) },
    };
    const { values, items } = buildCharacter2024(c, 'de', book);
    expect(values).toMatchObject({ class: 'Runenwart 1', int: 14, con: 15, species: 'Aschling' });
    expect(items.find((i) => i.name === 'Runen')?.usesMax).toBe(2);
  });
});

describe('Aufstieg mit eigenem Material', () => {
  const values = { class: 'Runenwart 2', species: 'Aschling', int: 16, con: 14, prof: 2 };
  const c = sheet({ ...values, hp: 20, hpMax: 20 }, []);

  test('Stufe 3 bietet eigene Unterklassen und rechnet Trefferwürfel und Volk mit', () => {
    const plan = planLevelUp(c, { cls: ownRef('c1') }, 'de', '2014', book);
    expect(plan.cls?.ref).toBe(ownRef('c1'));
    expect(plan).toMatchObject({ classLevel: 3, die: 10, hpBonus: 1, subPick: true });
  });

  test('Merkmale wachsen, von Hand Geändertes bleibt', () => {
    const before = { ...values };
    const after = { ...values, class: 'Runenwart (Glut) 3' };
    const start = gainFeatures([], book, '2014', null, before, 'de');
    const grown = gainFeatures(start, book, '2014', before, after, 'de');
    expect(grown.find((i) => i.name === 'Runen')).toMatchObject({ roll: '2d6', usesMax: 3 });
    expect(grown.find((i) => i.name === 'Glutrune')).toMatchObject({ uses: 2, usesMax: 2 });
    const own = start.map((i) => (i.name === 'Runen' ? { ...i, roll: '1d12' } : i));
    expect(
      gainFeatures(own, book, '2014', before, after, 'de').find((i) => i.name === 'Runen')?.roll,
    ).toBe('1d12');
  });

  test('eigene Klasse zählt neben einer SRD-Klasse', () => {
    const parts = parseClasses('Runenwart (Glut) 3 / Magier 2', book);
    expect(parts.map((p) => [p.key, p.own?.ref ?? null, p.level])).toEqual([
      [null, ownRef('c1'), 3],
      ['wizard', null, 2],
    ]);
  });

  test('Vorbereitung und Rast folgen dem Vorbild', () => {
    expect(preparedLimit('2014', sheet(values, []), book)).toBe(5);
    const spent = gainFeatures([], book, '2014', null, values, 'de').map((i) =>
      i.usesMax === null ? i : { ...i, uses: 0 },
    );
    const rested = restSheet('2014', sheet(values, spent), 'short', book);
    expect(JSON.stringify(rested)).toContain('"uses":1');
  });
});

test('SRD-Klassen stehen unverändert im Regelbuch', () => {
  expect(DND_CLASS_KEYS.every((k) => book.classes[k]?.srd === k)).toBe(true);
});
