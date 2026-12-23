import type { Combat, Combatant } from './combat';

/**
 * Zugreihenfolge mit Gruppen: gleichartige NSC (`Combatant.group`) würfeln einmal Initiative und
 * handeln in einem gemeinsamen Zug. `Combat.currentId` zeigt dann auf das gerade geführte Mitglied.
 */

type TurnState = Pick<Combat, 'round' | 'currentId'> & Partial<Pick<Combat, 'combatants'>>;

/** Wahlmöglichkeiten der Zug-Anzeige in Sekunden (0 = aus). */
export const TURN_TIMER_SECONDS = [0, 30, 60, 90, 120, 180, 300] as const;
export const MAX_TURN_SECONDS = 3600;

const unitKey = (c: Combatant): string => c.group ?? c.id;

/** Einheiten der Zugreihenfolge: Gruppen zusammen (Platz des ersten Mitglieds), sonst einzeln. */
export function turnUnits(list: readonly Combatant[]): Combatant[][] {
  const units = new Map<string, Combatant[]>();
  for (const c of list) units.set(unitKey(c), [...(units.get(unitKey(c)) ?? []), c]);
  return [...units.values()];
}

/** Ist der Teilnehmer (selbst oder mit seiner Gruppe) am Zug? */
export function isOnTurn(combat: Pick<Combat, 'currentId' | 'combatants'>, c: Combatant): boolean {
  if (combat.currentId === null) return false;
  if (c.id === combat.currentId) return true;
  return !!c.group && combat.combatants.find((x) => x.id === combat.currentId)?.group === c.group;
}

/** Alle Teilnehmer am Zug, das geführte Mitglied eingeschlossen. */
export function turnMembers(combat: Pick<Combat, 'currentId' | 'combatants'>): Combatant[] {
  return combat.combatants.filter((c) => isOnTurn(combat, c));
}

/** Kennung des laufenden Zugs, z. B. für Hinweise, die mit dem Zug verfallen; je Gruppe gleich. */
export function combatTurnKey(c: TurnState): string {
  const cur = c.combatants?.find((x) => x.id === c.currentId);
  return `${c.round}:${cur?.group ?? c.currentId ?? ''}`;
}

/** Teilnehmer entfernen; war er am Zug, übernimmt die eigene Gruppe, sonst der Nächste. */
export function withoutCombatant(combat: Combat, id: string): Combat {
  const idx = combat.combatants.findIndex((c) => c.id === id);
  if (idx < 0) return combat;
  const { group } = combat.combatants[idx]!;
  const combatants = combat.combatants.filter((c) => c.id !== id);
  if (combat.currentId !== id) return { ...combat, combatants };
  const mate = group ? combatants.find((c) => c.group === group) : undefined;
  const next = mate ?? combatants[idx] ?? combatants[0];
  return { ...combat, combatants, currentId: next?.id ?? null };
}

/** Hat der Teilnehmer in diesem Zug schon etwas getan (dann lässt er sich nicht mehr verschieben)? */
export const turnBegun = (c: Combatant): boolean =>
  !!(
    c.action ||
    c.attacks ||
    c.bonus ||
    c.moved ||
    c.rode ||
    c.dash ||
    c.disengage ||
    c.hasteAction
  );

/** Läuft ein verschobener Zug weiter? Dann ist sein Beginn (Effekte, Flächen, Fallen) schon vorbei. */
export const resumesTurn = (combat: Pick<Combat, 'currentId' | 'combatants'>): boolean =>
  turnMembers(combat).some((c) => c.delayed);
