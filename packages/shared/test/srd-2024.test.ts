import { describe, expect, it } from 'vitest';
import {
  BUILTIN_ENTRIES,
  SRD_ENTRIES,
  areaForSpell,
  buildCharacter,
  builtinEntry,
  castingCost,
  catalogItem,
  classSpellOptions,
  dawnRecharge,
  entryPrice,
  entryToSheetItem,
  findEntryByName,
  inEdition,
  itemStats,
  levelUpSpellOptions,
  localizeEntry,
  presetEntryIds,
  spellKeyOf,
  spellScroll,
  srdEntry,
  srdKeyOf,
  summonDef,
  summonForSpell,
  type ChargenChoice,
  type CompendiumEntry,
  type SheetItem,
} from '../src';
import { SRD_ENTRIES_2024 } from '../src/srd-2024';
import { parseAttackRange } from '../src/range';
import { CLASS_SPELLS_2024 } from '../src/spell-classes-2024';

const DND = BUILTIN_ENTRIES.filter((e) => e.system === 'dnd5e' && e.kind !== 'monster');
const valid = (kind: 'item' | 'spell') =>
  DND.filter((e) => e.kind === kind && inEdition(e, '2024'));
const now = (kind: 'i' | 's', key: string): CompendiumEntry => {
  const e = srdEntry(kind, key, '2024');
  if (!e) throw new Error(`fehlt: ${key}`);
  return e;
};
const sheet = (kind: 'i' | 's', key: string) => entryToSheetItem(now(kind, key));

/** Alles, was das Programm aus einem Eintrag liest; Name und Kurzinfo der Stabzauber sind übersetzt. */
const facts = (it: SheetItem) => {
  const attack = /zauberangriff|spell attack/i.test(it.note);
  return {
    stats: { ...itemStats(it), spells: it.spells?.map((s) => ({ ...s, name: '', note: '' })) },
    save: it.save,
    damageType: it.damageType,
    concentration: it.concentration,
    cost: castingCost(it.note),
    attack,
    range: attack ? parseAttackRange(it.note) : undefined,
    dawn: dawnRecharge(it),
  };
};

describe('Kompendium im Regelstand 2024 (SRD 5.2.1)', () => {
  it('lässt den Bestand von 2014 vollständig', () => {
    const old = DND.filter((e) => inEdition(e, '2014'));
    const srd = SRD_ENTRIES.filter((e) => e.kind !== 'monster');
    expect(old.map((e) => e.id)).toEqual(srd.map((e) => e.id));
  });

  it('kennt alle 339 Zauber und eindeutige Namen', () => {
    expect(valid('spell')).toHaveLength(339);
    for (const kind of ['spell', 'item'] as const)
      for (const pick of ['name', 'nameEn'] as const) {
        const names = valid(kind).map((e) => e[pick].toLowerCase());
        expect(
          names.filter((n, i) => names.indexOf(n) !== i),
          `${kind} ${pick}`,
        ).toEqual([]);
      }
  });

  it('jeder Zauber steht auf einer Klassenliste, jede Liste kennt nur vorhandene', () => {
    const listed = new Set(Object.values(CLASS_SPELLS_2024).flat());
    const known = new Set(valid('spell').map(spellKeyOf));
    expect([...known].filter((k) => !listed.has(k))).toEqual([]);
    expect([...listed].filter((k) => !known.has(k))).toEqual([]);
  });

  it('hat je Eintrag eine eigene Fassung statt einer Kopie', () => {
    const same = SRD_ENTRIES_2024.filter((e) => {
      const before = srdEntry(e.kind === 'spell' ? 's' : 'i', srdKeyOf(e.id), '2014');
      if (!before) return false;
      const { id: _i, edition: _e, ...a } = e;
      const { id: _j, edition: _f, ...b } = before;
      return JSON.stringify(a) === JSON.stringify(b);
    });
    expect(same.map((e) => e.id)).toEqual([]);
  });

  it.each(SRD_ENTRIES_2024.map((e) => [e.id, e] as const))(
    '%s: Deutsch und Englisch ergeben dieselbe Wirkung',
    (_id, e) => {
      expect(facts(entryToSheetItem(localizeEntry(e, 'en')))).toEqual(facts(entryToSheetItem(e)));
      expect(e.meta.length).toBeLessThanOrEqual(120);
    },
  );

  it('trägt die neuen Werte', () => {
    expect(now('s', 'cure-wounds').roll).toBe('2d8');
    expect(srdEntry('s', 'cure-wounds', '2014')!.roll).toBe('1d8');
    expect(sheet('s', 'spiritual-weapon').concentration).toBe(true);
    expect(sheet('i', 'trident')).toMatchObject({ roll: '1d8' });
    expect(sheet('i', 'musket').weapon).toBe('dex');
    expect(srdEntry('i', 'musket', '2014')).toBeUndefined();
    expect(srdEntry('s', 'feeblemind', '2024')).toBeUndefined();
  });

  it('Stäbe wirken die Zauber ihres Regelstands', () => {
    const ids = (e: CompendiumEntry | undefined) => e?.spells?.map((s) => s.id) ?? [];
    expect(ids(now('i', 'staff-of-healing'))).toContain('srd24-s-cure-wounds');
    expect(ids(srdEntry('i', 'staff-of-healing', '2014'))).toContain('srd-s-cure-wounds');
    for (const e of valid('item'))
      for (const id of ids(e))
        expect(inEdition(builtinEntry(id!)!, '2024'), `${e.id} ${id}`).toBe(true);
  });
});

describe('Auswahl nach Regelstand', () => {
  it('Namen finden zuerst die Fassung des Abenteuers, sonst die andere', () => {
    const id = (name: string, edition?: '2014' | '2024') =>
      findEntryByName('spell', name, { edition })?.id;
    expect(id('Wunden heilen')).toBe('srd-s-cure-wounds');
    expect(id('Wunden heilen', '2024')).toBe('srd24-s-cure-wounds');
    expect(id('Wirrnis', '2014')).toBe('srd24-s-befuddlement');
    expect(id('Cure Wounds', '2024')).toBe('srd24-s-cure-wounds');
  });

  it('Schriftrollen nehmen den Text des Regelstands', () => {
    const roll = (edition: '2014' | '2024') =>
      catalogItem('Schriftrolle: Wunden heilen', { edition })?.spells?.[0]?.roll;
    expect(roll('2014')).toBe('1d8');
    expect(roll('2024')).toBe('2d8');
    expect(spellScroll(now('s', 'ice-knife'))?.name).toBe('Schriftrolle: Eismesser');
  });

  it('Klassenlisten für Erstellung und Aufstieg', () => {
    expect(classSpellOptions('2024', 'bard', 0).map((e) => e.id)).toContain('srd24-s-starry-wisp');
    expect(classSpellOptions('2014', 'bard', 0).map(spellKeyOf)).not.toContain('starry-wisp');
    const ids = levelUpSpellOptions('2024', 'cleric', 1).map((e) => e.id);
    expect(ids).toContain('srd24-s-cure-wounds');
    expect(ids).not.toContain('srd-s-cure-wounds');
  });

  it('Läden führen die Waffen des Regelstands mit Preis', () => {
    expect(presetEntryIds('martialWeapons')).not.toContain('srd24-i-musket');
    const ids = presetEntryIds('martialWeapons', '2024');
    expect(ids).toEqual(expect.arrayContaining(['srd24-i-musket', 'srd24-i-lance']));
    expect(ids).not.toContain('srd-i-lance');
    expect(entryPrice({ id: 'srd24-i-musket' })).toBe(500);
  });

  it('Flächen und Beschwörungen folgen dem Regelstand', () => {
    expect(areaForSpell('2014', 'Schneesturm')?.cells).toBe(8);
    expect(areaForSpell('2024', 'Schneesturm')?.cells).toBe(4);
    expect(areaForSpell('2024', 'Klingenbarriere')?.damage?.type).toBe('force');
    expect(areaForSpell('2024', 'Netz')).toEqual(areaForSpell('2014', 'Netz'));
    expect(summonForSpell('2014', 'Tiere beschwören')).toBe('conjureAnimals');
    expect(summonForSpell('2024', 'Tiere beschwören')).toBeNull();
    expect(summonDef('2024', 'spiritualWeapon').concentration).toBe(true);
    expect(summonDef('2014', 'spiritualWeapon').concentration).toBe(false);
  });

  it('Erstellung legt die Zauber des Regelstands in den Bogen', () => {
    const choice: ChargenChoice = {
      species: 'hillDwarf',
      cls: 'cleric',
      background: 'acolyte',
      method: 'standard',
      scores: { str: 13, dex: 10, con: 14, int: 8, wis: 15, cha: 12 },
      skills: ['medicine', 'history'],
      pack: 0,
      cantrips: ['guidance', 'light', 'sacred-flame'],
      spells: ['bless', 'cure-wounds', 'bane', 'command'],
    };
    const roll = (edition: '2014' | '2024') =>
      buildCharacter(choice, 'de', edition).items.find((it) => it.name === 'Wunden heilen')?.roll;
    expect(roll('2024')).toBe('2d8');
    expect(roll('2014')).toBe('1d8');
  });
});
