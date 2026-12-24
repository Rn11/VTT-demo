import { create } from 'zustand';
import type { CompendiumEntry } from '@vtt/shared';
import { useGame } from './store';
import { droppableCharacters, giveToCharacter, giveToToken, spawnMonster } from './compendium';
import { pageToMap, tokenAtPage } from '../components/MapView';

/**
 * Ziehen aus dem Kompendium mit Zeigerereignissen (Maus, Stift, Finger – HTML-Drag&Drop kann kein Touch).
 * Ziele: Bogen-Chip in der Ablageleiste, Figur mit Bogen auf der Karte, für Monster (SL) die Karte selbst.
 */

export type DropTarget =
  | { kind: 'character'; id: string; name: string }
  | { kind: 'token'; id: string; name: string }
  | { kind: 'map'; at: { x: number; y: number } };

interface DragState {
  entry: CompendiumEntry | null;
  x: number;
  y: number;
  target: DropTarget | null;
  /** Rückmeldung nach dem Ablegen („Heiltrank → Mira“). */
  done: string | null;
}

export const useCompendiumDrag = create<DragState>(() => ({
  entry: null,
  x: 0,
  y: 0,
  target: null,
  done: null,
}));

/** Mausweg in Pixeln, ab dem aus einem Klick ein Ziehen wird. */
export const DRAG_THRESHOLD = 6;
/** So lange bleibt die Rückmeldung stehen. */
const DONE_MS = 2500;

/** Attribut der Bogen-Chips in der Ablageleiste. */
export const DROP_CHARACTER_ATTR = 'data-drop-character';

/** Ablageziel unter einem Seitenpunkt (null = hier geht nichts). */
export function targetAt(entry: CompendiumEntry, x: number, y: number): DropTarget | null {
  const el = document.elementFromPoint(x, y);
  if (!el) return null;
  const st = useGame.getState();
  const allowed = new Map(droppableCharacters(st).map((c) => [c.id, c]));
  const chip = el.closest(`[${DROP_CHARACTER_ATTR}]`)?.getAttribute(DROP_CHARACTER_ATTR);
  if (chip) {
    const c = allowed.get(chip);
    return c && entry.kind !== 'monster' && !entry.build
      ? { kind: 'character', id: c.id, name: c.name }
      : null;
  }
  if (!el.closest('.map')) return null;
  if (entry.kind === 'monster') {
    const at = st.me?.role === 'gm' ? pageToMap(x, y) : null;
    return at ? { kind: 'map', at } : null;
  }
  const tokenId = tokenAtPage(x, y);
  const charId = tokenId ? st.tokens[tokenId]?.characterId : null;
  const c = charId ? allowed.get(charId) : undefined;
  return tokenId && c ? { kind: 'token', id: tokenId, name: c.name } : null;
}

/** Ablegen ausführen; liefert den Namen des Ziels für die Rückmeldung. */
function drop(entry: CompendiumEntry, target: DropTarget): void {
  if (target.kind === 'map') {
    void spawnMonster(entry, true, target.at);
    return;
  }
  if (target.kind === 'token') giveToToken(entry, target.id);
  else {
    const c = useGame.getState().characters[target.id];
    if (c) giveToCharacter(entry, c);
  }
}

let doneTimer: ReturnType<typeof setTimeout> | undefined;

/** Ziehen beginnen (nach Zeiger-Druck auf den Griff bzw. Mausweg über der Zeile). */
export function beginCompendiumDrag(
  entry: CompendiumEntry,
  start: { x: number; y: number; pointerId: number },
  doneText: (target: DropTarget) => string | null,
): void {
  if (useCompendiumDrag.getState().entry) return;
  useCompendiumDrag.setState({ entry, x: start.x, y: start.y, target: null, done: null });

  const move = (e: PointerEvent) => {
    if (e.pointerId !== start.pointerId) return;
    e.preventDefault();
    useCompendiumDrag.setState({
      x: e.clientX,
      y: e.clientY,
      target: targetAt(entry, e.clientX, e.clientY),
    });
  };
  const finish = (target: DropTarget | null) => {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
    window.removeEventListener('pointercancel', cancel);
    window.removeEventListener('keydown', key);
    window.removeEventListener('blur', blur);
    const done = target ? doneText(target) : null;
    // Zustand zuerst zurücksetzen: wirft das Ablegen, bleibt das Ziehen nicht hängen.
    useCompendiumDrag.setState({ entry: null, target: null, done });
    if (target) drop(entry, target);
    clearTimeout(doneTimer);
    if (done) doneTimer = setTimeout(() => useCompendiumDrag.setState({ done: null }), DONE_MS);
  };
  const up = (e: PointerEvent) => {
    if (e.pointerId === start.pointerId) finish(targetAt(entry, e.clientX, e.clientY));
  };
  const cancel = (e: PointerEvent) => {
    if (e.pointerId === start.pointerId) finish(null);
  };
  const key = (e: KeyboardEvent) => {
    if (e.key === 'Escape') finish(null);
  };
  const blur = () => finish(null);
  window.addEventListener('pointermove', move, { passive: false });
  window.addEventListener('blur', blur);
  window.addEventListener('pointerup', up);
  window.addEventListener('pointercancel', cancel);
  window.addEventListener('keydown', key);
}
