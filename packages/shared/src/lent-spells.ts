import { z } from 'zod';
import type { CompendiumEntry } from './compendium';
import { srdEntry } from './compendium-i18n';
import { rulesOf, type Edition } from './edition';
import { parseClasses, subclassOf } from './levelup';
import { DND_CLASS_KEYS, type Name } from './levelup-data';
import { spellItem, spellKeyOf } from './levelup-spells';
import {
  LAND_KEY,
  LAND_OPEN_KEY,
  TOME_KEY,
  TOME_OPEN_KEY,
  isPreparable,
  type Lender,
} from './prep-flags';
import { srdBook, type Rulebook } from './rulebook';
import { listedSpells } from './class-spells';
import type { Character, SheetItem } from './types';

/**
 * Zauber, die wieder wechseln (D&D 5e, SRD 5.1 und 5.2.1): Zirkelzauber des Landes und das Buch der
 * Schatten (Pakt des Buches). Der Bogeneintrag merkt sich in `lent`, woher er kommt; beim Wechsel geht
 * er, was schon vorher im Bogen stand, bleibt.
 */

type Lang = 'de' | 'en';
type Values = Character['values'];
type Sheet = Pick<Character, 'templateId' | 'values' | 'items'>;

const SPELL_KEY_MAX = 64;
const LAND_KEY_MAX = 24;
export const TOME_CANTRIPS = 3;
const TOME_LIST_MAX = 3;

export const lentSpellMessages = [
  /** Zirkel des Landes: Land wählen (2024 nach jeder langen Rast neu). */
  z.object({
    type: z.literal('character.land'),
    id: z.string().min(1).max(64),
    land: z.string().min(1).max(LAND_KEY_MAX),
    lang: z.enum(['de', 'en']).optional(),
  }),
  /** Pakt des Buches: Zaubertricks und Rituale (2024 nach jeder Rast neu). */
  z.object({
    type: z.literal('character.tome'),
    id: z.string().min(1).max(64),
    cantrips: z.array(z.string().min(1).max(SPELL_KEY_MAX)).max(TOME_LIST_MAX),
    rituals: z.array(z.string().min(1).max(SPELL_KEY_MAX)).max(TOME_LIST_MAX),
    lang: z.enum(['de', 'en']).optional(),
  }),
] as const;

export class LentSpellError extends Error {
  constructor(readonly code: 'lentUnknown' | 'lentLocked') {
    super(code);
  }
}

// ---- Einträge leihen und zurückgeben ----

const norm = (s: string) => s.trim().toLocaleLowerCase();

/** Einträge ohne die Zauber dieser Quelle; vorher Vorhandenes wird wieder ein gewöhnlicher Zauber. */
export function returnLent(items: readonly SheetItem[], by: Lender): SheetItem[] {
  return items.flatMap((it) => {
    if (it.lent?.by !== by) return [it];
    const { lent, alwaysPrepared: _always, ...rest } = it;
    return lent.had === undefined ? [] : [{ ...rest, prepared: lent.had }];
  });
}

/** Zauber als geliehener Eintrag; Zaubertricks sind ohnehin immer bereit. */
export const lentItem = (e: CompendiumEntry, by: Lender, lang: Lang): SheetItem => ({
  ...spellItem(e, lang),
  ...((e.level ?? 0) > 0 ? { prepared: true, alwaysPrepared: true } : {}),
  lent: { by },
});

const indexOf = (items: readonly SheetItem[], e: CompendiumEntry): number =>
  items.findIndex(
    (it) => it.kind === 'ability' && [e.name, e.nameEn].some((n) => n && norm(n) === norm(it.name)),
  );

/** Zauber leihen: Fehlendes kommt dazu, Vorhandenes ist jetzt immer vorbereitet. */
export function lend(
  items: readonly SheetItem[],
  entries: readonly CompendiumEntry[],
  by: Lender,
  lang: Lang,
): SheetItem[] {
  return entries.reduce<SheetItem[]>(
    (list, e) => {
      const i = indexOf(list, e);
      if (i < 0) return [...list, lentItem(e, by, lang)];
      const old = list[i]!;
      if (!isPreparable(old) || old.alwaysPrepared) return list;
      const now = { ...old, prepared: true, alwaysPrepared: true };
      const lent = { by, had: old.prepared === true };
      return list.map((it, k) => (k === i ? { ...now, lent } : it));
    },
    [...items],
  );
}

// ---- Zirkel des Landes ----

interface Land {
  name: Name;
  /** Druidenstufe → Kompendium-Schlüssel (ohne `srd-s-`). */
  spells: readonly (readonly [number, readonly string[]])[];
}
const land = (
  de: string,
  en: string,
  ...[at3, at5, at7, at9]: readonly (readonly string[])[]
): Land => ({
  name: [de, en],
  spells: [
    [3, at3!],
    [5, at5!],
    [7, at7!],
    [9, at9!],
  ],
});

export const LANDS: Readonly<Record<Edition, Readonly<Record<string, Land>>>> = {
  '2014': {
    arctic: land(
      ...(['Arktis', 'Arctic'] as const),
      ['hold-person', 'spike-growth'],
      ['sleet-storm', 'slow'],
      ['freedom-of-movement', 'ice-storm'],
      ['commune-with-nature', 'cone-of-cold'],
    ),
    coast: land(
      ...(['Küste', 'Coast'] as const),
      ['mirror-image', 'misty-step'],
      ['water-breathing', 'water-walk'],
      ['control-water', 'freedom-of-movement'],
      ['conjure-elemental', 'scrying'],
    ),
    desert: land(
      ...(['Wüste', 'Desert'] as const),
      ['blur', 'silence'],
      ['create-food-and-water', 'protection-from-energy'],
      ['blight', 'hallucinatory-terrain'],
      ['insect-plague', 'wall-of-stone'],
    ),
    forest: land(
      ...(['Wald', 'Forest'] as const),
      ['barkskin', 'spider-climb'],
      ['call-lightning', 'plant-growth'],
      ['divination', 'freedom-of-movement'],
      ['commune-with-nature', 'tree-stride'],
    ),
    grassland: land(
      ...(['Grasland', 'Grassland'] as const),
      ['invisibility', 'pass-without-trace'],
      ['daylight', 'haste'],
      ['divination', 'freedom-of-movement'],
      ['dream', 'insect-plague'],
    ),
    mountain: land(
      ...(['Gebirge', 'Mountain'] as const),
      ['spider-climb', 'spike-growth'],
      ['lightning-bolt', 'meld-into-stone'],
      ['stone-shape', 'stoneskin'],
      ['passwall', 'wall-of-stone'],
    ),
    swamp: land(
      ...(['Sumpf', 'Swamp'] as const),
      ['acid-arrow', 'darkness'],
      ['water-walk', 'stinking-cloud'],
      ['freedom-of-movement', 'locate-creature'],
      ['insect-plague', 'scrying'],
    ),
  },
  '2024': {
    arid: land(
      ...(['Trockenes Land', 'Arid Land'] as const),
      ['blur', 'burning-hands', 'fire-bolt'],
      ['fireball'],
      ['blight'],
      ['wall-of-stone'],
    ),
    polar: land(
      ...(['Polares Land', 'Polar Land'] as const),
      ['fog-cloud', 'hold-person', 'ray-of-frost'],
      ['sleet-storm'],
      ['ice-storm'],
      ['cone-of-cold'],
    ),
    temperate: land(
      ...(['Gemäßigtes Land', 'Temperate Land'] as const),
      ['misty-step', 'shocking-grasp', 'sleep'],
      ['lightning-bolt'],
      ['freedom-of-movement'],
      ['tree-stride'],
    ),
    tropical: land(
      ...(['Tropisches Land', 'Tropical Land'] as const),
      ['acid-splash', 'ray-of-sickness', 'web'],
      ['stinking-cloud'],
      ['polymorph'],
      ['insect-plague'],
    ),
  },
};

const LAND_LEVEL = 3;

/** Druidenstufe im Zirkel des Landes, sobald es Zirkelzauber gibt; sonst 0. */
export function landLevel(
  c: Pick<Character, 'templateId' | 'values'>,
  book: Rulebook = srdBook(),
): number {
  if (c.templateId !== 'dnd5e') return 0;
  const druid = parseClasses(String(c.values['class'] ?? ''), book).find((p) => p.key === 'druid');
  if (!druid || druid.level < LAND_LEVEL) return 0;
  return subclassOf(druid, false, book).kind === 'srd' ? druid.level : 0;
}

/** Gewähltes Land; null = noch keins (oder eines aus dem anderen Regelstand). */
export function landOf(edition: Edition, values: Values): string | null {
  const key = String(values[LAND_KEY] ?? '');
  return Object.hasOwn(LANDS[edition], key) ? key : null;
}

const entriesOf = (edition: Edition, keys: readonly string[]): CompendiumEntry[] =>
  keys.flatMap((k) => srdEntry('s', k, edition) ?? []);

/** Zirkelzauber eines Landes bis zu dieser Druidenstufe. */
export const landSpells = (edition: Edition, key: string, level: number): CompendiumEntry[] =>
  entriesOf(
    edition,
    (LANDS[edition][key]?.spells ?? []).filter(([at]) => at <= level).flatMap(([, keys]) => keys),
  );

/** Darf ein Spieler das Land jetzt wählen? */
export const landOpen = (edition: Edition, values: Values): boolean =>
  landOf(edition, values) === null || values[LAND_OPEN_KEY] === true;

export function chooseLand(
  edition: Edition,
  c: Sheet,
  key: string,
  lang: Lang,
  book: Rulebook = srdBook(),
): { items: SheetItem[]; values: Values } {
  const level = landLevel(c, book);
  if (!level || !Object.hasOwn(LANDS[edition], key)) throw new LentSpellError('lentUnknown');
  const items = lend(returnLent(c.items, 'land'), landSpells(edition, key, level), 'land', lang);
  return { items, values: { ...c.values, [LAND_KEY]: key, [LAND_OPEN_KEY]: false } };
}

/** Nach dem Aufstieg: Zirkelzauber der neuen Druidenstufe ergänzen. */
export function growLand(
  edition: Edition,
  c: Sheet,
  lang: Lang,
  book: Rulebook = srdBook(),
): SheetItem[] {
  const key = landOf(edition, c.values);
  return key ? lend(c.items, landSpells(edition, key, landLevel(c, book)), 'land', lang) : c.items;
}

// ---- Pakt des Buches ----

/** Zauber des 1. Grades mit „Ritual“ (SRD 5.2.1). */
const RITUALS_1 = [
  ...['alarm', 'comprehend-languages', 'detect-magic', 'detect-poison-and-disease'],
  ...['find-familiar', 'floating-disk', 'identify', 'illusory-script'],
  ...['purify-food-and-drink', 'speak-with-animals', 'unseen-servant'],
];
const TOME_NAME = /pakt des (?:buches|folianten)|pact of the tome/i;

/** Hexenmeister, unter dessen Merkmalen der Pakt des Buches steht. */
export function hasTome(
  c: Pick<Character, 'templateId' | 'values'>,
  book: Rulebook = srdBook(),
): boolean {
  if (c.templateId !== 'dnd5e' || !TOME_NAME.test(String(c.values['features'] ?? ''))) return false;
  return parseClasses(String(c.values['class'] ?? ''), book).some(
    (p) => p.key === 'warlock' && p.level > 0,
  );
}

export const tomeOpen = (values: Values): boolean =>
  values[TOME_KEY] !== true || values[TOME_OPEN_KEY] === true;

const byLevelAndName = (a: CompendiumEntry, b: CompendiumEntry) =>
  (a.level ?? 0) - (b.level ?? 0) || a.name.localeCompare(b.name);

/** Zauber zur Wahl: Listen aller Klassen, ohne was der Bogen sonst schon hat. */
export function tomeOptions(
  edition: Edition,
  c: Pick<Character, 'items'>,
  custom: readonly CompendiumEntry[] = [],
): { cantrips: CompendiumEntry[]; rituals: CompendiumEntry[] } {
  const others = returnLent(c.items, 'tome');
  const free = (list: readonly CompendiumEntry[]) =>
    list.filter((e) => indexOf(others, e) < 0).sort(byLevelAndName);
  // Eigene Zauber stehen auch dann zur Wahl, wenn nur eine eigene Klasse sie lernt.
  const lists = [...DND_CLASS_KEYS, ...custom.flatMap((e) => e.classes ?? [])];
  return {
    cantrips: free(listedSpells(edition, lists, custom).filter((e) => e.level === 0)),
    rituals: rulesOf(edition).tome.rituals ? free(entriesOf(edition, RITUALS_1)) : [],
  };
}

/** Schlüssel der Zauber, die gerade im Buch stehen. */
export function tomeSpells(
  edition: Edition,
  c: Pick<Character, 'items'>,
  custom: readonly CompendiumEntry[] = [],
): string[] {
  const own = c.items.filter((it) => it.lent?.by === 'tome');
  const { cantrips, rituals } = tomeOptions(edition, c, custom);
  return [...cantrips, ...rituals].filter((e) => indexOf(own, e) >= 0).map(spellKeyOf);
}

export function writeTome(
  edition: Edition,
  c: Sheet,
  pick: { cantrips: readonly string[]; rituals: readonly string[] },
  lang: Lang,
  book: Rulebook = srdBook(),
): { items: SheetItem[]; values: Values } {
  if (!hasTome(c, book)) throw new LentSpellError('lentUnknown');
  const options = tomeOptions(edition, c, book.custom);
  const chosen = (keys: readonly string[], list: readonly CompendiumEntry[], max: number) => {
    const found = list.filter((e) => keys.includes(spellKeyOf(e)));
    if (found.length !== keys.length || keys.length > max) throw new LentSpellError('lentUnknown');
    return found;
  };
  const spells = [
    ...chosen(pick.cantrips, options.cantrips, TOME_CANTRIPS),
    ...chosen(pick.rituals, options.rituals, rulesOf(edition).tome.rituals),
  ];
  const items = lend(returnLent(c.items, 'tome'), spells, 'tome', lang);
  return {
    // Stand ein Zirkelzauber bisher im Buch, kommt er jetzt vom Land.
    items: growLand(edition, { ...c, items }, lang, book),
    values: { ...c.values, [TOME_KEY]: true, [TOME_OPEN_KEY]: false },
  };
}

// ---- Rast ----

/** Merker nach einer Rast: Land (lang) und Buch (jede Rast) dürfen neu gewählt werden. */
export function reopenLent(
  edition: Edition,
  c: Pick<Character, 'templateId' | 'values'>,
  long: boolean,
  book: Rulebook = srdBook(),
): Values {
  const rules = rulesOf(edition);
  return {
    ...(long && rules.landPerRest && landLevel(c, book) ? { [LAND_OPEN_KEY]: true } : {}),
    ...(rules.tome.perRest && c.values[TOME_KEY] === true && hasTome(c, book)
      ? { [TOME_OPEN_KEY]: true }
      : {}),
  };
}
