import { applyAdvantage, type Advantage } from './dice';
import type { Condition } from './types';

/**
 * Vorteil/Nachteil aus Zuständen (D&D 5e). Der Server würfelt Angriffe; er liest die Zustände
 * von Angreifer und Ziel und baut den W20 passend um. Manuell gewählter Vorteil zählt mit.
 */

/** Woher kommt Vorteil oder Nachteil? Zustand am Angreifer oder am Ziel. */
export interface AdvantageSource {
  condition: Condition;
  side: 'attacker' | 'target';
  effect: 'advantage' | 'disadvantage';
}

/** Ergebnis für das Protokoll: wirksamer Modus samt Gründen. */
export interface AttackAdvantage {
  mode: Advantage;
  sources: AdvantageSource[];
}

/** Angreifer mit diesen Zuständen würfelt mit Nachteil. */
const ATTACKER_DISADVANTAGE: readonly Condition[] = [
  'blinded',
  'frightened',
  'poisoned',
  'prone',
  'restrained',
];
/** Unsichtbarer Angreifer: Vorteil. */
const ATTACKER_ADVANTAGE: readonly Condition[] = ['invisible'];
/** Angriffe gegen Ziele mit diesen Zuständen: Vorteil. */
const TARGET_ADVANTAGE: readonly Condition[] = [
  'blinded',
  'paralyzed',
  'restrained',
  'stunned',
  'unconscious',
];
/** Angriffe gegen unsichtbare Ziele: Nachteil. */
const TARGET_DISADVANTAGE: readonly Condition[] = ['invisible'];
/** Treffer aus nächster Nähe gegen solche Ziele sind immer kritisch. */
const AUTO_CRIT: readonly Condition[] = ['paralyzed', 'unconscious'];

const src = (
  condition: Condition,
  side: AdvantageSource['side'],
  effect: AdvantageSource['effect'],
): AdvantageSource => ({ condition, side, effect });

/**
 * Gründe für Vorteil/Nachteil. `target` = Zustände des (einzigen) Ziels; `close` = Angreifer
 * steht direkt daneben (null = unbekannt). Liegendes Ziel: Vorteil aus nächster Nähe, sonst Nachteil.
 */
export function conditionAdvantage(
  attacker: readonly Condition[],
  target: { conditions: readonly Condition[]; close: boolean | null } | null,
): AdvantageSource[] {
  const out: AdvantageSource[] = [];
  for (const c of attacker) {
    if (ATTACKER_DISADVANTAGE.includes(c)) out.push(src(c, 'attacker', 'disadvantage'));
    if (ATTACKER_ADVANTAGE.includes(c)) out.push(src(c, 'attacker', 'advantage'));
  }
  if (!target) return out;
  for (const c of target.conditions) {
    if (TARGET_ADVANTAGE.includes(c)) out.push(src(c, 'target', 'advantage'));
    if (TARGET_DISADVANTAGE.includes(c)) out.push(src(c, 'target', 'disadvantage'));
    if (c === 'prone' && target.close !== null)
      out.push(src(c, 'target', target.close ? 'advantage' : 'disadvantage'));
  }
  return out;
}

/** Vorteil und Nachteil heben sich auf, egal wie viele Gründe es jeweils gibt. */
export function combineAdvantage(
  manual: Advantage,
  sources: readonly AdvantageSource[],
): Advantage {
  const adv = manual === 'advantage' || sources.some((s) => s.effect === 'advantage');
  const dis = manual === 'disadvantage' || sources.some((s) => s.effect === 'disadvantage');
  if (adv === dis) return 'normal';
  return adv ? 'advantage' : 'disadvantage';
}

const ADV_D20 = /(^|[+\-\s])2[dw]20k([hl])1(?![0-9])/i;

/** Manuell gewählter Modus im Ausdruck (`2d20kh1` = Vorteil, `2d20kl1` = Nachteil). */
export function expressionAdvantage(expression: string): Advantage {
  const m = ADV_D20.exec(expression);
  if (!m) return 'normal';
  return m[2]!.toLowerCase() === 'h' ? 'advantage' : 'disadvantage';
}

/** Ausdruck mit neuem Modus: vorhandenen Vorteil/Nachteil auf einen W20 zurückbauen, dann neu setzen. */
export function withAdvantage(expression: string, mode: Advantage): string {
  const base = expression.replace(ADV_D20, (_m, pre: string) => `${pre}1d20`);
  return applyAdvantage(base, mode);
}

/** Treffer aus nächster Nähe gegen gelähmte oder bewusstlose Ziele ist kritisch. */
export function autoCrit(target: readonly Condition[], close: boolean | null): boolean {
  return close === true && target.some((c) => AUTO_CRIT.includes(c));
}

/** Größe einer Figur in Feldern samt Mittelpunkt (Kartenkoordinaten). */
export interface Footprint {
  x: number;
  y: number;
  size: number;
}

/** Stehen zwei Figuren direkt nebeneinander (Abstand der Ränder höchstens ein halbes Feld)? */
export function adjacent(a: Footprint, b: Footprint, gridSize: number): boolean {
  const reach = ((a.size + b.size) / 2 + 0.5) * gridSize;
  return Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)) <= reach;
}
