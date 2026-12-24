import { withinCells, type Footprint } from './advantage';
import { hasD20 } from './attack';
import { DEFAULT_EDITION } from './edition';
import { unarmedRolls } from './monk';
import { MELEE_REACH, metersPerCell } from './range';
import type { Character, QuickRoll, Scene } from './types';
import { weaponQuickRolls } from './weapons';

/**
 * Nahkampfreichweite einer Figur (D&D 5e): Jeder Angriff bedroht für sich. Wer 3 m weit schlägt,
 * bekommt den Gelegenheitsangriff erst beim Verlassen der 3 m, nicht beim Schritt vom Nachbarfeld.
 */

type Sheet = Pick<Character, 'templateId' | 'values' | 'items' | 'quickRolls'>;

/** Nahkampfangriffe für einen Gelegenheitsangriff: Waffen und eigene Würfe, keine Zauber des Bogens. */
export function opportunityAttacks(c: Sheet): { label: string; reach: number }[] {
  const own = new Set(c.quickRolls.map((q) => q.label));
  // Name und Reichweite hängen nicht am Regelstand.
  const derived = [...weaponQuickRolls(c), ...unarmedRolls(DEFAULT_EDITION, c)].filter(
    (q) => !own.has(q.label),
  );
  return [...derived, ...c.quickRolls].flatMap((q: QuickRoll) =>
    q.range?.melee !== undefined && q.cost !== 'bonus' && hasD20(q.expression)
      ? [{ label: q.label, reach: q.range.melee }]
      : [],
  );
}

/** Verschiedene Nahkampfreichweiten des Bogens in Metern, kürzeste zuerst; leer = keine bekannt. */
export const meleeReaches = (c: Sheet): number[] =>
  [...new Set(opportunityAttacks(c).map((a) => a.reach))].sort((a, b) => a - b);

/** Reichweite in Feldern der Szene, mindestens das Nachbarfeld. */
export const reachCells = (
  reach: number,
  scene: Pick<Scene, 'gridDistance' | 'gridUnit'>,
): number => Math.max(1, Math.floor(reach / metersPerCell(scene) + 0.01));

/** Reicht `a` mit `reach` Metern an `b` heran? */
export const withinReach = (
  a: Footprint,
  b: Footprint,
  reach: number,
  scene: Pick<Scene, 'gridDistance' | 'gridUnit' | 'gridSize'>,
): boolean => withinCells(a, b, reachCells(reach, scene), scene.gridSize);

/** Reichweiten, mit denen eine Figur droht; ohne bekannten Nahkampfangriff das Nachbarfeld. */
export function threatReaches(c: Sheet | null | undefined): number[] {
  const known = c ? meleeReaches(c) : [];
  return known.length ? known : [MELEE_REACH];
}

const SEP = '|';
/** Verlassene Reichweiten im Protokolleintrag („1.5|3“). */
export const joinReaches = (reaches: readonly number[]): string => reaches.join(SEP);

/** Erster Angriff, dessen Reichweite verlassen wurde (alte Einträge ohne Angabe: irgendeiner). */
export function opportunityAttack(c: Sheet, left: string | undefined): string | undefined {
  const reaches = left?.split(SEP).map(Number);
  return opportunityAttacks(c).find((a) => !reaches || reaches.includes(a.reach))?.label;
}
