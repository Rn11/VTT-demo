import type { Door, DoorKind, DoorSettings, Scene } from '@vtt/shared';
import { create } from 'zustand';
import { send } from './socket';
import { useGame } from './store';

interface DoorTool {
  /** Art und Schloss der nächsten Tür, die gezeichnet wird. */
  kind: DoorKind;
  locked: boolean;
  /** SG und Fenster-Schalter der nächsten Tür. */
  settings: DoorSettings;
  /** Spieler: Tür, an der es gerade versucht wird (Feld mit den Würfelknöpfen). */
  tryId: string | null;
  /** Angeklickte Tür: ihre Einstellungen stehen im Werkzeugfenster. */
  selectedId: string | null;
  set(
    patch: Partial<Pick<DoorTool, 'kind' | 'locked' | 'settings' | 'tryId' | 'selectedId'>>,
  ): void;
}

/** Vorgeschlagener SG (mittelschwer). */
const DEFAULT_DC = 15;

/** Tür-Werkzeug der SL (nur im Browser). */
export const useDoorTool = create<DoorTool>((set) => ({
  kind: 'door',
  locked: false,
  settings: { pickDc: DEFAULT_DC, forceDc: DEFAULT_DC, findDc: DEFAULT_DC, opens: false },
  tryId: null,
  selectedId: null,
  set: (patch) => set(patch),
}));

/** Nur, was zu Art und Schloss der neuen Tür passt. */
export function settingsFor(kind: DoorKind, locked: boolean, s: DoorSettings): DoorSettings {
  if (kind === 'window') return { opens: s.opens, forceDc: s.forceDc };
  return {
    ...(locked ? { pickDc: s.pickDc, forceDc: s.forceDc } : {}),
    ...(kind === 'secret' ? { findDc: s.findDc } : {}),
  };
}

/**
 * Klick auf einen Türgriff: Die SL deckt eine Geheimtür erst auf, sonst geht die Tür auf oder zu.
 * Weiß der Spieler, dass sie verschlossen ist, bekommt er die Würfelknöpfe.
 */
export function clickDoor(sceneId: Scene['id'], door: Door): void {
  if (useGame.getState().me?.role === 'player' && !door.open) {
    useDoorTool.getState().set({ tryId: door.id });
    if (door.ways) return;
  }
  if (door.kind === 'secret') send({ type: 'door.update', sceneId, id: door.id, kind: 'door' });
  else send({ type: 'door.toggle', sceneId, id: door.id, open: !door.open });
}
