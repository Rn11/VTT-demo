import type { RollResult } from './dice';
import { abilityModifier, fieldBonus, getTemplate } from './sheets';
import type { Character } from './types';

/**
 * Zauber mit Rettungswurf (D&D 5e): Ziele würfeln W20 + Rettungswurfbonus gegen den SG.
 * Misslungen = voller Schaden, gelungen = halber (bzw. kein) Schaden.
 */

/** Attribute in Reihenfolge STR, GES, KON, INT, WEI, CHA. */
export const SAVE_ABILITIES = ['str', 'dex', 'con', 'int', 'wis', 'cha'] as const;
export type SaveAbility = (typeof SAVE_ABILITIES)[number];

/** Höchstzahl Ziele eines Zaubers. */
export const SAVE_MAX_TARGETS = 20;

/** Rettungswurf eines Zaubers/einer Fähigkeit; `dc` fehlt = SG vom Bogen. */
export interface SpellSave {
  ability: SaveAbility;
  half: boolean;
  dc?: number;
}

export type SaveOutcome = 'pending' | 'success' | 'fail';

export interface SaveTarget {
  tokenId: string;
  name: string;
  outcome: SaveOutcome;
  /** Rettungswurf (W20 + Bonus); null = noch offen bzw. für Spieler verdeckt. */
  roll: RollResult | null;
  /** Von der Spielleitung gewürfelt: Spieler sehen nur das Ergebnis. */
  byGm?: boolean;
  /** Ziel war für Spieler unsichtbar: nur die SL sieht diesen Eintrag. */
  secret?: boolean;
}

export interface SaveResult {
  dc: number;
  ability: SaveAbility;
  half: boolean;
  targets: SaveTarget[];
}

/** Vorlagen, deren Bögen Zauber-SG und Rettungswürfe kennen. */
export const SAVE_TEMPLATES: ReadonlySet<string> = new Set(['dnd5e']);

const DE_ABILITY: Record<string, SaveAbility> = {
  st: 'str',
  ge: 'dex',
  ko: 'con',
  in: 'int',
  we: 'wis',
  ch: 'cha',
};

/**
 * Rettungswurf aus einem Regeltext lesen („GE-Rettungswurf SG 14 … (halb bei Erfolg)“ bzw.
 * „Dexterity saving throw … DC 14 … half“); null = kein Rettungswurf.
 */
export function parseSave(text: string): SpellSave | null {
  const de = /\b(ST|GE|KO|IN|WE|CH)-Rettungswurf/.exec(text);
  const en = /\b(Str|Dex|Con|Int|Wis|Cha)[a-z]*\s+sav(?:ing throw|e)/i.exec(text);
  const ability = de
    ? DE_ABILITY[de[1]!.toLowerCase()]
    : en
      ? (en[1]!.toLowerCase() as SaveAbility)
      : undefined;
  if (!ability) return null;
  const dcMatch = /\b(?:SG|DC)\s*(\d{1,2})\b/.exec(text);
  const half = /halb|half/i.test(text);
  return dcMatch ? { ability, half, dc: Number(dcMatch[1]) } : { ability, half };
}

/** Schaden eines Ziels nach Rettungswurf; null = noch offen. */
export function saveDamage(total: number, half: boolean, outcome: SaveOutcome): number | null {
  if (outcome === 'pending') return null;
  if (outcome === 'fail') return Math.max(0, total);
  return half ? Math.floor(Math.max(0, total) / 2) : 0;
}

function num(v: unknown): number | null {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v) : NaN;
  return Number.isFinite(n) ? Math.trunc(n) : null;
}

const SAVE_FIELD: Record<SaveAbility, string> = {
  str: 'saveStr',
  dex: 'saveDex',
  con: 'saveCon',
  int: 'saveInt',
  wis: 'saveWis',
  cha: 'saveCha',
};

/** Rettungswurfbonus eines Bogens: Feld „Rettungswurf …“, sonst Attributsmodifikator, sonst 0. */
export function saveModifier(
  c: Pick<Character, 'templateId' | 'values'> | null,
  ability: SaveAbility,
): number {
  if (!c) return 0;
  const key = SAVE_FIELD[ability];
  const field = getTemplate(c.templateId)
    .sections.flatMap((s) => s.fields)
    .find((f) => f.key === key);
  if (field) return fieldBonus(field, c.values[key], c.values) ?? 0;
  const score = num(c.values[ability]);
  return score === null ? 0 : abilityModifier(score);
}

/** Zauber-SG eines Bogens: Feld `spellDc`, sonst 8 + Übung + bester Modifikator aus IN/WE/CH. */
export function spellDc(c: Pick<Character, 'values'>): number {
  const own = num(c.values['spellDc']);
  if (own !== null) return own;
  const best = Math.max(
    ...(['int', 'wis', 'cha'] as const).map((k) => abilityModifier(num(c.values[k]) ?? 10)),
  );
  return 8 + (num(c.values['prof']) ?? 0) + best;
}
