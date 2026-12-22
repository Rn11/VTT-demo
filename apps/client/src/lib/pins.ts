import { useGame } from './store';

/** Handout im Reiter aufschlagen. */
export function openHandout(id: string): void {
  useGame.getState().revealItem({ tab: 'handouts', id });
}

/** Nadel angeklickt: Spieler landen ohne eigenen Pin-Text direkt im Handout, sonst in der Notiz. */
export function openPin(sceneId: string, id: string): void {
  const st = useGame.getState();
  const pin = st.scenes[sceneId]?.pins.find((p) => p.id === id);
  if (!pin) return;
  const direct = st.me?.role !== 'gm' && !pin.text && pin.handoutId && st.handouts[pin.handoutId];
  if (!direct) return st.openPin({ id });
  st.openPin(null);
  openHandout(direct.id);
}
