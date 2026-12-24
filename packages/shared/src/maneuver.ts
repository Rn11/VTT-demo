import { z } from 'zod';
import { handShape } from './hand-schema';
import type { Combat, Combatant, Hold } from './combat';
import { sheetCr } from './caster-features';
import { profBonus } from './levelup';
import { abilityModifier, fieldNumber } from './sheets';
import type { Character } from './types';

/**
 * Packen und Stoßen (D&D 5e): ersetzen je einen Angriff der Angriffsaktion. Vergleichende
 * Probe: Athletik des Angreifers gegen die bessere von Athletik/Akrobatik des Ziels;
 * Gleichstand = misslungen. Ziel höchstens eine Größenkategorie größer. Befreien kostet die
 * Aktion (Ziel gegen Athletik des Packenden), Loslassen ist frei.
 *
 * Regelstand 2024: Der Angreifer würfelt nicht. Das Ziel macht einen Rettungswurf auf Stärke oder
 * Geschicklichkeit gegen `maneuverDc`; Befreien ist eine Probe gegen denselben SG.
 */
export const MANEUVERS = ['grapple', 'shove', 'escape', 'release'] as const;
export type Maneuver = (typeof MANEUVERS)[number];

/** Stoßen: umwerfen (liegend) oder 1,5 m (ein Feld) wegstoßen. */
export const SHOVE_MODES = ['prone', 'push'] as const;
export type ShoveMode = (typeof SHOVE_MODES)[number];

const id = z.string().min(1).max(64);

/** Manöver der Figur am Zug; `release` auch außerhalb des eigenen Zugs. */
export const maneuverMessage = z.object({
  type: z.literal('combat.maneuver'),
  maneuver: z.enum(MANEUVERS),
  targetId: id.optional(),
  mode: z.enum(SHOVE_MODES).optional(),
  ...handShape,
});

/** Höchstzahl gleichzeitig gepackter Figuren je Teilnehmer. */
export const MAX_GRAPPLES = 4;

/**
 * Größenkategorie aus der Figurengröße in Feldern: ≤ ½ winzig, 1 klein/mittelgroß, 2 groß,
 * 3 riesig, ≥ 4 gigantisch. Klein und mittelgroß sind auf der Karte nicht unterscheidbar.
 */
export function sizeRank(cells: number): number {
  if (cells <= 0.5) return 0;
  if (cells < 2) return 2;
  if (cells < 3) return 3;
  if (cells < 4) return 4;
  return 5;
}

/** Darf ein Angreifer dieser Größe das Ziel packen bzw. stoßen (höchstens eine Kategorie größer)? */
export function sizeAllows(attackerCells: number, targetCells: number): boolean {
  return sizeRank(targetCells) <= sizeRank(attackerCells) + 1;
}

/** Regelstand 2024: SG gegen Packen und Stoßen, 8 + ST-Modifikator + Übungsbonus. */
export function maneuverDc(c: Pick<Character, 'values'> | null | undefined): number {
  const str = abilityModifier(fieldNumber(c?.values['str']) ?? 10);
  // Monsterbögen haben kein Übungsbonus-Feld: aus dem Herausforderungsgrad (sonst der kleinste).
  return 8 + str + (fieldNumber(c?.values['prof']) ?? profBonus(sheetCr(c) ?? 0));
}

/** Vergleichende Probe: Angreifer gewinnt nur mit höherem Ergebnis. */
export function contestWon(attacker: number, defender: number): boolean {
  return attacker > defender;
}

/** Packen halbiert die Bewegung, außer alle Gepackten sind mindestens zwei Kategorien kleiner. */
export function dragFactor(ownCells: number, targetCells: readonly number[]): number {
  if (!targetCells.length) return 1;
  const own = sizeRank(ownCells);
  return targetCells.every((c) => sizeRank(c) <= own - 2) ? 1 : 0.5;
}

type Point = { x: number; y: number };

/** Richtung (−1/0/1 je Achse) vom Angreifer zum Ziel, auf acht Richtungen gerundet. */
export function pushDirection(from: Point, to: Point): Point {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (dx === 0 && dy === 0) return { x: 1, y: 0 };
  const angle = Math.atan2(dy, dx);
  const step = Math.round(angle / (Math.PI / 4));
  const a = (step * Math.PI) / 4;
  return { x: Math.round(Math.cos(a)), y: Math.round(Math.sin(a)) };
}

/** Zielpunkt beim Wegstoßen: ein Feld weiter in Stoßrichtung. */
export function pushTarget(from: Point, to: Point, gridSize: number): Point {
  const d = pushDirection(from, to);
  return { x: to.x + d.x * gridSize, y: to.y + d.y * gridSize };
}

/** Teilnehmer, der die Figur gepackt hält. */
export function grapplerOf(combat: Combat, tokenId: string): Combatant | undefined {
  return combat.combatants.find((c) => c.grapples?.includes(tokenId));
}

/** Figur zur Liste der Gepackten hinzufügen (ohne Doppelte). */
export function addGrapple(
  combat: Combat,
  grapplerId: string,
  tokenId: string,
  hold?: Hold,
): Combat {
  return {
    ...combat,
    combatants: combat.combatants.map((c) =>
      c.id === grapplerId && !c.grapples?.includes(tokenId)
        ? {
            ...c,
            grapples: [...(c.grapples ?? []), tokenId],
            ...(hold ? { holds: { ...c.holds, [tokenId]: hold } } : {}),
          }
        : c,
    ),
  };
}

/** Figur aus allen Griffen lösen. */
export function releaseGrapple(combat: Combat, tokenId: string): Combat {
  if (!grapplerOf(combat, tokenId)) return combat;
  return {
    ...combat,
    combatants: combat.combatants.map((c) => {
      if (!c.grapples?.includes(tokenId)) return c;
      const grapples = c.grapples.filter((g) => g !== tokenId);
      const { grapples: _g, holds: old, ...rest } = c;
      const { [tokenId]: _gone, ...holds } = old ?? {};
      return {
        ...rest,
        ...(grapples.length ? { grapples } : {}),
        ...(Object.keys(holds).length ? { holds } : {}),
      };
    }),
  };
}
