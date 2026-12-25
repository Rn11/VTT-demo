import type { Db } from './db';
import { loadAdventureData } from './repo';
import type { Rooms } from './rooms';
import { buildSnapshot } from './visibility';

/** Listen des Gesamtzustands, deren Länge der Zustandsbericht zählt. */
const COUNTED = [
  'players',
  'scenes',
  'tokens',
  'handouts',
  'notes',
  'characters',
  'assets',
  'rollTables',
  'drawings',
  'clocks',
  'decks',
  'journal',
  'lore',
  'houseRules',
  'compendium',
  'messages',
] as const;

/**
 * Zustandsbericht eines Abenteuers für Entwickler und automatische Tests (nur `VTT_DEBUG`).
 * Sicht der Spielleitung: nur für die SL des Abenteuers abrufbar, verrät Spielern also nichts.
 */
export function debugState(db: Db, rooms: Rooms, adventureId: string) {
  const data = loadAdventureData(db, adventureId);
  if (!data) return null;
  const gmView = buildSnapshot(
    data,
    { role: 'gm', gmId: data.adventure.gmId, name: '' },
    rooms.online(adventureId),
    Date.now(),
  );
  const counts = Object.fromEntries(COUNTED.map((k) => [k, gmView[k].length]));
  return {
    adventureId,
    name: gmView.adventure.name,
    activeSceneId: gmView.adventure.activeSceneId,
    online: gmView.online,
    connections: rooms
      .connections(adventureId)
      .map((c) => ({ role: c.viewer.role, name: c.viewer.name })),
    counts,
    combat: { active: gmView.combat.active, round: gmView.combat.round },
  };
}

/** Prozessdaten für den Zustandsbericht. */
export const processInfo = () => ({
  uptimeS: Math.round(process.uptime()),
  rssMb: Math.round(process.memoryUsage().rss / 2 ** 20),
  node: process.version,
});
