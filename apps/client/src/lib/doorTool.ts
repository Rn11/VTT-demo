import type { Door, DoorKind, Scene } from '@vtt/shared';
import { create } from 'zustand';
import { send } from './socket';

interface DoorTool {
  /** Art und Schloss der nächsten Tür, die gezeichnet wird. */
  kind: DoorKind;
  locked: boolean;
  /** Angeklickte Tür: ihre Einstellungen stehen im Werkzeugfenster. */
  selectedId: string | null;
  set(patch: Partial<Pick<DoorTool, 'kind' | 'locked' | 'selectedId'>>): void;
}

/** Tür-Werkzeug der SL (nur im Browser). */
export const useDoorTool = create<DoorTool>((set) => ({
  kind: 'door',
  locked: false,
  selectedId: null,
  set: (patch) => set(patch),
}));

/** Klick auf einen Türgriff: Die SL deckt eine Geheimtür erst auf, sonst geht die Tür auf oder zu. */
export function clickDoor(sceneId: Scene['id'], door: Door): void {
  if (door.kind === 'secret') send({ type: 'door.update', sceneId, id: door.id, kind: 'door' });
  else send({ type: 'door.toggle', sceneId, id: door.id, open: !door.open });
}
