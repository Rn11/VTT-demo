import type { PointerEvent as ReactPointerEvent } from 'react';
import { create } from 'zustand';
import type { Macro } from '@vtt/shared';
import { DRAG_THRESHOLD } from './compendiumDrag';
import { send } from './socket';

/**
 * Ziehen auf die Makroleiste mit Zeigerereignissen (wie compendiumDrag): von Schnellwürfen,
 * Bogenproben, Tabellen und Chat-Befehlen auf einen Platz oder innerhalb der Leiste (tauschen).
 */

interface MacroDragState {
  macro: Macro | null;
  x: number;
  y: number;
  /** Platz unter dem Zeiger. */
  over: number | null;
}

const IDLE: MacroDragState = { macro: null, x: 0, y: 0, over: null };
export const useMacroDrag = create<MacroDragState>(() => IDLE);

/** Attribut der Plätze in der Leiste. */
export const MACRO_SLOT_ATTR = 'data-macro-slot';

function slotAt(x: number, y: number): number | null {
  const raw = document
    .elementFromPoint(x, y)
    ?.closest(`[${MACRO_SLOT_ATTR}]`)
    ?.getAttribute(MACRO_SLOT_ATTR);
  return raw ? Number(raw) : null;
}

/** Klick nach dem Ziehen schlucken (Loslassen über dem Ausgangsknopf würde sonst würfeln). */
function swallowClick(): void {
  const stop = (e: MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
  };
  window.addEventListener('click', stop, { capture: true, once: true });
  setTimeout(() => window.removeEventListener('click', stop, true), 0);
}

/** Abgebrochen, Taste aber noch gedrückt: das spätere Loslassen darf nicht als Klick zählen. */
function swallowRelease(pointerId: number): void {
  const release = (e: PointerEvent) => {
    if (e.pointerId === pointerId) swallowClick();
    clear();
  };
  const clear = () => {
    window.removeEventListener('pointerup', release);
    window.removeEventListener('pointerdown', clear, true);
  };
  window.addEventListener('pointerup', release);
  window.addEventListener('pointerdown', clear, true);
}

function track(start: ReactPointerEvent, macro: Macro, from: number | null): void {
  const { pointerId, clientX, clientY } = start;
  let dragging = false;
  const move = (e: PointerEvent) => {
    if (e.pointerId !== pointerId) return;
    if (!dragging && Math.hypot(e.clientX - clientX, e.clientY - clientY) < DRAG_THRESHOLD) return;
    dragging = true;
    e.preventDefault();
    useMacroDrag.setState({
      macro,
      x: e.clientX,
      y: e.clientY,
      over: slotAt(e.clientX, e.clientY),
    });
  };
  const finish = (slot: number | null) => {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
    window.removeEventListener('pointercancel', cancel);
    window.removeEventListener('keydown', key);
    window.removeEventListener('blur', blur);
    if (!dragging) return;
    useMacroDrag.setState(IDLE);
    if (slot === null || slot === from) return;
    send(
      from === null ? { type: 'macro.set', slot, macro } : { type: 'macro.swap', from, to: slot },
    );
  };
  const up = (e: PointerEvent) => {
    if (e.pointerId !== pointerId) return;
    if (dragging) swallowClick();
    finish(slotAt(e.clientX, e.clientY));
  };
  const cancel = (e: PointerEvent) => {
    if (e.pointerId === pointerId) finish(null);
  };
  const abort = () => {
    if (dragging) swallowRelease(pointerId);
    finish(null);
  };
  const key = (e: KeyboardEvent) => {
    if (e.key === 'Escape') abort();
  };
  const blur = () => abort();
  window.addEventListener('pointermove', move, { passive: false });
  window.addEventListener('pointerup', up);
  window.addEventListener('pointercancel', cancel);
  window.addEventListener('keydown', key);
  window.addEventListener('blur', blur);
}

/**
 * Props für ein ziehbares Element. `make` liefert das Makro beim Drücken (null = nichts zu ziehen),
 * `from` = Platz der Leiste, aus dem gezogen wird.
 */
export function macroDragProps(make: () => Macro | null, from: number | null = null) {
  return {
    onPointerDown: (e: ReactPointerEvent) => {
      if (e.button !== 0) return;
      const macro = make();
      if (macro) track(e, macro, from);
    },
  };
}
