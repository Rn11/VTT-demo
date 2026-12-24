import type { Edition } from './edition';
import type { Advantage } from './dice';
import { checkField, checkRoll, type CheckRoll } from './check';
import { fieldNumber } from './sheets';
import type { Character } from './types';
import { doorWall, type Door, type DoorSettings, type DoorWay, type Wall } from './walls';

/**
 * Tür mit gültigem Zustand: Geheimtüren und verschlossene Türen sind immer zu, Fenster haben kein
 * Schloss, Aufgebrochenes steht offen. Standardwerte und Unpassendes fallen weg.
 */
export function normalizeDoor(door: Door): Door {
  const { id, x1, y1, x2, y2, top, pickDc, forceDc, findDc } = door;
  const special = door.kind && door.kind !== 'door' ? door.kind : null;
  const isWindow = special === 'window';
  const shut = door.locked === true && !isWindow;
  const open = door.open && special !== 'secret' && !shut;
  return {
    ...{ id, x1, y1, x2, y2, open },
    ...(top === undefined ? {} : { top }),
    ...(special ? { kind: special } : {}),
    ...(shut ? { locked: true } : {}),
    ...(shut && door.known && special !== 'secret' ? { known: true } : {}),
    ...(pickDc !== undefined && !isWindow ? { pickDc } : {}),
    ...(forceDc === undefined ? {} : { forceDc }),
    ...(findDc !== undefined && !isWindow ? { findDc } : {}),
    ...(isWindow && door.opens ? { opens: true } : {}),
    ...(open && door.broken ? { broken: true } : {}),
    // Neu verschlossen gilt der neue Stand.
    ...(door.relock && !shut && !isWindow ? { relock: true } : {}),
  };
}

/** Einstellungen der SL übernehmen; null löscht den SG, Fehlendes bleibt. */
export function withDoorSettings(door: Door, s: DoorSettings): Door {
  const dc = (next: number | null | undefined, old: number | undefined) =>
    next === undefined ? old : (next ?? undefined);
  return normalizeDoor({
    ...door,
    pickDc: dc(s.pickDc, door.pickDc),
    forceDc: dc(s.forceDc, door.forceDc),
    findDc: dc(s.findDc, door.findDc),
    opens: s.opens ?? door.opens,
  });
}

/** Tür auf- oder zumachen. Öffnen schließt auf und deckt eine Geheimtür auf. */
export function swingDoor(door: Door, open: boolean): Door {
  if (!open || door.kind === 'window') return normalizeDoor({ ...door, open });
  return normalizeDoor({ ...door, open, kind: 'door', locked: false });
}

/** Aufbrechen bzw. Einschlagen: steht offen und lässt sich nicht mehr schließen. */
export const breakDoor = (door: Door): Door =>
  normalizeDoor({ ...swingDoor(door, true), broken: true });

/** Was sich an einer verschlossenen Tür oder einem festen Fenster per Wurf versuchen lässt. */
export function doorWays(door: Door): DoorWay[] {
  const closed = door.kind === 'window' ? !door.open && !door.opens : door.locked === true;
  if (!closed) return [];
  return [
    ...(door.pickDc === undefined ? [] : (['pick'] as const)),
    ...(door.forceDc === undefined ? [] : (['force'] as const)),
  ];
}

const byPosition = (a: Wall, b: Wall): number =>
  a[0] - b[0] || a[1] - b[1] || a[2] - b[2] || a[3] - b[3];

/**
 * Wände für Spieler: Geheimtüren stehen als gewöhnliche Wandstücke dazwischen. Immer nach Lage
 * sortiert, damit auch die Reihenfolge keine Geheimtür verrät.
 */
export const playerWalls = (walls: readonly Wall[], doors: readonly Door[]): Wall[] =>
  [...walls, ...doors.filter((d) => d.kind === 'secret').map(doorWall)].sort(byPosition);

/**
 * Türen für Spieler: ohne Geheimtüren und SG. Dass abgeschlossen ist und was dagegen hilft, kommt
 * erst, wenn jemand daran gerüttelt hat; einem Fenster sieht man es an.
 */
export const playerDoors = (doors: readonly Door[]): Door[] =>
  doors
    .filter((d) => d.kind !== 'secret')
    .map((d) => {
      const { id, x1, y1, x2, y2, open, top, kind, opens, broken } = d;
      const known = d.kind === 'window' || (d.locked === true && d.known === true);
      const ways = known ? doorWays(d) : [];
      return {
        ...{ id, x1, y1, x2, y2, open },
        ...(top === undefined ? {} : { top }),
        ...(kind ? { kind } : {}),
        ...(opens ? { opens } : {}),
        ...(broken ? { broken } : {}),
        ...(known && d.locked ? { locked: true } : {}),
        ...(ways.length ? { ways } : {}),
      };
    });

/** Wofür an Türen, Truhen und Fallen gewürfelt wird. */
export type DoorDeed = DoorWay | 'search' | 'disarm';

/** Feld des Bogens je Vorlage; ohne passendes Feld zählt der bloße W20. */
const DEED_FIELDS: Record<string, Record<DoorDeed, string>> = {
  dnd5e: { pick: 'dex', force: 'str', search: 'perception', disarm: 'dex' },
  shadowdark: { pick: 'dex', force: 'str', search: 'wis', disarm: 'dex' },
  coc7: { pick: 'dex', force: 'str', search: 'spot', disarm: 'dex' },
  deltagreen: { pick: 'dex', force: 'str', search: 'search', disarm: 'dex' },
  morkborg: { pick: 'agility', force: 'strength', search: 'presence', disarm: 'agility' },
};

export const deedField = (templateId: string, deed: DoorDeed): string =>
  DEED_FIELDS[templateId]?.[deed] ?? '';

/** Geübt mit Diebeswerkzeug (D&D 5e, Feld „Übungen“)? */
const THIEVES_TOOLS = /diebeswerkzeug|thieves['’]? tools/i;

/** Wurf für die Tat: Wert vom Bogen, beim Knacken und Entschärfen mit Übungsbonus für Diebeswerkzeug. */
export function deedRoll(
  edition: Edition,
  c: Pick<Character, 'templateId' | 'values' | 'items'> | null,
  deed: DoorDeed,
  mode: Advantage = 'normal',
): CheckRoll {
  const plan = c && checkRoll(edition, c, deedField(c.templateId, deed), mode);
  if (!c || !plan) {
    const die = mode === 'normal' ? 'd20' : mode === 'advantage' ? '2d20kh1' : '2d20kl1';
    return { expression: die, target: null };
  }
  const trained =
    (deed === 'pick' || deed === 'disarm') &&
    c.templateId === 'dnd5e' &&
    THIEVES_TOOLS.test(String(c.values['skills'] ?? ''));
  const prof = trained ? (fieldNumber(c.values['prof']) ?? 0) : 0;
  return prof > 0 ? { ...plan, expression: `${plan.expression}+${prof}` } : plan;
}

/** Deutscher Name des gewürfelten Felds (leer = bloßer W20). */
export const deedLabel = (templateId: string, deed: DoorDeed): string =>
  checkField(templateId, deedField(templateId, deed))?.label ?? '';
