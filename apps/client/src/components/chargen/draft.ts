import {
  ASI_ABILITIES,
  POINT_BUY_MIN,
  STANDARD_ARRAY,
  classSkillCount,
  classSkillOptions,
  classSpellOptions,
  elfCantripOptions,
  finalScores,
  fromBook,
  scoresValid,
  spellCounts,
  srdBook,
  srdKeyOf,
  unique,
  type AbilityMethod,
  type AncestryKey,
  type AsiAbility,
  type ChargenChoice,
  type Rulebook,
  type Edition,
  type Scores,
  type SkillKey,
} from '@vtt/shared';

/**
 * Entwurf des Assistenten: alles, was die Schritte sammeln, plus Hilfszustand (Würfelergebnis,
 * Reihenfolge der Attribute). `toChoice` macht daraus die Nachricht an den Server.
 */

/** Attributswahl, für beide Regelstände gleich. */
export interface AbilityDraft {
  /** SRD-Schlüssel oder eigene Klasse (`own:…`), ebenso Volk und Hintergrund. */
  cls: string;
  method: AbilityMethod;
  /** Standardreihe/Wurf: order[i] erhält den i-größten Wert. */
  order: AsiAbility[];
  /** Gewürfelte Werte (null = noch nicht gewürfelt). */
  pool: number[] | null;
  pointBuy: Scores;
}

export interface Draft extends AbilityDraft {
  species: string;
  ancestry: AncestryKey | null;
  speciesBonus: AsiAbility[];
  speciesCantrip: string | null;
  background: string;
  backgroundName: string;
  alignment: string;
  /** Fertigkeiten aus der Klassenliste. */
  skills: SkillKey[];
  /** Frei wählbare Fertigkeiten von Volk (Halbelf) und Hintergrund (eigener). */
  freeSkills: SkillKey[];
  expertise: SkillKey[];
  pack: 0 | 1;
  cantrips: string[];
  spells: string[];
}

export const STEPS = [
  'species',
  'class',
  'background',
  'abilities',
  'skills',
  'equipment',
  'spells',
  'summary',
] as const;
export type Step = (typeof STEPS)[number];

export const spellKey = srdKeyOf;

export function suggestOrder(cls: string, book: Rulebook = srdBook()): AsiAbility[] {
  const { primary } = fromBook(book.classes, cls).create;
  return [...primary, ...ASI_ABILITIES.filter((k) => !primary.includes(k))];
}

const flatPointBuy = (): Scores =>
  Object.fromEntries(ASI_ABILITIES.map((k) => [k, POINT_BUY_MIN])) as Scores;

export const initialAbilities = (cls: string): AbilityDraft => ({
  cls,
  method: 'standard',
  order: suggestOrder(cls),
  pool: null,
  pointBuy: flatPointBuy(),
});

/** Sind die Attribute verteilt? */
export const abilitiesDone = (d: AbilityDraft): boolean =>
  (d.method !== 'roll' || d.pool !== null) && scoresValid(d.method, baseScores(d));

export function initialDraft(): Draft {
  return {
    species: 'human',
    ancestry: null,
    speciesBonus: [],
    speciesCantrip: null,
    ...initialAbilities('fighter'),
    background: 'acolyte',
    backgroundName: '',
    alignment: '',
    skills: [],
    freeSkills: [],
    expertise: [],
    pack: 0,
    cantrips: [],
    spells: [],
  };
}

/** Aktuelle Wertereihe der Methode (absteigend). */
export function poolOf(d: Pick<Draft, 'method' | 'pool'>): readonly number[] | null {
  if (d.method === 'standard') return STANDARD_ARRAY;
  if (d.method === 'roll') return d.pool ? [...d.pool].sort((a, b) => b - a) : null;
  return null;
}

/** Grundwerte vor Volksboni. */
export function baseScores(d: AbilityDraft): Scores {
  if (d.method === 'pointBuy') return d.pointBuy;
  const pool = poolOf(d) ?? STANDARD_ARRAY;
  return Object.fromEntries(d.order.map((k, i) => [k, pool[i] ?? POINT_BUY_MIN])) as Scores;
}

/** Fertigkeiten, die Volk und Hintergrund fest mitbringen. */
export function fixedSkills(d: Pick<Draft, 'species' | 'background'>, book: Rulebook): SkillKey[] {
  return unique([
    ...(fromBook(book.species, d.species).skills ?? []),
    ...fromBook(book.backgrounds, d.background).skills,
  ]);
}

export function freeSkillCount(d: Pick<Draft, 'species' | 'background'>, book: Rulebook): number {
  return (
    (fromBook(book.species, d.species).freeSkills ?? 0) +
    fromBook(book.backgrounds, d.background).freeSkills
  );
}

export function toChoice(d: Draft, book: Rulebook): ChargenChoice {
  const sp = fromBook(book.species, d.species);
  const spFree = sp.freeSkills ?? 0;
  const name = d.backgroundName.trim();
  return {
    species: d.species,
    cls: d.cls,
    background: d.background,
    method: d.method,
    scores: baseScores(d),
    skills: d.skills,
    pack: d.pack,
    cantrips: d.cantrips,
    spells: d.spells,
    ...(sp.ancestry && d.ancestry ? { ancestry: d.ancestry } : {}),
    ...(sp.freeBonus ? { speciesBonus: d.speciesBonus } : {}),
    ...(spFree ? { speciesSkills: d.freeSkills.slice(0, spFree) } : {}),
    ...(sp.wizardCantrip && d.speciesCantrip ? { speciesCantrip: d.speciesCantrip } : {}),
    ...(fromBook(book.backgrounds, d.background).freeSkills
      ? { backgroundSkills: d.freeSkills.slice(spFree) }
      : {}),
    ...(d.background === 'custom' && name ? { backgroundName: name } : {}),
    ...(d.alignment ? { alignment: d.alignment } : {}),
    ...(fromBook(book.classes, d.cls).create.expertise ? { expertise: d.expertise } : {}),
  };
}

const keep = <T>(xs: readonly T[], ok: (x: T) => boolean, max: number) =>
  xs.filter(ok).slice(0, max);

/** Inzwischen gelöschtes eigenes Material durch die Vorgabe ersetzen. */
export function present(d: Draft, book: Rulebook): Draft {
  const start = initialDraft();
  const { order } = start;
  return {
    ...d,
    ...(Object.hasOwn(book.classes, d.cls) ? {} : { cls: start.cls, order }),
    ...(Object.hasOwn(book.species, d.species) ? {} : { species: start.species }),
    ...(Object.hasOwn(book.backgrounds, d.background) ? {} : { background: start.background }),
  };
}

/** Wahl nach einer Änderung bereinigen (Doppelte, nicht mehr passende Optionen, Höchstzahlen). */
export function normalize(raw: Draft, edition: Edition, book: Rulebook): Draft {
  const d = present(raw, book);
  const sp = fromBook(book.species, d.species);
  const fixed = fixedSkills(d, book);
  const freeSkills = keep(d.freeSkills, (s) => !fixed.includes(s), freeSkillCount(d, book));
  const options = classSkillOptions(d.cls, book);
  const skills = keep(
    d.skills,
    (s) => options.includes(s) && !fixed.includes(s) && !freeSkills.includes(s),
    classSkillCount(d.cls, [...fixed, ...freeSkills], book),
  );
  const all = [...fixed, ...freeSkills, ...skills];
  const counts = spellCounts(
    edition,
    d.cls,
    finalScores({ ...d, scores: baseScores(d) }, book),
    book,
  );
  const opts = (level: 0 | 1) =>
    classSpellOptions(edition, d.cls, level, book).map((e) => spellKey(e.id));
  return {
    ...d,
    ancestry: sp.ancestry ? d.ancestry : null,
    speciesBonus: keep(d.speciesBonus, (k) => !sp.bonus[k], sp.freeBonus ?? 0),
    speciesCantrip: sp.wizardCantrip ? d.speciesCantrip : null,
    freeSkills,
    skills,
    expertise: keep(
      d.expertise,
      (s) => all.includes(s),
      fromBook(book.classes, d.cls).create.expertise ?? 0,
    ),
    cantrips: keep(
      d.cantrips,
      (k) => opts(0).includes(k) && !(sp.wizardCantrip && k === d.speciesCantrip),
      counts.cantrips,
    ),
    spells: keep(d.spells, (k) => opts(1).includes(k), counts.spells),
  };
}

export const hasSpells = (cls: string, book: Rulebook): boolean =>
  Boolean(fromBook(book.classes, cls).create.spells);

/** Schritte für diese Klasse (Zauber nur bei Zauberwirkern auf Stufe 1). */
export const stepsFor = (cls: string, book: Rulebook): Step[] =>
  STEPS.filter((s) => s !== 'spells' || hasSpells(cls, book));

/** Ist der Schritt vollständig? */
export function stepDone(step: Step, d: Draft, edition: Edition, book: Rulebook): boolean {
  const sp = fromBook(book.species, d.species);
  switch (step) {
    case 'species':
      return (
        (!sp.ancestry || d.ancestry !== null) &&
        d.speciesBonus.length === (sp.freeBonus ?? 0) &&
        (!sp.wizardCantrip ||
          elfCantripOptions(edition, book).some((e) => spellKey(e.id) === d.speciesCantrip))
      );
    case 'abilities':
      return abilitiesDone(d);
    case 'skills':
      return (
        d.skills.length ===
          classSkillCount(d.cls, [...fixedSkills(d, book), ...d.freeSkills], book) &&
        d.freeSkills.length === freeSkillCount(d, book) &&
        d.expertise.length === (fromBook(book.classes, d.cls).create.expertise ?? 0)
      );
    case 'spells': {
      const n = spellCounts(
        edition,
        d.cls,
        finalScores({ ...d, scores: baseScores(d) }, book),
        book,
      );
      return d.cantrips.length === n.cantrips && d.spells.length === n.spells;
    }
    default:
      return true;
  }
}

/** Liste umschalten, höchstens `max` Einträge. */
export function toggle<T>(xs: readonly T[], x: T, max: number): T[] {
  if (xs.includes(x)) return xs.filter((y) => y !== x);
  return xs.length < max ? [...xs, x] : [...xs];
}

/** Attribut `k` erhält Platz `i` der Wertereihe; das bisherige Attribut dort tauscht. */
export function assignSlot<K>(order: readonly K[], k: K, i: number): K[] {
  const from = order.indexOf(k);
  const other = order[i]!;
  return order.map((x, j) => (j === i ? k : j === from ? other : x));
}
