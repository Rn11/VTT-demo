import { isMb, mbAgilityPenalty, mbArmorTier, type MbPowerResult } from './mb-rules';
import { mbLoadPenalty } from './mb-load';
import { applyAdvantage, type Advantage, type RollResult } from './dice';
import { armorCheckDisadvantage } from './armor';
import { rageMode } from './rage';
import type { Edition } from './edition';
import { exhaustionLevel, exhaustionMode, exhaustionTerm, sheetRollKind } from './exhaustion';
import { magicValues } from './magic';
import { allowsTens, hasImprovement, withTens } from './percent';
import {
  OTHER_SKILLS,
  findSkillLine,
  isSkillLineKey,
  parseSkillLines,
  skillLineName,
} from './skill-lines';
import { fieldRollExpression, fieldRollTarget, getTemplate, type SheetField } from './sheets';
import type { DoorDeed } from './doors';
import type { AidKind } from './aid';
import type { StressKind } from './adapt';
import type { SanityApplied, SanityLoss } from './sanity';
import type { SpellCheck } from './sd-magic';
import type { Character } from './types';

/**
 * Proben anfordern: Die Spielleitung verlangt eine Probe (Fertigkeit, Attribut, Rettungswurf …)
 * von mehreren Charakteren. Jeder Besitzer würfelt per Knopf, der Server rechnet den Wert vom Bogen.
 * W20-Systeme: Erfolg bei Ergebnis ≥ SG. Prozentwürfe (CoC, Delta Green): Erfolg bei Ergebnis ≤ Wert.
 */

/** Höchstzahl Charaktere je Anforderung. */
export const CHECK_MAX_TARGETS = 20;
/** Höchster SG einer Probe. */
export const CHECK_MAX_DC = 40;

/** `rolled` = gewürfelt ohne SG (bzw. bei verdeckter Probe für Spieler ohne Ergebnis). */
export type CheckOutcome = 'pending' | 'success' | 'fail' | 'rolled';

export interface CheckTarget {
  characterId: string;
  name: string;
  outcome: CheckOutcome;
  /** Wurf; null = offen bzw. für Spieler verdeckt. */
  roll: RollResult | null;
  /** Zielwert eines Prozentwurfs (Erfolg bei Ergebnis ≤ Ziel). */
  target?: number;
  /** NSC-Bogen: nur die Spielleitung sieht diesen Eintrag. */
  secret?: boolean;
  /** Stabilitätswurf: gewürfelter Verlust, neue STA, Hinweise. */
  sanity?: SanityApplied;
}

export type WoundCheck = 'awake' | 'dying';

export interface CheckResult {
  /** Vorlage der Bögen und Feldschlüssel der Probe. */
  templateId: string;
  field: string;
  /** SG (nur W20-Proben); fehlt = ohne SG. */
  dc?: number;
  /** SG bleibt SL-Wissen (Spieler sehen nur Erfolg/Misserfolg). */
  dcHidden?: boolean;
  /** Verdeckte Probe: Spieler sehen weder Wurf noch Ergebnis, nur dass gewürfelt wurde. */
  blind?: boolean;
  /** Gruppenprobe (D&D 5e): Erfolg, wenn mindestens die Hälfte besteht. */
  group?: boolean;
  /** Bonus- (positiv) bzw. Strafwürfel (Call of Cthulhu). */
  tens?: number;
  /** Stabilitätswurf (CoC, Delta Green): Verlust bei Erfolg/Misserfolg. */
  sanity?: SanityLoss;
  /** Konstitution nach einer Wunde (CoC): bei Bewusstsein bleiben bzw. im Sterben durchhalten. */
  wound?: WoundCheck;
  /** Was die Stabilität erschüttert (Delta Green, adapt.ts); fehlt = Unnatürliches. */
  stress?: StressKind;
  /** Probe an Tür, Truhe oder Falle (doors.ts); beim Suchen heißt Erfolg „etwas gefunden“. */
  deed?: DoorDeed;
  /** Zauberprobe (Shadowdark): Zauber und Folgen. */
  spell?: SpellCheck;
  /** Schriftrolle zu hohen Grades (D&D 5e): Zauber, der gelesen wird. */
  scroll?: { name: string; level: number };
  /** Kraft aus einer Schriftrolle (Mörk Borg). */
  power?: MbPowerResult;
  /** Stabilisieren, Erste Hilfe, Medizin: Name des Verletzten. */
  aid?: string;
  /** Art der Hilfe (aid.ts); fehlt beim Stabilisieren in Shadowdark. */
  treat?: AidKind;
  targets: CheckTarget[];
}

/** Felder einer Vorlage, für die eine Probe angefordert werden kann (mit Würfelknopf). */
export function checkFields(templateId: string): SheetField[] {
  return getTemplate(templateId)
    .sections.flatMap((s) => s.fields)
    .filter((f) => !!f.roll);
}

/** Feld einer Probe, null = unbekannt bzw. ohne Würfelknopf. */
export function checkField(templateId: string, key: string): SheetField | null {
  return checkFields(templateId).find((f) => f.key === key) ?? null;
}

/** Name und Art einer Probe, auch für Zeilen aus „Weitere Fertigkeiten“; null = unbekannt. */
export function checkInfo(
  templateId: string,
  key: string,
): { label: string; percent: boolean } | null {
  if (isSkillLineKey(key))
    return hasImprovement(templateId) ? { label: skillLineName(key), percent: true } : null;
  const field = checkField(templateId, key);
  return field && { label: field.label, percent: !!field.under };
}

/** Ist die Probe ein Prozentwurf (Ergebnis ≤ Wert)? */
export const isPercentCheck = (templateId: string, key: string): boolean =>
  !!checkInfo(templateId, key)?.percent;

/** Kann dieser Bogen die Probe würfeln? Textzeilen hat nicht jeder. */
export const hasCheck = (c: Pick<Character, 'templateId' | 'values'>, key: string): boolean =>
  isSkillLineKey(key)
    ? hasImprovement(c.templateId) && !!findSkillLine(c, key)
    : !!checkField(c.templateId, key);

/** Zeilen aus „Weitere Fertigkeiten“ dieser Bögen, jede Fertigkeit einmal, nach Namen sortiert. */
export function sharedSkillLines(
  sheets: readonly Pick<Character, 'templateId' | 'values'>[],
): { key: string; name: string }[] {
  const all = sheets
    .filter((c) => hasImprovement(c.templateId))
    .flatMap((c) => parseSkillLines(c.values[OTHER_SKILLS]));
  const byKey = new Map(all.map(({ key, name }) => [key, { key, name }]));
  return [...byKey.values()].sort((a, b) => a.name.localeCompare(b.name));
}

export interface CheckRoll {
  expression: string;
  /** Zielwert eines Prozentwurfs, sonst null. */
  target: number | null;
}

/**
 * Würfelausdruck einer Probe aus dem Bogen, auch für Zeilen der „Weiteren Fertigkeiten“ (mit magischen Werten und Erschöpfung).
 * Vorteil/Nachteil wirkt nur auf W20-Würfe, `tens` nur auf Prozentwürfe (Call of Cthulhu). null = Feld gibt es in dieser Vorlage nicht.
 */
export function checkRoll(
  edition: Edition,
  c: Pick<Character, 'templateId' | 'values' | 'items'>,
  key: string,
  mode: Advantage = 'normal',
  tens = 0,
): CheckRoll | null {
  if (isSkillLineKey(key)) {
    const line = hasImprovement(c.templateId) ? findSkillLine(c, key) : undefined;
    if (!line) return null;
    const extra = allowsTens(c.templateId, key) ? tens : 0;
    return { expression: withTens('d100', extra), target: line.value };
  }
  const field = checkField(c.templateId, key);
  if (!field) return null;
  const values = magicValues(c);
  // Mörk Borg: Schwere Rüstung und Überlast erhöhen die DR; hier als Abzug vom Wurf.
  const stiff = isMb(c)
    ? (key === 'agility' ? mbAgilityPenalty(mbArmorTier(c)) : 0) +
      (key === 'agility' || key === 'strength' ? mbLoadPenalty(c) : 0)
    : 0;
  const plain = fieldRollExpression(field, values[key], values) ?? field.roll!;
  const base = stiff ? `${plain}-${stiff}` : plain;
  const target = fieldRollTarget(field, values[key]);
  if (target !== null)
    return { expression: withTens(base, allowsTens(c.templateId, key) ? tens : 0), target };
  const kind = sheetRollKind(field);
  // Kein W20 (z. B. Mörk Borg W20+Wert zählt, freie Würfel nicht): Ausdruck bleibt.
  if (!kind) return { expression: base, target: null };
  // Rüstung mit Heimlichkeits-/Schwimm-Nachteil wirkt wie Erschöpfung (hebt Vorteil auf).
  const armorDis = armorCheckDisadvantage(c, key);
  const level = exhaustionLevel(values);
  const effective = exhaustionMode(edition, rageMode(mode, values, key), level, kind, armorDis);
  return {
    expression: applyAdvantage(base, effective) + exhaustionTerm(edition, level),
    target: null,
  };
}

/** Ergebnis eines Wurfs gegen SG bzw. Prozentziel. */
export function checkOutcome(
  total: number,
  dc: number | undefined,
  target: number | null,
): CheckOutcome {
  if (target !== null) return total <= target ? 'success' : 'fail';
  if (dc === undefined) return 'rolled';
  return total >= dc ? 'success' : 'fail';
}

export interface GroupOutcome {
  successes: number;
  total: number;
  /** null = noch offen oder ohne SG. */
  success: boolean | null;
}

/** Gruppenprobe: bestanden, wenn mindestens die Hälfte der Teilnehmer Erfolg hat. */
export function groupOutcome(targets: readonly CheckTarget[]): GroupOutcome {
  const total = targets.length;
  const successes = targets.filter((x) => x.outcome === 'success').length;
  const decided = targets.every((x) => x.outcome === 'success' || x.outcome === 'fail');
  return { successes, total, success: decided && total > 0 ? successes * 2 >= total : null };
}
