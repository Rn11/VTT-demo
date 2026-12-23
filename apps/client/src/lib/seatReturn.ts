import type { Player } from '@vtt/shared';

/** Vorschlag für den Platz eines Rückkehrers: gleicher Name, Groß-/Kleinschreibung egal. */
export function seatFor(name: string, players: readonly Player[]): Player | undefined {
  const wanted = name.trim().toLowerCase();
  return players.find((p) => p.name.trim().toLowerCase() === wanted);
}
