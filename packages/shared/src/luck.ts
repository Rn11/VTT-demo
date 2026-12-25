import { attackD20 } from './attack';
import {
  formatTerm,
  rollDice,
  sumTerms,
  type RollResult,
  type RolledDiceTerm,
  type Rng,
} from './dice';
import { rulesOf, type Edition } from './edition';
import { fieldNumber } from './sheets';
import type { Character } from './types';

/**
 * Inspiration (D&D 5e) und Glücksmarke (Shadowdark): eine Marke je Charakter, die SL vergibt sie
 * (Omen in Mörk Borg sind eine Zahl und kommen durch Rast zurück),
 * der Spieler setzt sie nach einem eigenen W20-Wurf ein. Der Server würfelt den W20 neu.
 * Inspiration: das bessere Ergebnis zählt (wie Vorteil); Regelstand 2024: Heldische Inspiration würfelt
 * genau einen W20 neu, bei Vorteil oder Nachteil den niedrigeren, und das neue Ergebnis gilt. Glücksmarke, Omen: das neue Ergebnis gilt.
 */

/** Art der Marke, zugleich Schlüssel des Bogenfelds. */
export type LuckKind = 'inspiration' | 'luck' | 'omens';
/** Womit ein Wurf nachträglich geändert wurde: Marke, Würfel eines Barden (bardic.ts), Gabe (mb-gifts.ts) oder Zielsuchzauber. */
export type LuckUse = LuckKind | 'bardic' | 'gift' | 'seeking';

const LUCK_BY_TEMPLATE: Readonly<Record<string, LuckKind>> = {
  dnd5e: 'inspiration',
  shadowdark: 'luck',
  morkborg: 'omens',
};

/** Marke dieses Systems, null = kennt keine (z. B. ist „Glück“ in Call of Cthulhu ein Prozentwert). */
export const luckOf = (templateId: string): LuckKind | null => LUCK_BY_TEMPLATE[templateId] ?? null;

/** Hat der Charakter gerade eine Marke? */
export function holdsLuck(c: Pick<Character, 'templateId' | 'values'>): boolean {
  const kind = luckOf(c.templateId);
  if (kind === 'omens') return (fieldNumber(c.values[kind]) ?? 0) > 0;
  return kind !== null && c.values[kind] === true;
}

const d20Term = (roll: RollResult): RolledDiceTerm | undefined =>
  roll.terms.find((t): t is RolledDiceTerm => t.type === 'dice' && t.sides === 20);

/** Ein weiterer W20 desselben Wurfs: Halblingsglück (`r1`) gilt auch für ihn. */
function freshD20(old: RolledDiceTerm, rng: Rng): number {
  const value = rng(20);
  return old.reroll && value <= old.reroll ? rng(20) : value;
}

/** Welche Würfel der Wiederwurf braucht; null = kein wiederholbarer W20-Wurf. */
export function rerollExpression(
  edition: Edition,
  roll: RollResult,
  kind: LuckKind,
): string | null {
  const old = attackD20(roll) === null ? undefined : d20Term(roll);
  if (!old) return null;
  return kind === 'inspiration' && rulesOf(edition).inspiration === 'replace'
    ? `1d20${old.reroll ? `r${old.reroll}` : ''}`
    : formatTerm({ ...old, sign: 1 }, true);
}

/** W20 eines Wurfs neu würfeln (übrige Würfel bleiben); null = kein wiederholbarer W20-Wurf. */
export function rerollD20(
  edition: Edition,
  roll: RollResult,
  kind: LuckKind,
  rng: Rng,
  /** Augen des neuen Wurfs vom Tisch (echte Würfel). */
  own = false,
): RollResult | null {
  const expression = rerollExpression(edition, roll, kind);
  if (expression === null) return null;
  if (kind === 'inspiration' && rulesOf(edition).inspiration === 'replace')
    return replaceLowest(roll, rng, own);
  const old = d20Term(roll)!;
  const fresh = d20Term(rollDice(expression, rng))!;
  const useFresh = kind !== 'inspiration' || old.sign * fresh.subtotal > old.sign * old.subtotal;
  const rolls = useFresh
    ? [
        ...old.rolls.map((d) => ({ value: d.value, kept: false, rerolled: true as const })),
        ...fresh.rolls,
      ]
    : [...old.rolls, ...fresh.rolls.map((d) => ({ value: d.value, kept: false }))];
  const next: RolledDiceTerm = { ...old, rolls, subtotal: (useFresh ? fresh : old).subtotal };
  const terms = roll.terms.map((t) => (t === old ? next : t));
  // „Von Hand“ gilt nach dem W20, der jetzt zählt.
  const { hand, ...rest } = roll;
  const kept = (useFresh ? own : hand) ? { hand: true as const } : {};
  return { ...rest, ...kept, terms, total: sumTerms(terms), luck: kind };
}

/**
 * Einen W20 des Wurfs neu würfeln (den niedrigsten: das schadet bei Vorteil wie Nachteil nie mehr
 * als nötig); danach zählt wieder der höhere bzw. niedrigere.
 */
function replaceLowest(roll: RollResult, rng: Rng, thrown: boolean): RollResult {
  const old = roll.terms.find((t): t is RolledDiceTerm => t.type === 'dice' && t.sides === 20)!;
  const valid = old.rolls.map((d, i) => ({ ...d, i })).filter((d) => !d.rerolled);
  const lowest = valid.reduce((a, b) => (b.value < a.value ? b : a));
  const fresh = { value: freshD20(old, rng), i: old.rolls.length };
  const pool = [...valid.filter((d) => d.i !== lowest.i), fresh];
  const low = old.keep?.mode === 'low';
  const chosen = pool.reduce((a, b) => ((low ? b.value < a.value : b.value > a.value) ? b : a));
  const rolls = [
    ...old.rolls.map((d, i) => ({
      ...d,
      kept: i === chosen.i,
      ...(i === lowest.i ? { rerolled: true as const } : {}),
    })),
    { value: fresh.value, kept: fresh.i === chosen.i },
  ];
  const next: RolledDiceTerm = { ...old, rolls, subtotal: chosen.value };
  const terms = roll.terms.map((t) => (t === old ? next : t));
  const { hand, ...rest } = roll;
  const own = (chosen.i === fresh.i ? thrown : hand) ? { hand: true as const } : {};
  return { ...rest, ...own, terms, total: sumTerms(terms), luck: 'inspiration' };
}

/** Nachträglicher Nachteil (Kampfstil „Schutz“): mit Vorteil gilt der erste W20, sonst der niedrigere von zweien. */
export function imposeDisadvantage(roll: RollResult, rng: Rng): RollResult | null {
  if (attackD20(roll) === null) return null;
  const old = roll.terms.find((t): t is RolledDiceTerm => t.type === 'dice' && t.sides === 20)!;
  const advantage = old.keep?.mode === 'high' && old.rolls.length > 1;
  const dice = advantage ? old.rolls : [...old.rolls, { value: freshD20(old, rng), kept: false }];
  const pool = dice.map((d, i) => ({ value: d.value, i }));
  const valid = pool.filter(({ i }) => !dice[i]!.rerolled);
  const chosen = advantage ? valid[0]! : valid.reduce((a, b) => (b.value < a.value ? b : a));
  const next: RolledDiceTerm = {
    ...old,
    rolls: dice.map((d, i) => ({ ...d, kept: i === chosen.i })),
    subtotal: chosen.value,
  };
  const terms = roll.terms.map((t) => (t === old ? next : t));
  // Gilt jetzt der W20 des Servers, ist der Wurf nicht mehr von Hand.
  const { hand, ...rest } = roll;
  const own = hand && chosen.i < old.rolls.length ? { hand } : {};
  return { ...rest, ...own, terms, total: sumTerms(terms) };
}

/** Zielsuchzauber (Metamagie 2024): einen W20 neu, bei Vorteil oder Nachteil den niedrigeren. */
export function seekRoll(roll: RollResult, rng: Rng, own = false): RollResult | null {
  if (attackD20(roll) === null || !d20Term(roll)) return null;
  return { ...replaceLowest(roll, rng, own), luck: 'seeking' };
}
