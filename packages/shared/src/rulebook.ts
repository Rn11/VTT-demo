import {
  OWN_CLASS_PREFIX,
  type BuildFeature,
  type OwnBackground,
  type OwnClass,
  type OwnSpecies,
  type OwnSubclass,
} from './builds';
import { BACKGROUNDS_2024, CHARGEN_CLASSES_2024 } from './chargen-2024-data';
import type { Background2024, ChargenClass2024 } from './chargen-2024-data';
import { BACKGROUNDS, CHARGEN_CLASSES, SPECIES } from './chargen-data';
import type { Background, ChargenClass, GearRow, Species } from './chargen-data';
import { fold, type CompendiumEntry } from './compendium';
import type { Edition } from './edition';
import { DND_CLASSES, DND_CLASS_KEYS } from './levelup-data';
import type { DndClassKey, FeatureRow, Name } from './levelup-data';
import { classRows, type ClassRows } from './levelup-data-2024';
import { ruleOf } from './own-rules';
import { SPECIES_2024, type Species2024 } from './species-2024';
import type { AsiAbility } from './subclasses';

/**
 * Regelbuch eines Abenteuers (D&D 5e): Klassen, Völker und Hintergründe des SRD samt den eigenen aus
 * dem Kompendium (#233), beide in derselben Form. Eigene haben den Schlüssel `own:<Kennung>`, auf dem
 * Bogen erkennt man sie am Namen.
 */

/** Woher Plätze, Anzahl und Liste der Zauber kommen. */
export interface CastRule {
  like: DndClassKey;
  list: DndClassKey;
  /** Zauberattribut; null = wie `like`. */
  ability: AsiAbility | null;
}

export interface BookClass {
  ref: string;
  /** null = eigene Klasse. */
  srd: DndClassKey | null;
  /** SRD-Klasse, deren Merkmale bei gleichem Namen gemeint sind. */
  like: DndClassKey;
  name: Name;
  die: 6 | 8 | 10 | 12 | 4;
  cast: CastRule | null;
  create: ChargenClass;
  create2024: ChargenClass2024;
  rows: (edition: Edition) => ClassRows;
  /** Nur eigene Klassen. */
  features: readonly BuildFeature[];
}

interface Own<T> {
  ref: string;
  name: Name;
  build: T;
}
export type BookSubclass = Own<OwnSubclass>;

type Table<T> = Readonly<Record<string, T>>;

export interface Rulebook {
  classes: Table<BookClass>;
  species: Table<Species>;
  species2024: Table<Species2024>;
  backgrounds: Table<Background>;
  backgrounds2024: Table<Background2024>;
  ownSubclasses: readonly BookSubclass[];
  ownSpecies: readonly Own<OwnSpecies>[];
  ownBackgrounds: readonly Own<OwnBackground>[];
  /** Alle eigenen Einträge des Abenteuers (Zauber und Gegenstände nach Namen). */
  custom: readonly CompendiumEntry[];
}

const both = (s: string): Name => [s, s];
const orUndefined = (n: number): number | undefined => n || undefined;
/** Merkmale, die schon ein neuer Charakter hat. */
const firstTraits = (features: readonly BuildFeature[]): Name[] =>
  features.filter((f) => f.level === 1).map((f) => both(f.name));

const srdClass = (key: DndClassKey): BookClass => ({
  ref: key,
  srd: key,
  like: key,
  name: DND_CLASSES[key].name,
  die: DND_CLASSES[key].die,
  cast: DND_CLASSES[key].caster === 'none' ? null : { like: key, list: key, ability: null },
  create: CHARGEN_CLASSES[key],
  create2024: CHARGEN_CLASSES_2024[key],
  rows: (edition) => classRows(edition, key),
  features: [],
});

const EPIC_LEVEL = 19;

function ownRows(c: OwnClass, edition: Edition): ClassRows {
  const boon = edition === '2024';
  return {
    sub: both(c.subName),
    features: [
      ...c.features.map((f): FeatureRow => [f.level, both(f.name)]),
      ...c.subLevels.map((l): FeatureRow => [l, 'sub']),
      ...c.asi.map((l): FeatureRow => [l, boon && l === EPIC_LEVEL ? 'boon' : 'asi']),
    ],
  };
}

function ownClass(ref: string, name: Name, c: OwnClass): BookClass {
  const spells = c.cast ? CHARGEN_CLASSES[c.cast.like].spells : undefined;
  const style = c.features.some((f) => f.level === 1 && ruleOf(f, c.gear) === 'fightingStyle');
  const primary = [...(c.cast ? [c.cast.ability] : []), ...c.saves, 'con' as const];
  return {
    ...{ ref, srd: null, like: c.gear, name, die: c.die, cast: c.cast, features: c.features },
    create: {
      ...{ saves: c.saves, skillCount: c.skillCount, skills: c.skills, profs: both(c.profs) },
      expertise: orUndefined(c.expertise),
      packs: CHARGEN_CLASSES[c.gear].packs,
      features: firstTraits(c.features).map((n) => ({ name: n })),
      ...(spells && c.cast ? { spells: { ...spells, ability: c.cast.ability } } : {}),
      primary: [...new Set(primary)],
    },
    create2024: {
      ...{ skills: c.skills, profs: both(c.profs), packs: CHARGEN_CLASSES_2024[c.gear].packs },
      ...(c.cast ? { spellAbility: c.cast.ability } : {}),
      ...(style ? { style } : {}),
    },
    rows: (edition) => ownRows(c, edition),
  };
}

const species2014 = (name: Name, s: OwnSpecies): Species => ({
  ...{ name, bonus: s.bonus, speed: s.speed, darkvision: s.darkvision, skills: s.skills },
  // Freie +1 gehen nur auf Attribute ohne festen Bonus.
  freeBonus: orUndefined(Math.min(s.freeBonus, Object.values(s.bonus).filter((b) => !b).length)),
  freeSkills: orUndefined(s.freeSkills),
  hpPerLevel: orUndefined(s.hpPerLevel),
  ...(s.resist ? { resist: s.resist } : {}),
  ...{ languages: both(s.languages), traits: firstTraits(s.features) },
});

const species2024 = (name: Name, s: OwnSpecies): Species2024 => ({
  ...{ name, speed: s.speed, darkvision: s.darkvision, skills: s.skills },
  hpPerLevel: orUndefined(s.hpPerLevel),
  ...(s.resist ? { resist: s.resist } : {}),
  ...(s.freeSkills ? { skill: null } : {}),
  ...{ originFeat: s.originFeat, traits: firstTraits(s.features) },
});

/** Ausrüstung nach Namen (`gearItems` schlägt sie im Kompendium nach). */
export const NAMED_GEAR = 'name:';
const namedGear = (b: OwnBackground): GearRow[] =>
  b.items.map((it): GearRow => [`${NAMED_GEAR}${it.name}`, it.qty]);

const background2014 = (name: Name, b: OwnBackground): Background => ({
  ...{ name, skills: b.skills, freeSkills: b.freeSkills, items: namedGear(b), gold: b.gold },
  // Merkmale kommen über `gainFeatures` in den Text.
  feature: null,
  languages: b.languages ? both(b.languages) : null,
});

const background2024 = (name: Name, b: OwnBackground): Background2024 => ({
  ...{ name, abilities: b.abilities, skills: b.skills, freeSkills: b.freeSkills, feat: b.feat },
  ...(b.feat === 'magicInitiate' && b.list ? { list: b.list } : {}),
  tool: b.tool ? both(b.tool) : null,
  ...{ items: namedGear(b), gold: b.gold },
});

export const ownRef = (id: string): string => `${OWN_CLASS_PREFIX}${id}`;

const table = <A, B>(list: readonly Own<A>[], to: (name: Name, build: A) => B): Table<B> =>
  Object.fromEntries(list.map((o) => [o.ref, to(o.name, o.build)]));

/** Regelbuch aus dem SRD und den eigenen Einträgen des Abenteuers. */
export function rulebook(custom: readonly CompendiumEntry[]): Rulebook {
  const own = <T extends { type: string }>(type: T['type']): Own<T>[] =>
    custom.flatMap((e) =>
      e.build?.type === type
        ? [
            {
              ref: ownRef(e.id),
              name: [e.name, e.nameEn || e.name],
              build: e.build as unknown as T,
            },
          ]
        : [],
    );
  const species = own<OwnSpecies>('species');
  const backgrounds = own<OwnBackground>('background');
  return {
    classes: {
      ...Object.fromEntries(DND_CLASS_KEYS.map((k) => [k, srdClass(k)])),
      ...Object.fromEntries(
        own<OwnClass>('class').map((o) => [o.ref, ownClass(o.ref, o.name, o.build)]),
      ),
    },
    species: { ...SPECIES, ...table(species, species2014) },
    species2024: { ...SPECIES_2024, ...table(species, species2024) },
    backgrounds: { ...BACKGROUNDS, ...table(backgrounds, background2014) },
    backgrounds2024: { ...BACKGROUNDS_2024, ...table(backgrounds, background2024) },
    ownSubclasses: own<OwnSubclass>('subclass'),
    ownSpecies: species,
    ownBackgrounds: backgrounds,
    custom,
  };
}

let srd: Rulebook | null = null;
/** Regelbuch ohne eigene Einträge; erst beim ersten Gebrauch gebaut (Kreis der Importe). */
export const srdBook = (): Rulebook => (srd ??= rulebook([]));

const same = (a: string, b: string): boolean =>
  fold(a).replace(/\s+/g, ' ').trim() === fold(b).replace(/\s+/g, ' ').trim();
const named = (text: string, name: Name): boolean => name.some((n) => same(text, n));

/** Eigene Klasse zu einer Bezeichnung auf dem Bogen („Runenmeister (Glut)“). */
export function ownClassOf(book: Rulebook, label: string): BookClass | null {
  const base = label.replace(/\([^)]*\)/g, ' ');
  return Object.values(book.classes).find((c) => !c.srd && named(base, c.name)) ?? null;
}

/** Eigene Unterklassen einer Klasse. */
export const ownSubclasses = (book: Rulebook, cls: BookClass): readonly BookSubclass[] =>
  book.ownSubclasses.filter(({ build }) =>
    cls.srd
      ? build.cls === cls.srd
      : build.cls.startsWith(OWN_CLASS_PREFIX) &&
        named(build.cls.slice(OWN_CLASS_PREFIX.length), cls.name),
  );

export const ownSubclassOf = (book: Rulebook, cls: BookClass, name: string): BookSubclass | null =>
  ownSubclasses(book, cls).find((s) => named(name, s.name)) ?? null;

export const ownSpeciesOf = (book: Rulebook, text: unknown): Own<OwnSpecies> | null =>
  book.ownSpecies.find((s) => named(String(text ?? ''), s.name)) ?? null;

export const ownBackgroundOf = (book: Rulebook, text: unknown): Own<OwnBackground> | null =>
  book.ownBackgrounds.find((b) => named(String(text ?? ''), b.name)) ?? null;
