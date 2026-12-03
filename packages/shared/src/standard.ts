import type { Combat, Combatant } from './combat';
import type { Token } from './types';
import { SPEED_ZERO } from './movement';

/**
 * Standardaktionen (D&D 5e), je eine Aktion: Rückzug (keine Gelegenheitsangriffe bis Zugende),
 * Ausweichen (Angriffe gegen die Figur mit Nachteil, GE-Rettungswürfe mit Vorteil bis zum
 * nächsten eigenen Zug), Helfen (nächster Angriff eines Verbündeten auf das Ziel mit Vorteil),
 * Verstecken (Heimlichkeitswurf, Zustand „versteckt“: Vorteil auf den nächsten Angriff),
 * Bereithalten (Auslöser ansagen, später per Reaktion). Spurt: eigener Schalter (`combat.dash`).
 */
export const STANDARD_ACTIONS = ['disengage', 'dodge', 'help', 'hide', 'ready'] as const;
export type StandardAction = (typeof STANDARD_ACTIONS)[number];

/** Raffinierte Aktion (Schurke): Rückzug und Verstecken auch als Bonusaktion. */
export const CUNNING_ACTIONS: readonly StandardAction[] = ['disengage', 'hide'];
const CUNNING = /raffinierte aktion|cunning action/i;

/** Höchstlänge des Auslösers beim Bereithalten. */
export const MAX_TRIGGER = 120;

/** Kennt der Bogen die Raffinierte Aktion (Merkmale)? */
export function hasCunningAction(values: Readonly<Record<string, unknown>> | undefined): boolean {
  return CUNNING.test(String(values?.['features'] ?? ''));
}

/** Kampfeintrag einer Figur (direkt oder über denselben Bogen). */
export function combatantOfToken(
  combat: Combat,
  t: Pick<Token, 'id' | 'characterId'>,
): Combatant | undefined {
  return combat.combatants.find(
    (c) => c.tokenId === t.id || (t.characterId !== null && c.characterId === t.characterId),
  );
}

/** Weicht die Figur aus? Wirkt nicht, wenn sie handlungsunfähig ist oder sich nicht bewegen kann. */
export function dodging(
  combat: Combat,
  t: Pick<Token, 'id' | 'characterId' | 'conditions'>,
): boolean {
  if (!combat.active) return false;
  const c = combatantOfToken(combat, t);
  return !!c?.dodge && !t.conditions.some((x) => SPEED_ZERO.includes(x));
}

/** Kampfeinträge, die dem Angreifer gegen dieses Ziel helfen (nicht er selbst). */
export function helpersFor(
  combat: Combat,
  targetId: string,
  self: (c: Combatant) => boolean,
): Combatant[] {
  if (!combat.active) return [];
  return combat.combatants.filter((c) => c.help === targetId && !self(c));
}

/** Hilfe verbraucht: der erste Angriff hat sie genutzt. */
export function consumeHelp(combat: Combat, helperIds: readonly string[]): Combat {
  return {
    ...combat,
    combatants: combat.combatants.map((c) => {
      if (!helperIds.includes(c.id)) return c;
      const { help: _h, ...rest } = c;
      return rest;
    }),
  };
}

/** Zugende: Rückzug endet. */
export function endTurn(c: Combatant): Combatant {
  if (!c.disengage) return c;
  const { disengage: _d, ...rest } = c;
  return rest;
}
