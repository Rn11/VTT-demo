import { doorWall, type Door, type Wall } from './walls';

/**
 * Tür mit gültigem Zustand: Geheimtüren, verschlossene Türen und Fenster sind immer zu, Fenster
 * haben kein Schloss. Standardwerte fallen weg.
 */
export function normalizeDoor({ kind, locked, ...rest }: Door): Door {
  const special = kind && kind !== 'door' ? kind : null;
  const shut = locked === true && special !== 'window';
  return {
    ...rest,
    open: rest.open && !special && !shut,
    ...(special ? { kind: special } : {}),
    ...(shut ? { locked: true } : {}),
  };
}

/** Tür auf- oder zumachen. Öffnen schließt auf und deckt eine Geheimtür auf; Fenster bleiben zu. */
export function swingDoor(door: Door, open: boolean): Door {
  if (door.kind === 'window') return door;
  return open
    ? normalizeDoor({ ...door, open, kind: 'door', locked: false })
    : normalizeDoor({ ...door, open });
}

const byPosition = (a: Wall, b: Wall): number =>
  a[0] - b[0] || a[1] - b[1] || a[2] - b[2] || a[3] - b[3];

/**
 * Wände für Spieler: Geheimtüren stehen als gewöhnliche Wandstücke dazwischen. Immer nach Lage
 * sortiert, damit auch die Reihenfolge keine Geheimtür verrät.
 */
export const playerWalls = (walls: readonly Wall[], doors: readonly Door[]): Wall[] =>
  [...walls, ...doors.filter((d) => d.kind === 'secret').map(doorWall)].sort(byPosition);

/** Türen für Spieler: ohne Geheimtüren, und ob abgeschlossen ist, merkt man erst beim Öffnen. */
export const playerDoors = (doors: readonly Door[]): Door[] =>
  doors.filter((d) => d.kind !== 'secret').map(({ locked: _locked, ...door }) => door);
