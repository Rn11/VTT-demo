import { z } from 'zod';
import { rageResists } from './rage';

/** Schadensarten (D&D 5e). */
export const DAMAGE_TYPES = [
  'acid',
  'bludgeoning',
  'cold',
  'fire',
  'force',
  'lightning',
  'necrotic',
  'piercing',
  'poison',
  'psychic',
  'radiant',
  'slashing',
  'thunder',
] as const;
export type DamageType = (typeof DAMAGE_TYPES)[number];
export const damageTypeSchema = z.enum(DAMAGE_TYPES);

/** Bogenvorlage mit Schadensarten und Abwehr-Feldern. */
export const DAMAGE_TYPE_TEMPLATE = 'dnd5e';

/** Abwehr gegen eine Schadensart: halb, keiner, doppelt. */
export type Defense = 'resist' | 'immune' | 'vulnerable';
export const DEFENSES: readonly Defense[] = ['immune', 'resist', 'vulnerable'];

/** Bogenfelder (D&D 5e) mit den Schadensarten je Abwehr, als Text („Feuer, Gift“). */
export const DEFENSE_FIELDS: Record<Defense, string> = {
  resist: 'dmgResist',
  immune: 'dmgImmune',
  vulnerable: 'dmgVuln',
};

/** Namen der Schadensarten für Bogenwerte (Monster-Bögen je Sprache). */
export const DAMAGE_TYPE_NAMES: Record<'de' | 'en', Record<DamageType, string>> = {
  de: {
    acid: 'Säure',
    bludgeoning: 'Wucht',
    cold: 'Kälte',
    fire: 'Feuer',
    force: 'Energie',
    lightning: 'Blitz',
    necrotic: 'nekrotisch',
    piercing: 'Stich',
    poison: 'Gift',
    psychic: 'psychisch',
    radiant: 'gleißend',
    slashing: 'Hieb',
    thunder: 'Schall',
  },
  en: {
    acid: 'acid',
    bludgeoning: 'bludgeoning',
    cold: 'cold',
    fire: 'fire',
    force: 'force',
    lightning: 'lightning',
    necrotic: 'necrotic',
    piercing: 'piercing',
    poison: 'poison',
    psychic: 'psychic',
    radiant: 'radiant',
    slashing: 'slashing',
    thunder: 'thunder',
  },
};

/** Abwehr-Listen einer Kreatur (Monster im Kompendium). */
export interface DamageDefenses {
  resist?: DamageType[];
  immune?: DamageType[];
  vulnerable?: DamageType[];
}

/** Abwehr-Listen als Bogenwerte („Feuer, Gift“); leere Listen entfallen. */
export function defenseSheetValues(d: DamageDefenses, lang: 'de' | 'en'): Record<string, string> {
  const out: Record<string, string> = {};
  for (const k of DEFENSES) {
    const list = d[k];
    if (list?.length)
      out[DEFENSE_FIELDS[k]] = list.map((x) => DAMAGE_TYPE_NAMES[lang][x]).join(', ');
  }
  return out;
}

/** Wortstämme je Schadensart (deutsch und englisch, klein). */
const WORDS: Record<DamageType, readonly string[]> = {
  acid: ['säure', 'acid'],
  bludgeoning: ['wucht', 'bludgeoning'],
  cold: ['kälte', 'cold'],
  fire: ['feuer', 'fire'],
  force: ['energie', 'force'],
  lightning: ['blitz', 'elektrizität', 'lightning'],
  necrotic: ['nekrotisch', 'necrotic'],
  piercing: ['stich', 'piercing'],
  poison: ['gift', 'poison'],
  psychic: ['psychisch', 'psychic'],
  radiant: ['gleißend', 'strahlend', 'radiant'],
  slashing: ['hieb', 'slashing'],
  thunder: ['schall', 'donner', 'thunder'],
};

/** Ganzes Wort (auch „Feuerschaden“, „nekrotischen“), aber nicht „Feuerball“ oder „Giftbiss“. */
const TYPE_RE = new RegExp(
  `(?<![\\p{L}])(${Object.values(WORDS).flat().join('|')})(schaden|en|er|es|e|em)?(?![\\p{L}])`,
  'giu',
);
const BY_WORD = new Map<string, DamageType>(
  (Object.entries(WORDS) as [DamageType, readonly string[]][]).flatMap(([type, words]) =>
    words.map((w) => [w, type] as const),
  ),
);

/** Alle genannten Schadensarten eines Textes in Reihenfolge, ohne Doppel. */
export function parseDamageTypes(text: string): DamageType[] {
  const out: DamageType[] = [];
  for (const m of text.matchAll(TYPE_RE)) {
    const type = BY_WORD.get(m[1]!.toLowerCase());
    if (type && !out.includes(type)) out.push(type);
  }
  return out;
}

/** Würfelangabe im Regeltext („1W6+2“, „2d8“). */
const DICE_RE = /(?<![\p{L}])\d*[wd]\d+/iu;

/**
 * Schadensart eines Angriffs/Zaubers aus dem Regeltext: die erste nach dem ersten Würfel
 * („5 (1W6+2) Hieb“, „3W6 Feuer“), sonst die erste überhaupt; keine → undefined.
 */
export function parseDamageType(text: string): DamageType | undefined {
  const dice = DICE_RE.exec(text);
  const after = dice ? parseDamageTypes(text.slice(dice.index))[0] : undefined;
  return after ?? parseDamageTypes(text)[0];
}

/** Abwehr laut Bogenwerten; Immunität schlägt alles, Resistenz und Verwundbarkeit heben sich auf. */
export function damageDefense(
  values: Readonly<Record<string, unknown>>,
  type: DamageType,
): Defense | null {
  const has = (d: Defense) => {
    const raw = values[DEFENSE_FIELDS[d]];
    return typeof raw === 'string' && parseDamageTypes(raw).includes(type);
  };
  if (has('immune')) return 'immune';
  const resist = has('resist') || rageResists(values, type);
  const vulnerable = has('vulnerable');
  if (resist === vulnerable) return null;
  return resist ? 'resist' : 'vulnerable';
}

/** Schaden nach Abwehr: halb (abgerundet), 0 oder doppelt. */
export function applyDefense(amount: number, defense: Defense | null | undefined): number {
  const n = Math.max(0, Math.trunc(amount));
  if (defense === 'immune') return 0;
  if (defense === 'resist') return Math.floor(n / 2);
  if (defense === 'vulnerable') return n * 2;
  return n;
}
