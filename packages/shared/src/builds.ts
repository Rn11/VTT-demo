import { z } from 'zod';
import { SKILL_KEYS } from './chargen-data';
import { damageTypeSchema } from './damage';
import { INITIATE_LISTS, ORIGIN_FEAT_KEYS } from './feats-data-2024';
import { DND_CLASS_KEYS, type DndClassKey } from './levelup-data';
import { OWN_RULES } from './own-rules';
import { refreshSchema } from './rest-kinds';
import { ASI_ABILITIES, type AsiAbility } from './subclasses';

/**
 * Eigene Klassen, Unterklassen, Völker und Hintergründe (#233, D&D 5e): Kompendium-Einträge mit
 * `build`. Erstellung und Aufstieg lesen sie über das Regelbuch (`rulebook.ts`) wie die des SRD.
 */

export const BUILD_KINDS = ['class', 'subclass', 'species', 'background'] as const;
export type BuildKind = (typeof BUILD_KINDS)[number];
export const isBuildKind = (kind: string): kind is BuildKind =>
  (BUILD_KINDS as readonly string[]).includes(kind);

/** Trefferwürfel, die auch die Rast kennt. */
export const BUILD_DICE = [6, 8, 10, 12] as const;
export const BUILD_LEVEL_MAX = 20;
export const BUILD_FEATURES_MAX = 60;
export const BUILD_NAME_MAX = 80;
/** Zusammen mit der Anzahl so knapp, dass eine Klasse in eine WebSocket-Nachricht (64 KiB) passt. */
export const FEATURE_TEXT_MAX = 500;
export const FEATURE_SPELLS_MAX = 10;
export const FEATURE_USES_MAX = 100;
export const BUILD_LIST_MAX = 200;
export const BUILD_ITEMS_MAX = 20;
/** Namen von Klasse und Unterklasse stehen in „Klasse & Stufe“. */
export const CLASS_NAME_MAX = 40;

/** Nutzungen: Zahl, Übungsbonus oder Attributsmodifikator (mindestens 1). */
export const USES_BY = ['prof', ...ASI_ABILITIES] as const;
export type FeatureUses = number | (typeof USES_BY)[number] | null;

const level = z.number().int().min(1).max(BUILD_LEVEL_MAX);
const levels = z.array(level).max(BUILD_LEVEL_MAX);
const line = z.string().trim().max(BUILD_LIST_MAX);
const ability = z.enum(ASI_ABILITIES);
const skills = z.array(z.enum(SKILL_KEYS)).max(SKILL_KEYS.length);
const srdClass = z.enum(DND_CLASS_KEYS);

/** Merkmal ab einer Stufe. Gleicher Name auf höherer Stufe löst das frühere ab. */
export const buildFeatureSchema = z.object({
  level,
  name: z.string().trim().min(1).max(BUILD_NAME_MAX),
  text: z.string().max(FEATURE_TEXT_MAX),
  roll: z.string().trim().max(BUILD_LIST_MAX),
  uses: z.union([z.number().int().min(1).max(FEATURE_USES_MAX), z.enum(USES_BY), z.null()]),
  refresh: refreshSchema,
  /** Zählt wie dieses Merkmal des SRD; null = keins, fehlt = am Namen erkannt. */
  rule: z.enum(OWN_RULES).nullable().optional(),
  /** Zauber (Namen), die das Merkmal bringt: Zaubertricks bzw. immer vorbereitet. */
  spells: z.array(z.string().trim().min(1).max(BUILD_NAME_MAX)).max(FEATURE_SPELLS_MAX),
});
export type BuildFeature = z.infer<typeof buildFeatureSchema>;
const features = z.array(buildFeatureSchema).max(BUILD_FEATURES_MAX);

export const ownClassSchema = z.object({
  type: z.literal('class'),
  die: z.literal(BUILD_DICE),
  saves: z.tuple([ability, ability]).refine(([a, b]) => a !== b),
  skillCount: z.number().int().min(0).max(4),
  /** null = beliebige. */
  skills: skills.min(1).nullable(),
  expertise: z.number().int().min(0).max(2),
  profs: line,
  /** Startausrüstung wie diese Klasse. */
  gear: srdClass,
  /** Zauberplätze und Anzahl der Zauber wie `like`, Auswahl aus der Liste von `list`. */
  cast: z.object({ like: srdClass, list: srdClass, ability }).nullable(),
  /** Bezeichnung der Unterklasse („Pfad“) und die Stufen, auf denen sie Merkmale bringt. */
  subName: z.string().trim().min(1).max(CLASS_NAME_MAX),
  subLevels: levels,
  /** Attributswerterhöhung; Stufe 19 ist 2024 die Epische Gabe. */
  asi: levels,
  features,
});
export type OwnClass = z.infer<typeof ownClassSchema>;

/** Verweis auf eine eigene Klasse über ihren Namen: Kennungen ändern sich beim Übernehmen. */
export const OWN_CLASS_PREFIX = 'own:';

/** SRD-Klasse oder `own:<Name>`. */
export const classRefSchema = z
  .string()
  .trim()
  .max(OWN_CLASS_PREFIX.length + CLASS_NAME_MAX)
  .refine(
    (s) =>
      (DND_CLASS_KEYS as readonly string[]).includes(s) ||
      (s.startsWith(OWN_CLASS_PREFIX) && s.length > OWN_CLASS_PREFIX.length),
  );
/** So viele Klassen nennt ein eigener Zauber höchstens. */
export const SPELL_CLASSES_MAX = 30;

export const ownSubclassSchema = z.object({
  type: z.literal('subclass'),
  /** SRD-Klasse oder `own:<Name>`. */
  cls: classRefSchema,
  features,
});
export type OwnSubclass = z.infer<typeof ownSubclassSchema>;

const bonus = z.number().int().min(0).max(4);

export const ownSpeciesSchema = z.object({
  type: z.literal('species'),
  speed: z.number().min(0).max(100),
  darkvision: z.number().min(0).max(200),
  resist: damageTypeSchema.nullable(),
  hpPerLevel: z.number().int().min(0).max(5),
  /** Attributsboni (nur 2014; 2024 bringt sie der Hintergrund). */
  bonus: z.object({ str: bonus, dex: bonus, con: bonus, int: bonus, wis: bonus, cha: bonus }),
  /** Frei wählbare +1. */
  freeBonus: z.number().int().min(0).max(3),
  skills: skills.max(4),
  /** Zusätzlich frei wählbar (2024 höchstens eine). */
  freeSkills: z.number().int().min(0).max(2),
  /** Nur 2024. */
  originFeat: z.boolean(),
  languages: line,
  features,
});
export type OwnSpecies = z.infer<typeof ownSpeciesSchema>;

export const ownBackgroundSchema = z.object({
  type: z.literal('background'),
  skills: skills.max(4),
  freeSkills: z.number().int().min(0).max(2),
  languages: line,
  tool: line,
  /** Gegenstände nach Namen; Kompendium-Einträge bringen ihre Werte mit. */
  items: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(BUILD_NAME_MAX),
        qty: z.number().int().min(1).max(999),
      }),
    )
    .max(BUILD_ITEMS_MAX),
  gold: z.number().int().min(0).max(9999),
  /** Nur 2024: Attribute für die drei Punkte, Herkunftstalent (null = frei wählbar). */
  abilities: z
    .array(ability)
    .min(2)
    .max(ASI_ABILITIES.length)
    .refine((xs) => new Set(xs).size === xs.length),
  feat: z.enum(ORIGIN_FEAT_KEYS).nullable(),
  /** Zauberliste bei „Eingeweihter der Magie“; null = frei. */
  list: z.enum(INITIATE_LISTS).nullable(),
  features,
});
export type OwnBackground = z.infer<typeof ownBackgroundSchema>;

export const buildSchema = z.discriminatedUnion('type', [
  ownClassSchema,
  ownSubclassSchema,
  ownSpeciesSchema,
  ownBackgroundSchema,
]);
export type Build = z.infer<typeof buildSchema>;
export type BuildOf<K extends BuildKind> = Extract<Build, { type: K }>;

/** Zeichen, die „Klasse & Stufe“ trennen, und eine Zahl am Ende (wäre die Stufe) gehen nicht. */
export const classNameOk = (name: string): boolean =>
  name.length <= CLASS_NAME_MAX && /^[^()/,;\n\r]*[^()/,;\n\r\s\d]$/.test(name);

export const NO_BONUS: Readonly<Record<AsiAbility, number>> = {
  ...{ str: 0, dex: 0, con: 0, int: 0, wis: 0, cha: 0 },
};

const ASI_LEVELS = [4, 8, 12, 16, 19];
const SUB_LEVELS = [3, 6, 10, 14];
const DEFAULT_CLASS: DndClassKey = 'fighter';
const DEFAULT_SPEED = 9;

/** Leerer Eintrag im Editor. */
export function blankBuild(type: BuildKind, lang: 'de' | 'en' = 'de'): Build {
  const en = lang === 'en';
  switch (type) {
    case 'class':
      return {
        ...{ type, die: 8, saves: ['str', 'con'], skillCount: 2, skills: null, expertise: 0 },
        ...{ profs: '', gear: DEFAULT_CLASS, cast: null },
        subName: en ? 'Subclass' : 'Unterklasse',
        ...{ subLevels: SUB_LEVELS, asi: ASI_LEVELS, features: [] },
      };
    case 'subclass':
      return { type, cls: DEFAULT_CLASS, features: [] };
    case 'species':
      return {
        ...{ type, speed: DEFAULT_SPEED, darkvision: 0, resist: null, hpPerLevel: 0 },
        ...{ bonus: { ...NO_BONUS }, freeBonus: 0, skills: [], freeSkills: 0, originFeat: false },
        ...{ languages: en ? 'Common' : 'Gemeinsprache', features: [] },
      };
    case 'background':
      return {
        ...{ type, skills: [], freeSkills: 2, languages: '', tool: '', items: [], gold: 10 },
        ...{ abilities: [...ASI_ABILITIES], feat: null, list: null, features: [] },
      };
  }
}

export const blankFeature = (at = 1): BuildFeature => ({
  ...{ level: at, name: '', text: '', roll: '', uses: null, refresh: 'long', spells: [] },
});
