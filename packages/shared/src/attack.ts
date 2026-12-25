import { formatTerm, parseDice, singleDie, type RolledDiceTerm, type RollResult } from './dice';
import { parseSave, saveEffectOf, type SaveAbility, type SaveEffect } from './save';
import type { AttackAdvantage } from './advantage';
import type { QuickRoll } from './types';
import type { AttackKind } from './range';
import type { AttackDuel } from './percentDuel';
import type { MbAttack } from './mb-attack';
import type { AttackExtra, AttackFeatures } from './class-features';
import type { Graze } from './weapon-mastery';
import type { MobTag } from './mob';
import type { DamageCut } from './reaction-features';
import { parseDamageTypes, type DamageType, type Defense } from './damage';

/** Ergebnis eines Angriffswurfs gegen ein Ziel. `unknown` = Ziel ohne Rüstungsklasse. */
export type AttackOutcome = 'crit' | 'hit' | 'miss' | 'unknown';

/** Höchstzahl Ziele eines Angriffswurfs. */
export const ATTACK_MAX_TARGETS = 10;

export interface AttackTarget {
  tokenId: string;
  name: string;
  /** Rüstungsklasse des Ziels; Spieler sehen immer null. */
  ac: number | null;
  outcome: AttackOutcome;
  /** Ziel war für Spieler unsichtbar (verborgen/im Nebel): nur die SL sieht diesen Eintrag. */
  secret?: boolean;
  /** Abwehr des Ziels gegen die Schadensart (nur SL-Ansicht). */
  defense?: Defense;
  /** Deckung des Ziels (RK +2 bzw. +5, schon in `ac` eingerechnet). */
  cover?: 'half' | 'threeQuarters';
  /** Schild (Reaktionszauber) wirkte: RK +5, schon in `ac` eingerechnet. */
  shield?: boolean;
  /** Pariert: um so viel stieg die RK gegen diesen Angriff, schon in `ac` eingerechnet. */
  parried?: number;
  /** Reaktionen senkten den Schaden an diesem Ziel (reaction-features.ts, `targetParts`). */
  cut?: DamageCut;
  /** Spieler kennen den Namen nicht (nur Server und SL). */
  unknown?: boolean;
  /** Panzerung, vom Schaden abzuziehen (nur SL-Ansicht). */
  armor?: number;
}

export interface AttackResult {
  targets: AttackTarget[];
  /** Schadenswurf (nur bei mindestens einem Treffer); bei Krit mit doppelten Würfeln. */
  damage: RollResult | null;
  crit: boolean;
  /** Schadensart des Schadenswurfs. */
  damageType?: DamageType;
  /** Vorteil/Nachteil aus Zuständen (nur wenn es Gründe gab). */
  advantage?: AttackAdvantage;
  /** Nah- oder Fernkampf (nur mit bekannter Reichweite und Figuren auf der Karte). */
  kind?: AttackKind;
  /** Prozentangriff (Call of Cthulhu, Delta Green), siehe percentDuel.ts. */
  duel?: AttackDuel;
  /** Angriff in Mörk Borg, siehe mb-attack.ts. */
  mb?: MbAttack;
  /** Hinterhältiger Angriff, Niederstrecken: was noch möglich ist (nur Angreifer und SL) … */
  features?: AttackFeatures;
  /** … und was eingesetzt wurde. */
  extras?: AttackExtra[];
  /** Streifen (Waffenbeherrschung): Schaden trotz Fehlschlag. */
  graze?: Graze;
  /** Angriff einer ganzen Gruppe, siehe mob.ts. */
  mob?: MobTag;
}

/** Trifft der Wurf? Natürliche 20 trifft immer kritisch, natürliche 1 nie. */
export function attackOutcome(total: number, nat: 20 | 1 | null, ac: number | null): AttackOutcome {
  if (nat === 20) return 'crit';
  if (nat === 1) return 'miss';
  if (ac === null) return 'unknown';
  return total >= ac ? 'hit' : 'miss';
}

/**
 * Gewürfelter W20 eines Angriffs: genau ein Würfelterm W20 mit genau einem gezählten Würfel
 * (auch Vorteil/Nachteil), sonst null. Ohne echten W20 gibt es keinen Vergleich mit der RK,
 * sonst ließe sich die RK mit festen Werten erfragen.
 */
export function attackD20(r: RollResult): number | null {
  const all = r.terms.filter((t): t is RolledDiceTerm => t.type === 'dice');
  // Genau ein W20; Zusatzwürfel (Segnen +1W4) stören nicht.
  const dice = all.filter((d) => d.sides === 20);
  if (dice.length !== 1) return null;
  // Erfolge zählen oder malnehmen (`d20*0+15`) löst das Ergebnis vom Wurf: ebenfalls kein Vergleich.
  const [d20] = dice;
  return d20!.success || d20!.factor !== undefined ? null : singleDie(d20!);
}

/** Ziele, auf die der Schaden wirkt. */
export function damagedTargets(a: AttackResult): AttackTarget[] {
  return a.targets.filter((x) => x.outcome !== 'miss');
}

/** Streifen gilt genau dann, wenn der Angriff verfehlt; nach jeder neuen Bewertung aufrufen. */
export function withGraze({ graze: _old, ...a }: AttackResult): AttackResult {
  const amount = a.features?.graze ?? 0;
  const missed = a.targets.length > 0 && a.targets.every((x) => x.outcome === 'miss');
  if (!missed || amount <= 0) return a;
  return { ...a, graze: { amount, ...(a.damageType ? { damageType: a.damageType } : {}) } };
}

/** Rüstungsklasse aus Bogenwerten (Feld `ac`), sonst null. */
export function acFromValues(values: Record<string, unknown>): number | null {
  const raw = values['ac'];
  const n = typeof raw === 'number' ? raw : typeof raw === 'string' ? parseInt(raw, 10) : NaN;
  return Number.isFinite(n) ? n : null;
}

/** Kritischer Treffer: alle Würfel doppelt (`1d8+3` → `2d8+3`). */
export function critExpression(input: string): string {
  return parseDice(input)
    .map((t, i) => {
      if (t.type === 'number') return formatTerm(t, i === 0);
      const keep = t.keep && { ...t.keep, count: t.keep.count * 2 };
      return formatTerm({ ...t, count: t.count * 2, keep }, i === 0);
    })
    .join('');
}

/** Kritischen Schaden zurückrechnen: alle Würfel halb (`2d8+3` → `1d8+3`). */
export function uncritExpression(input: string): string {
  return parseDice(input)
    .map((t, i) => {
      if (t.type === 'number' || t.count % 2) return formatTerm(t, i === 0);
      const keep = t.keep && { ...t.keep, count: Math.max(1, t.keep.count / 2) };
      return formatTerm({ ...t, count: t.count / 2, keep }, i === 0);
    })
    .join('');
}

/** Würfelt der Ausdruck einen W20 (Angriffswurf möglich)? */
export function hasD20(expression: string): boolean {
  return /(^|[^0-9])\d*[dw]20(?!\d)/i.test(expression);
}

/**
 * Schadenswurf zum Schnellwurf `i`: Monster-/Kreatur-Bögen legen Angriff und Schaden
 * als Paar an („Krummsäbel“, „Krummsäbel ⚔“). Nur für Würfe mit W20.
 */
export function pairedDamage(rolls: readonly QuickRoll[], i: number): string | undefined {
  const q = rolls[i];
  const next = rolls[i + 1];
  if (!q || !next || !hasD20(q.expression) || q.label.endsWith('⚔')) return undefined;
  return next.label.endsWith('⚔') ? next.expression : undefined;
}

/** Schadensart des „⚔“-Paars (bzw. des Angriffswurfs selbst). */
export function pairedDamageType(rolls: readonly QuickRoll[], i: number): DamageType | undefined {
  if (!pairedDamage(rolls, i)) return undefined;
  return rolls[i + 1]?.damageType ?? rolls[i]?.damageType;
}

/**
 * Zusatzwirkung eines Angriffs (Ghul-Klaue, Wolfsbiss, Giftbiss): Bei Treffer würfeln die
 * getroffenen Ziele einen Rettungswurf gegen `dc`; Misserfolg = Zustand und/oder Zusatzschaden.
 */
export interface AttackRider extends SaveEffect {
  ability: SaveAbility;
  dc: number;
  /** Zusatzschaden halb bei Erfolg (sonst keiner). */
  half: boolean;
  /** Zusatzschaden bei Misserfolg, z. B. „2d8“. */
  damage?: string;
  /** Schadensart des Zusatzschadens. */
  damageType?: DamageType;
}

/** Würfelausdruck in Klammern hinter dem Rettungswurf („… sonst 9 (2W8) Gift“). */
const RIDER_DAMAGE = /\((\d{1,2}[dW]\d{1,3}(?:\s*[+-]\s*\d{1,3})?)\)/;

/**
 * Zusatzwirkung aus dem Text eines Angriffs lesen: „KO-Rettungswurf SG 10 oder 1 Minute gelähmt
 * (Wiederholung am Zugende)“ bzw. „DC 11 Con save or 9 (2d8) poison (half on success)“.
 * null = kein Rettungswurf mit SG oder weder Zustand noch Zusatzschaden.
 */
export function parseRider(text: string): AttackRider | null {
  const s = parseSave(text);
  if (!s?.dc) return null;
  const at = Math.max(0, text.search(/Rettungswurf|\bsav(?:ing throw|e)\b/i));
  const dm = RIDER_DAMAGE.exec(text.slice(at));
  const damage = dm ? dm[1]!.replace(/W/g, 'd').replace(/\s/g, '') : undefined;
  if (!s.condition && !damage) return null;
  const damageType = dm ? parseDamageTypes(text.slice(at + dm.index))[0] : undefined;
  return {
    ability: s.ability,
    dc: s.dc,
    half: Boolean(damage) && s.half,
    ...(damage ? { damage } : {}),
    ...(damageType ? { damageType } : {}),
    ...saveEffectOf(s),
  };
}
