import { describe, expect, it } from 'vitest';
import {
  COUNTED_MORE,
  DND_CLASS_KEYS,
  LevelUpError,
  SPECIES_LEVELS,
  alwaysPreparedKeys,
  classFeatures,
  classRows,
  computeAc,
  expectedSlots,
  inRules,
  isSrdSubclass,
  levelCasterItems,
  levelFeatureItems,
  levelUpSpellOptions,
  parseClasses,
  planLevelUp,
  preparedLimit,
  prepareSpells,
  spellKeyOf,
  spellPicks,
  srdEntry,
  refreshesOnShortRest,
  speciesItems,
  spendUse,
  styleSlots,
  subclassData,
  useCost,
  type AsiChoice,
  type Character,
  type LevelUpChoice,
  type SheetItem,
} from '../src';
import { CLASS_SPELLS_2024 } from '../src/spell-classes-2024';

type Values = Character['values'];
const sheet = (values: Values, items: SheetItem[] = []) => ({
  templateId: 'dnd5e',
  values: { rulesEdition: '2024', ...values },
  items,
});
const plan = (values: Values, choice: LevelUpChoice = {}, items: SheetItem[] = []) =>
  planLevelUp(sheet(values, items), choice, 'de', '2024');
const fail = (values: Values, asi: AsiChoice) => {
  try {
    plan(values, { asi });
    return 'ok';
  } catch (err) {
    return err instanceof LevelUpError ? err.code : String(err);
  }
};
const slots = (text: string) => expectedSlots('2024', parseClasses(text));

describe('Aufstieg 2024: Tabellen', () => {
  it.each(DND_CLASS_KEYS)('%s: Unterklasse ab 3, Gabe auf 19, Namen erkannt', (key) => {
    const { features } = classRows('2024', key);
    const at = (kind: string) => features.filter(([, f]) => f === kind).map(([l]) => l);
    const sub = subclassData('2024', key);
    expect(at('sub')[0]).toBe(3);
    expect(at('boon')).toEqual([19]);
    expect(at('asi')).toEqual(expect.arrayContaining([4, 8, 12, 16]));
    // Jede Merkmalsstufe der Unterklasse hat eine Zeile in der Klassentabelle und umgekehrt.
    expect([...new Set(sub.features.map(([l]) => l))]).toEqual(at('sub'));
    for (const n of [...sub.name, ...subclassData('2014', key).name])
      expect(isSrdSubclass(key, n)).toBe(true);
  });

  it('immer vorbereitete Zauber gibt es im Kompendium 2024', () => {
    for (const key of DND_CLASS_KEYS)
      for (const k of alwaysPreparedKeys('2024', key, 20))
        expect(srdEntry('s', k, '2024'), k).toBeDefined();
  });

  it('Halbzauberer: Plätze ab 1, Mehrfachklasse aufgerundet; 2014 bleibt', () => {
    expect(slots('Paladin 1')[0]).toBe(2);
    expect(slots('Paladin 5').slice(0, 2)).toEqual([4, 2]);
    expect(slots('Magier 1 / Waldläufer 1')[0]).toBe(3);
    expect(expectedSlots('2014', parseClasses('Paladin 1'))[0]).toBe(0);
    expect(expectedSlots('2014', parseClasses('Magier 1 / Waldläufer 1'))[0]).toBe(2);
  });

  it('Zauberzahlen aus der Klassentabelle', () => {
    const zero = () => 0;
    expect(spellPicks('2024', 'cleric', 5, 3, zero)).toMatchObject({ spells: 2, prepared: 9 });
    expect(spellPicks('2024', 'bard', 5, 3, zero)).toMatchObject({ spells: 2, prepared: null });
    expect(spellPicks('2024', 'wizard', 5, 3, zero)).toMatchObject({ spells: 2, prepared: 9 });
    expect(preparedLimit('2024', sheet({ class: 'Waldläufer 1' }))).toBe(2);
    expect(preparedLimit('2024', sheet({ class: 'Barde 5' }))).toBeNull();
    expect(preparedLimit('2024', sheet({ class: 'Barde 1 / Kleriker 1' }))).toBe(8);
    const spell = { kind: 'ability', name: 'A', qty: 1, note: '', roll: '', level: 1 } as const;
    const c = sheet({ class: 'Waldläufer 1' }, [{ ...spell, uses: null, usesMax: null }]);
    expect(prepareSpells('2024', c, ['A']).items[0]!.prepared).toBe(true);
  });

  it('Magische Geheimnisse öffnen dem Barden ab 10 weitere Listen, aber keine Tricks', () => {
    const keys = (level: number) =>
      levelUpSpellOptions('2024', 'bard', 5, [], level).map(spellKeyOf);
    expect(keys(9)).not.toContain('fireball');
    expect(keys(10)).toContain('fireball');
    expect(keys(10)).not.toContain('fire-bolt');
    expect(keys(9).every((k) => CLASS_SPELLS_2024.bard!.includes(k))).toBe(true);
  });
});

describe('Aufstieg 2024: Plan', () => {
  it('Kleriker 3: Domäne, immer vorbereitete Zauber stehen nicht zur Wahl', () => {
    const p = plan({ class: 'Kleriker 2', wis: 16 }, { sub: 'Domäne des Lebens' });
    expect(p.subPick).toBe(true);
    expect(p.features).toContain('Jünger des Lebens');
    const names = ['aid', 'bless', 'cure-wounds', 'lesser-restoration'];
    expect(p.items.map((it) => it.name)).toEqual(names.map((k) => srdEntry('s', k, '2024')!.name));
    expect(p.items.every((it) => it.alwaysPrepared)).toBe(true);
    expect(p.spellOptions.map(spellKeyOf)).not.toContain('bless');
  });

  it('Kleriker 1→2 fragt noch nicht nach der Domäne', () => {
    expect(plan({ class: 'Kleriker 1' }).subPick).toBe(false);
    expect(classFeatures('2024', 'cleric', 2, 'de')).toEqual(['Göttliche Macht fokussieren']);
  });

  it('Bogen von 2014 steigt nach der neuen Tabelle auf, Altes bleibt', () => {
    const c = {
      templateId: 'dnd5e',
      items: [],
      values: { class: 'Barde (Kolleg des Wissens) 5', slotMax1: 4, slotMax2: 3, slotMax3: 2 },
    };
    const p = planLevelUp(c, {}, 'de', '2024');
    expect(p.features).toEqual(['Magische Entdeckungen (zwei Zauber)']);
    expect(p.values['class']).toBe('Barde (Kolleg des Wissens) 6');
    expect(p.slots).toEqual([{ level: 3, from: 2, to: 3 }]);
    expect(p.hpBonus).toBe(0);
  });

  it('Zwerg bekommt je Stufe einen TP mehr, nur mit Merker', () => {
    expect(plan({ class: 'Kämpfer 1', species: 'Zwerg' }).hpBonus).toBe(1);
    expect(plan({ class: 'Kämpfer 1', species: 'Zwerg', rulesEdition: '2014' }).hpBonus).toBe(0);
  });

  it('Wachsam wächst mit dem Übungsbonus', () => {
    const v = { class: 'Schurke 4', dex: 16, prof: 2, init: 5 };
    expect(plan({ ...v, initProf: true }).values['init']).toBe(6);
    expect(plan(v).values['init']).toBeUndefined();
  });
});

describe('Talente 2024', () => {
  const f3 = { class: 'Kämpfer 3', str: 15, dex: 12, con: 14, prof: 2 };

  it('Ringer erhöht das Attribut und braucht 13', () => {
    const p = plan(f3, { asi: { pick: 'grappler', ability: 'str' } });
    expect(p.values['str']).toBe(16);
    expect(p.features).toContain('Ringer (ST +1)');
    expect(fail(f3, { pick: 'grappler' })).toBe('levelUpFeat');
    expect(fail(f3, { pick: 'grappler', ability: 'con' })).toBe('levelUpFeat');
    expect(fail({ ...f3, str: 12 }, { pick: 'grappler', ability: 'str' })).toBe('levelUpFeat');
    expect(fail({ ...f3, str: 20 }, { pick: 'grappler', ability: 'str' })).toBe('levelUpAsiCap');
  });

  it('Epische Gabe erst auf 19, dann bis 30', () => {
    const boon = { pick: 'fate', ability: 'str' } as const;
    expect(fail(f3, boon)).toBe('levelUpFeat');
    const p = plan({ class: 'Kämpfer 18', str: 20, prof: 6 }, { asi: boon });
    expect(p).toMatchObject({ boonPick: true, asiPick: true });
    expect(p.values['str']).toBe(21);
    expect(p.features).toEqual(['Gabe des Schicksals (ST +1)']);
    expect(fail({ class: 'Kämpfer 18', str: 30 }, boon)).toBe('levelUpAsiCap');
    expect(fail({ class: 'Kämpfer 18' }, { pick: 'spellRecall', ability: 'int' })).toBe(
      'levelUpFeat',
    );
    expect(fail({ class: 'Kämpfer 18', str: 14 }, { plus: ['str', 'str'] })).toBe('ok');
  });

  it('Eingeweihter der Magie bringt Einträge; 2014 kennt die Liste nicht', () => {
    const asi: AsiChoice = {
      pick: 'magicInitiate',
      list: 'wizard',
      cantrips: ['light', 'mage-hand'],
      spell: 'shield',
    };
    const p = plan(f3, { asi });
    expect(p.items).toHaveLength(3);
    expect(p.items[2]).toMatchObject({ alwaysPrepared: true, prepared: true, uses: 1 });
    expect(() => planLevelUp(sheet(f3), { asi }, 'de', '2014')).toThrow(LevelUpError);
    // Jedes Mal eine andere Liste.
    expect(fail({ ...f3, features: String(p.values['features']) }, asi)).toBe('levelUpFeat');
    // Ohne Zauberplätze ist nach dem freien Einsatz Schluss.
    const spent = { ...p.items[2]!, uses: 0 };
    expect(useCost(sheet(f3, [spent]), spent)).toMatchObject({ kind: 'uses' });
    const wizard = sheet({ class: 'Magier 3', slot1: 4, slotMax1: 4 }, [spent]);
    expect(useCost(wizard, spent)).toEqual({ kind: 'slot', min: 1 });
  });

  it('Zauber der Spezies, der schon im Bogen steht, bekommt den freien Einsatz', () => {
    const values = {
      class: 'Zauberer 3',
      species: 'Tiefling (Infernalisch)',
      rulesEdition: '2024',
    };
    const level = (items: SheetItem[], from: number) =>
      SPECIES_LEVELS['2024'].items(
        items,
        { values, level: from, prof: 2 },
        { values, level: from + 1, prof: 2 },
        'de',
      );
    const free = level([], 2).find((it) => it.alwaysPrepared)!;
    const own = { ...free, alwaysPrepared: false, prepared: false, uses: null, usesMax: null };
    const after = level([own], 2).filter((it) => it.name === free.name);
    expect(after).toEqual([free]);
  });

  it('Adrenalinrausch kommt schon nach kurzer Rast zurück', () => {
    const values = { species: 'Ork', rulesEdition: '2024' };
    const rush = speciesItems(values, 0, 1, 2, 'de').find((it) => it.name === 'Adrenalinrausch')!;
    expect(refreshesOnShortRest(rush)).toBe(true);
  });
});

describe('Zähler 2024', () => {
  const at = (text: string, edition: '2014' | '2024' = '2024') =>
    inRules({ templateId: 'dnd5e', values: { class: text } }, edition);
  const level = (from: string, to: string, items: SheetItem[] = []) =>
    levelCasterItems(levelFeatureItems(items, at(from), at(to), 'de'), at(from), at(to), 'de').map(
      (it) => [it.name.split(' (')[0], it.usesMax],
    );

  it('neue Merkmale und höhere Nutzungen', () => {
    expect(level('', 'Kämpfer 1')).toEqual([['Durchatmen', 2]]);
    expect(level('Druide 1', 'Druide 2')).toEqual([['Tiergestalt', 2]]);
    expect(level('Kleriker 1', 'Kleriker 2')).toEqual([['Göttliche Macht fokussieren', 2]]);
    expect(level('Kämpfer 8', 'Kämpfer 9')).toEqual([['Unbeugsamkeit', 1]]);
    const row = COUNTED_MORE['2024'][0]!;
    const shape: SheetItem = {
      ...{ kind: 'ability', name: row.name[0], qty: 1, note: '', roll: '' },
      ...{ uses: 1, usesMax: 2 },
    };
    expect(levelFeatureItems([shape], at('Druide 5'), at('Druide 6'), 'de')).toMatchObject([
      { uses: 2, usesMax: 3 },
    ]);
    expect(levelFeatureItems([], at('Druide 1', '2014'), at('Druide 2', '2014'), 'de')).toEqual([]);
  });

  it('Zeichen des Jägers: freie Einsätze wachsen, danach zahlt der Platz', () => {
    const name = srdEntry('s', 'hunters-mark', '2024')!.name;
    const mark: SheetItem = {
      ...{ kind: 'ability', name, qty: 1, note: '', roll: '', level: 1 },
      ...{ uses: 1, usesMax: 2, alwaysPrepared: true, prepared: true },
    };
    expect(levelFeatureItems([mark], at('Waldläufer 4'), at('Waldläufer 5'), 'de')).toMatchObject([
      { uses: 2, usesMax: 3 },
    ]);
    const c = sheet({ class: 'Waldläufer 1', slotMax1: 2, slot1: 2 }, [mark]);
    const free = spendUse(c, { item: name });
    expect(free.items[0]!.uses).toBe(0);
    expect(free.values['slot1']).toBe(2);
    const paid = spendUse({ ...c, ...free }, { item: name });
    expect(paid).toMatchObject({ slot: 1, values: { slot1: 1 } });
  });

  it('Kampfstile und Drakonische Rüstungsklasse folgen Bogen und Name', () => {
    const champion = 'Kämpfer (Champion) 7';
    expect(styleSlots(sheet({ class: champion }))).toHaveLength(2);
    expect(styleSlots({ templateId: 'dnd5e', values: { class: champion } })).toHaveLength(1);
    const ac = (sub: string) =>
      computeAc(sheet({ class: `Zauberer (${sub}) 3`, dex: 14, cha: 18 })).ac;
    expect(ac('Drakonische Zauberei')).toBe(16);
    expect(ac(subclassData('2014', 'sorcerer').name[0])).toBe(15);
  });

  it('Spezies: Zauber ab 3 und 5, Odem und Übungsbonus wachsen, 2014 unberührt', () => {
    const step = (level: number, prof: number, species: string) => ({
      values: { species, con: 14 },
      level,
      prof,
    });
    const up = (species: string, from: number, items: SheetItem[] = []) =>
      SPECIES_LEVELS['2024'].items(
        items,
        step(from, from >= 5 ? 3 : 2, species),
        step(from + 1, from + 1 >= 5 ? 3 : 2, species),
        'de',
      );
    expect(up('Elf (Hochelf)', 2)).toMatchObject([{ uses: 1, alwaysPrepared: true, level: 1 }]);
    expect(up('Elf (Hochelf)', 3)).toEqual([]);
    expect(up('Goliath (Feuerriese)', 4).map((it) => it.name)).toEqual(['Große Gestalt']);
    const breath: SheetItem = {
      ...{ kind: 'ability', name: 'Odemwaffe', qty: 1, note: 'SG 12, halb', roll: '1d10' },
      ...{ uses: 0, usesMax: 2 },
    };
    expect(up('Drachenblütiger (Rot)', 4, [breath])[0]).toMatchObject({
      roll: '2d10',
      note: 'SG 13, halb',
      uses: 1,
      usesMax: 3,
    });
    expect(
      SPECIES_LEVELS['2014'].items([], step(2, 2, 'Elf (Hochelf)'), step(3, 2, 'Elf'), 'de'),
    ).toEqual([]);
  });
});
