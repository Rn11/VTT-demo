import { heightCells } from './height';
import { applyAdvantage, type Advantage } from './dice';
import type { Condition } from './types';
import type { AttackKind } from './range';

/**
 * Vorteil/Nachteil aus Zuständen (D&D 5e). Der Server würfelt Angriffe; er liest die Zustände
 * von Angreifer und Ziel und baut den W20 passend um. Manuell gewählter Vorteil zählt mit.
 */

/** Woher kommt Vorteil oder Nachteil? Zustand am Angreifer oder am Ziel. */
export interface ConditionSource {
  condition: Condition;
  side: 'attacker' | 'target';
  effect: 'advantage' | 'disadvantage';
}

/**
 * Lage statt Zustand: lange Reichweite, Feind daneben, Ziel weicht aus, Hilfe eines Verbündeten,
 * Ziel bzw. Angreifer nicht zu sehen (Dunkelheit, Wand), Erschöpfung ab Stufe 3, Tollkühner Angriff
 * des Angreifers bzw. des Ziels, Folgen früherer Treffer (combat-marks.ts),
 * Rudeltaktik, Empfindlichkeit gegen Sonnenlicht (traits.ts), eigene Effekte (effects.ts).
 */
export interface SituationSource {
  reason:
    | 'longRange'
    | 'enemyClose'
    | 'dodge'
    | 'help'
    | 'unseenTarget'
    | 'unseenAttacker'
    | 'exhaustion'
    | 'protection'
    | 'reckless'
    | 'recklessTarget'
    | 'sapped'
    | 'vexed'
    | 'shaken'
    | 'lance'
    | 'packTactics'
    | 'sunlight'
    | 'effect';
  effect: 'advantage' | 'disadvantage';
  /** Aus einem verdeckten Effekt oder dem Merkmal eines Gegners: nur die SL sieht den Grund. */
  secret?: true;
}

export type AdvantageSource = ConditionSource | SituationSource;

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
/** Unsichtbarer oder versteckter Angreifer: Vorteil. */
const ATTACKER_ADVANTAGE: readonly Condition[] = ['invisible', 'hidden'];
/** Angriffe gegen Ziele mit diesen Zuständen: Vorteil. */
const TARGET_ADVANTAGE: readonly Condition[] = [
  'blinded',
  'paralyzed',
  'restrained',
  'stunned',
  'unconscious',
];
/** Angriffe gegen unsichtbare oder versteckte Ziele: Nachteil. */
const TARGET_DISADVANTAGE: readonly Condition[] = ['invisible', 'hidden'];
/** Treffer aus nächster Nähe gegen solche Ziele sind immer kritisch. */
const AUTO_CRIT: readonly Condition[] = ['paralyzed', 'unconscious'];

const src = (
  condition: Condition,
  side: ConditionSource['side'],
  effect: ConditionSource['effect'],
): ConditionSource => ({ condition, side, effect });

/** Liegendes Ziel: Nahkampf direkt daneben = Vorteil, Fernkampf bzw. Abstand = Nachteil. */
function proneEffect(
  close: boolean | null,
  kind: AttackKind | null,
): ConditionSource['effect'] | null {
  if (kind === 'ranged') return 'disadvantage';
  if (close === null) return null;
  return close ? 'advantage' : 'disadvantage';
}

/**
 * Gründe für Vorteil/Nachteil. `target` = Zustände des (einzigen) Ziels; `close` = Angreifer
 * steht direkt daneben (null = unbekannt); `kind` = Nah-/Fernkampf (null = unbekannt).
 */
export function conditionAdvantage(
  attacker: readonly Condition[],
  target: {
    conditions: readonly Condition[];
    close: boolean | null;
    kind?: AttackKind | null;
  } | null,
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
    const prone = c === 'prone' ? proneEffect(target.close, target.kind ?? null) : null;
    if (prone) out.push(src(c, 'target', prone));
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

const ADV_D20 = /(^|[+\-*(\s])2[dw]20((?:r\d+|!)*)k([hl])1(?![0-9])/i;

/** Manuell gewählter Modus im Ausdruck (`2d20kh1` = Vorteil, `2d20kl1` = Nachteil). */
export function expressionAdvantage(expression: string): Advantage {
  const m = ADV_D20.exec(expression);
  if (!m) return 'normal';
  return m[3]!.toLowerCase() === 'h' ? 'advantage' : 'disadvantage';
}

/** Ausdruck mit neuem Modus: vorhandenen Vorteil/Nachteil auf einen W20 zurückbauen, dann neu setzen. */
export function withAdvantage(expression: string, mode: Advantage): string {
  const base = expression.replace(
    ADV_D20,
    (_m, pre: string, rules: string) => `${pre}1d20${rules}`,
  );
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
  /** Höhe in Feldern (fehlt = am Boden). */
  elevation?: number;
}

/** Reicht ein Angriff über `cells` Felder von Figur zu Figur (mit einem halben Feld Spiel)? */
export function withinCells(a: Footprint, b: Footprint, cells: number, gridSize: number): boolean {
  const reach = ((a.size + b.size) / 2 + cells - 0.5) * gridSize;
  // Senkrecht ebenso: dasselbe Spiel über der unteren Figur.
  if (heightCells(a, b) > cells + 0.5) return false;
  return Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)) <= reach;
}

/** Stehen zwei Figuren direkt nebeneinander (Abstand der Ränder höchstens ein halbes Feld)? */
export const adjacent = (a: Footprint, b: Footprint, gridSize: number): boolean =>
  withinCells(a, b, 1, gridSize);
