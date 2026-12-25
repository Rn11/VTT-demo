import { describe, expect, test } from 'vitest';
import {
  EDITIONS,
  RULE_INFO,
  applyOwnRules,
  blankBuild,
  blankFeature,
  buildCopy,
  computeAc,
  featureUses,
  levelUpSpellOptions,
  listedSpells,
  masteryCount,
  masteryOptions,
  masterySlots,
  monkLevel,
  ownRef,
  ownRuleLevel,
  parseSpellText,
  planLevelUp,
  poolLeft,
  renamedEntry,
  renamedValues,
  ruleByName,
  ruleLevel,
  rulebook,
  spellLists,
  srdClassesOf,
  styleSlots,
  tomeOptions,
  withNamesakes,
  withOwnRules,
  type Build,
  type BuildFeature,
  type BuildOf,
  type Character,
  type CompendiumEntry,
  type DndClassKey,
} from '../src';

const entry = (id: string, name: string, build: Build, nameEn = ''): CompendiumEntry => ({
  ...{ id, kind: build.type, name, nameEn, system: 'dnd5e', text: '', source: 'custom', meta: '' },
  ...{ roll: '', level: null, uses: null, build, monster: null, creature: null, assetId: null },
});
const spell = (id: string, name: string, level: number, classes: string[]): CompendiumEntry => ({
  ...{ id, kind: 'spell', name, nameEn: '', system: 'dnd5e', text: '', source: 'custom', meta: '' },
  ...{ roll: '', level, uses: null, monster: null, creature: null, assetId: null, classes },
});
const own = (features: BuildFeature[], gear: DndClassKey = 'fighter'): BuildOf<'class'> => ({
  ...(blankBuild('class') as BuildOf<'class'>),
  ...{ gear, features },
});
const feature = (level: number, name: string, rest: Partial<BuildFeature> = {}): BuildFeature => ({
  ...blankFeature(level),
  ...{ name, ...rest },
});
const sheet = (values: Character['values'], items: Character['items'] = []) =>
  ({ templateId: 'dnd5e', values, items, conditions: [] }) as unknown as Character;

describe('Regeln an eigenen Merkmalen', () => {
  test('Kopien der SRD-Klassen tragen ihre Regeln und überleben ein Umbenennen', () => {
    for (const edition of EDITIONS) {
      const copy = buildCopy('class', 'barbarian', edition, 'de') as BuildOf<'class'>;
      expect(copy.features.find((f) => f.name.startsWith('Kampfrausch'))?.rule).toBe('rage');
      const renamed = {
        ...copy,
        features: copy.features.map((f) => (f.rule === 'rage' ? { ...f, name: 'Blutwut' } : f)),
      };
      const book = rulebook([entry('c', 'Berserkerin', renamed)]);
      const values = withOwnRules({ class: 'Berserkerin 5' }, book);
      expect(ruleLevel(sheet(values), 'rage')).toBe(5);
      expect(ruleLevel(sheet(values), 'reckless')).toBe(5);
      expect(ruleLevel(sheet(values), 'sneak')).toBe(0);
    }
  });

  test('gleichnamige Merkmale entscheidet das Vorbild', () => {
    expect(ruleByName('Ungerüstete Verteidigung', 'barbarian')).toBe('unarmoredCon');
    expect(ruleByName('Unarmored Defense', 'monk')).toBe('unarmoredWis');
    expect(ruleByName('Ungerüstete Verteidigung', 'wizard')).toBeNull();
    expect(ruleByName('Waffenbeherrschung', 'wizard')).toBe('masteryTwo');
    expect(ruleByName('Runen', 'fighter')).toBeNull();
  });

  test('„nur Text“ schaltet ab, Völker brauchen die ausdrückliche Wahl', () => {
    const off = rulebook([
      entry('c', 'Runenwart', own([feature(1, 'Kampfrausch', { rule: null })])),
    ]);
    expect(withOwnRules({ class: 'Runenwart 3' }, off)['ownRules']).toBeUndefined();
    const folk = (rule?: 'rage') =>
      rulebook([
        entry('v', 'Aschling', {
          ...(blankBuild('species') as BuildOf<'species'>),
          features: [feature(1, 'Kampfrausch', rule ? { rule } : {})],
        }),
      ]);
    const values = { class: 'Magier 4', species: 'Aschling' };
    expect(withOwnRules(values, folk())).toBe(values);
    expect(ownRuleLevel(withOwnRules(values, folk('rage')), 'rage')).toBe(4);
  });

  test('früher erreicht zählt wie die Stufe des Vorbilds, SRD-Klasse und eigenes stapeln nicht', () => {
    const book = rulebook([
      entry(
        'c',
        'Schattenklinge',
        own([
          feature(1, 'Verbessertes Göttliches Niederstrecken', { rule: 'improvedSmite' }),
          feature(1, 'Hinterhältiger Angriff'),
        ]),
      ),
    ]);
    const one = withOwnRules({ class: 'Schattenklinge 1' }, book);
    expect(ruleLevel(sheet(one), 'improvedSmite')).toBe(RULE_INFO.improvedSmite.level);
    const mixed = withOwnRules({ class: 'Schattenklinge 3 / Schurke 5' }, book);
    expect(ruleLevel(sheet(mixed), 'sneak')).toBe(5);
  });

  test('ohne Merkmal der Stufe keine Regel, gelöschtes Material nimmt sie zurück', () => {
    const book = rulebook([entry('c', 'Runenwart', own([feature(3, 'Kampfrausch')]))]);
    expect(withOwnRules({ class: 'Runenwart 2' }, book)['ownRules']).toBeUndefined();
    const on = withOwnRules({ class: 'Runenwart 3' }, book);
    expect(on['ownRules']).toBe('rage:3');
    expect(withOwnRules(on, rulebook([]))).toEqual({ class: 'Runenwart 3' });
  });

  test('umbenannte Zähler zählen weiter', () => {
    const f = feature(1, 'Blutwut', { rule: 'rage', uses: 2 });
    const book = rulebook([entry('c', 'Runenwart', own([f]))]);
    const items: Character['items'] = [
      { kind: 'ability', name: 'Blutwut', qty: 1, note: '', roll: '', uses: 2, usesMax: 2 },
    ];
    const done = applyOwnRules({ values: { class: 'Runenwart 1' }, items }, book);
    expect(done.items[0]!.rule).toBe('rage');
    expect(featureUses(done, 'rage')).toBe(2);
    // Zweites Mal: nichts zu tun, dieselben Objekte.
    const again = applyOwnRules(done, book);
    expect(again.values).toBe(done.values);
    expect(again.items).toBe(done.items);
  });

  test('Marke am Zähler geht mit der Regel, Name im SRD-Wortlaut bekommt sie auch', () => {
    const uses = { kind: 'ability', qty: 1, note: '', roll: '', uses: 2, usesMax: 2 } as const;
    const at = (f: BuildFeature, items: Character['items']) =>
      applyOwnRules(
        { values: { class: 'Runenwart 2' }, items },
        rulebook([entry('c', 'Runenwart', own([f], 'monk'))]),
      ).items[0]!;
    const focus = at(feature(2, 'Mönchsfokus', { uses: 2 }), [{ ...uses, name: 'Mönchsfokus' }]);
    expect(focus.rule).toBe('ki');
    expect(
      poolLeft(sheet({ class: 'Runenwart 2', ownRules: 'ki:2' }, [{ ...focus, uses: 1 }]), 'ki'),
    ).toBe(1);
    const wrong = { ...uses, name: 'Blutwut', rule: 'secondWind' as const };
    expect(at(feature(1, 'Blutwut', { rule: null }), [wrong]).rule).toBeUndefined();
  });

  test('Waffenbeherrschung einer eigenen Unterklasse stapelt nicht auf den Kämpfer', () => {
    const sub: Build = {
      ...{ type: 'subclass', cls: 'fighter' },
      features: [feature(3, 'Waffenbeherrschung')],
    };
    const values = withOwnRules(
      { class: 'Kämpfer (Klingenbund) 3', rulesEdition: '2024' },
      rulebook([entry('s', 'Klingenbund', sub)]),
    );
    expect(values['ownRules']).toBe('masteryFighter:3');
    expect(masterySlots('2024', sheet(values))).toBe(3);
  });

  test('Rüstungsklasse, Kampfkunst, Kampfstil und Waffenbeherrschung folgen', () => {
    const monk = rulebook([entry('c', 'Faustwart', buildCopy('class', 'monk', '2014', 'de')!)]);
    const m = sheet(withOwnRules({ class: 'Faustwart 5', dex: 16, wis: 16, con: 10 }, monk));
    expect(monkLevel(m)).toBe(5);
    expect(computeAc(m).ac).toBe(16);
    const fighter = buildCopy('class', 'fighter', '2024', 'de')!;
    const book = rulebook([entry('c', 'Klingenwart', fighter)]);
    const v = withOwnRules({ class: 'Klingenwart 1', rulesEdition: '2024' }, book);
    expect(styleSlots(sheet(v)).length).toBe(1);
    expect(masterySlots('2024', sheet(v))).toBe(masteryCount('fighter'));
    expect(masteryCount(ownRef('c'), book)).toBe(3);
    expect(masteryOptions(ownRef('c'), book)).toEqual(masteryOptions('fighter'));
    expect(masteryCount('wizard')).toBe(0);
  });

  test('Aufstieg bietet den Kampfstil der eigenen Klasse an', () => {
    const book = rulebook([entry('c', 'Klingenwart', buildCopy('class', 'ranger', '2024', 'de')!)]);
    const c = sheet(
      withOwnRules({ class: 'Klingenwart 1', rulesEdition: '2024', hp: 10, hpMax: 10 }, book),
    );
    const plan = planLevelUp(c, { cls: ownRef('c') }, 'de', '2024', book);
    expect(plan.offer.style).toBeTruthy();
  });
});

describe('Eigene Zauber auf Klassenlisten', () => {
  const caster = { ...own([]), cast: { like: 'wizard', list: 'wizard', ability: 'int' } as const };
  const custom = [
    entry('c', 'Runenwart', caster, 'Rune Warden'),
    spell('z1', 'Glutpfeil', 1, ['wizard']),
    spell('z2', 'Runenlicht', 0, ['own:rune warden']),
    spell('z3', 'Feuerball', 3, ['wizard']),
    spell('z4', 'Ohne Liste', 1, []),
  ];
  const book = rulebook(custom);
  const names = (list: readonly CompendiumEntry[]) => list.map((e) => e.name);

  test('SRD-Klasse sieht ihre, eigene Klasse zusätzlich die eigenen', () => {
    const wizard = names(listedSpells('2014', spellLists(book.classes['wizard']!), custom));
    expect(wizard).toContain('Glutpfeil');
    expect(wizard).not.toContain('Runenlicht');
    expect(wizard).not.toContain('Ohne Liste');
    const mine = names(listedSpells('2014', spellLists(book.classes[ownRef('c')]!), custom));
    expect(mine).toEqual(expect.arrayContaining(['Glutpfeil', 'Runenlicht', 'Magisches Geschoss']));
  });

  test('geschenkter Zauber steht auch als eigene Kopie nicht mehr zur Wahl', () => {
    const copy = [spell('k', 'Segnen', 1, ['cleric'])];
    expect(withNamesakes('2024', ['bless'], copy)).toEqual(['bless', 'k']);
  });

  test('gleicher Name ersetzt den SRD-Zauber', () => {
    const fireballs = listedSpells('2014', ['wizard'], custom).filter(
      (e) => e.name === 'Feuerball',
    );
    expect(fireballs.map((e) => e.id)).toEqual(['z3']);
  });

  test('Aufstieg und Buch der Schatten kennen sie', () => {
    const lists = spellLists(book.classes[ownRef('c')]!);
    expect(names(levelUpSpellOptions('2024', lists, 1, [], 2, custom))).toEqual(
      expect.arrayContaining(['Glutpfeil', 'Runenlicht']),
    );
    const c = sheet({ class: 'Runenwart 2', int: 16, hp: 9, hpMax: 9 });
    const plan = planLevelUp(c, { cls: ownRef('c'), spells: ['z1'] }, 'de', '2014', book);
    expect(plan.items.map((it) => it.name)).toEqual(['Glutpfeil']);
    expect(names(tomeOptions('2024', { items: [] }, custom).cantrips)).toContain('Runenlicht');
  });

  test('Kopie und eingefügter Text nennen die Klassen', () => {
    const fireball = listedSpells('2014', ['wizard']).find((e) => e.name === 'Feuerball')!;
    expect(srdClassesOf('2014', fireball)).toEqual(['sorcerer', 'wizard']);
    const text = `Ember Dart\nLevel 1 Evocation (Sorcerer, Wizard)\nCasting Time: Action\nRange: 60 feet\nComponents: V, S\nDuration: Instantaneous\nA dart of embers deals 2d6 fire damage.`;
    expect(parseSpellText(text)?.entry.classes).toEqual(['sorcerer', 'wizard']);
  });
});

describe('Umbenennen', () => {
  const cls = entry('c', 'Runenwart', own([]), 'Rune Warden');
  const sub = entry('s', 'Glut', { type: 'subclass', cls: 'own:runenwart', features: [] });
  const folk = entry('v', 'Aschling', blankBuild('species'));
  const book = rulebook([cls, sub, folk]);
  const now = (kind: CompendiumEntry['kind'], name: string, nameEn = '') => ({
    kind,
    name,
    nameEn,
  });

  test('Klasse: je Sprache, Unterklasse, Stufe und andere Klassen bleiben', () => {
    const next = now('class', 'Glyphenwart', 'Glyph Warden');
    const text = (s: string) => renamedValues({ class: s, str: 10 }, book, cls, next);
    expect(text('Runenwart (Glut) 5 / Magier 2')).toEqual({
      ...{ class: 'Glyphenwart (Glut) 5 / Magier 2', str: 10 },
    });
    expect(text('rune warden 3')?.['class']).toBe('Glyph Warden 3');
    expect(text('Magier 3')).toBeNull();
    // Nur der englische Name ist neu: Der deutsche Bogen bleibt.
    expect(
      renamedValues({ class: 'Runenwart 1' }, book, cls, now('class', 'Runenwart')),
    ).toBeNull();
  });

  test('Unterklasse nur bei ihrer Klasse, Volk im ganzen Feld', () => {
    const next = now('subclass', 'Asche');
    expect(renamedValues({ class: 'Runenwart (Glut) 5' }, book, sub, next)?.['class']).toBe(
      'Runenwart (Asche) 5',
    );
    expect(renamedValues({ class: 'Magier (Glut) 5' }, book, sub, next)).toBeNull();
    const ash = now('species', 'Rußling');
    expect(renamedValues({ species: 'aschling' }, book, folk, ash)?.['species']).toBe('Rußling');
    expect(renamedValues({ species: 'Zwerg' }, book, folk, ash)).toBeNull();
  });

  test('Unterklassen und Zauber nennen die Klasse beim neuen Namen', () => {
    const next = now('class', 'Glyphenwart');
    expect(renamedEntry(sub, cls, next)?.build).toMatchObject({ cls: 'own:Glyphenwart' });
    const z = spell('z', 'Runenlicht', 0, ['wizard', 'own:Rune Warden']);
    expect(renamedEntry(z, cls, next)).toEqual({ classes: ['wizard', 'own:Glyphenwart'] });
    expect(renamedEntry(spell('y', 'X', 0, ['wizard']), cls, next)).toBeNull();
    expect(renamedEntry(sub, folk, now('species', 'Rußling'))).toBeNull();
  });
});
