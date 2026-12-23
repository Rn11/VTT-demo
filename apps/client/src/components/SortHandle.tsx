import { useEffect, useRef, type KeyboardEvent, type PointerEvent } from 'react';
import type { SortedKind } from '@vtt/shared';
import { send } from '../lib/socket';
import {
  dropTargetAt,
  scrollAtEdge,
  siblingIds,
  stepTarget,
  type DropTarget,
} from '../lib/sortDrag';
import { t } from '../i18n';

const SCROLL_MS = 30;
/** Erst ab dieser Strecke (px) wird gezogen: Ein bloßer Klick sortiert nicht um. */
const DRAG_START = 5;

interface Drag {
  pointerId: number;
  x: number;
  y: number;
  startX: number;
  startY: number;
  moving: boolean;
  target: DropTarget | null;
  timer: number;
}

interface SortHandleProps {
  kind: SortedKind;
  item: { id: string; name: string; folder?: string };
}

/** Griff zum Sortieren: ziehen (auch in andere Ordner) oder mit ↑/↓ verschieben (nur SL). */
export function SortHandle({ kind, item }: SortHandleProps) {
  const drag = useRef<Drag | null>(null);
  const handle = useRef<HTMLButtonElement>(null);

  const mark = (next: DropTarget | null) => {
    const d = drag.current;
    if (!d) return;
    d.target?.el.classList.remove(d.target.mark);
    next?.el.classList.add(next.mark);
    d.target = next;
  };
  const stop = () => {
    const d = drag.current;
    if (!d) return;
    mark(null);
    window.clearInterval(d.timer);
    handle.current?.closest('[data-sort-id]')?.classList.remove('sorting');
    drag.current = null;
  };
  // Zeile verschwindet beim Ziehen (gelöscht, Reiter gewechselt).
  const stopRef = useRef(stop);
  stopRef.current = stop;
  useEffect(() => () => stopRef.current(), []);

  const update = () => {
    const d = drag.current;
    if (d?.moving) mark(dropTargetAt(kind, item.id, d.x, d.y));
  };
  const start = (e: PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0 || drag.current) return;
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    const timer = window.setInterval(() => {
      if (!drag.current?.moving) return;
      scrollAtEdge(el, drag.current.y);
      update();
    }, SCROLL_MS);
    const { clientX: x, clientY: y } = e;
    drag.current = {
      pointerId: e.pointerId,
      x,
      y,
      startX: x,
      startY: y,
      moving: false,
      target: null,
      timer,
    };
  };
  const move = (e: PointerEvent) => {
    const d = drag.current;
    if (!d || d.pointerId !== e.pointerId) return;
    d.x = e.clientX;
    d.y = e.clientY;
    if (!d.moving && Math.hypot(d.x - d.startX, d.y - d.startY) >= DRAG_START) {
      d.moving = true;
      handle.current?.closest('[data-sort-id]')?.classList.add('sorting');
    }
    update();
  };
  const drop = (e: PointerEvent) => {
    if (drag.current?.pointerId !== e.pointerId) return;
    move(e);
    const target = drag.current.target;
    stop();
    if (!target) return;
    const { folder, before } = target;
    send({ type: 'folder.place', kind, id: item.id, folder, before });
  };
  const key = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === 'Escape' && drag.current) {
      e.stopPropagation();
      stop();
      return;
    }
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    e.preventDefault();
    const dir = e.key === 'ArrowUp' ? 'up' : 'down';
    const before = stepTarget(siblingIds(e.currentTarget), item.id, dir);
    if (before === undefined) return;
    send({ type: 'folder.place', kind, id: item.id, folder: item.folder ?? '', before });
  };

  return (
    <button
      ref={handle}
      type="button"
      className="icon sort-handle"
      aria-label={t('sortHandle', { name: item.name })}
      title={t('sortHandleHint')}
      onPointerDown={start}
      onPointerMove={move}
      onPointerUp={drop}
      onPointerCancel={stop}
      // Zeile wanderte während des Ziehens (zweite SL sortiert mit): sauber abbrechen.
      onLostPointerCapture={stop}
      onKeyDown={key}
      // Zeile darunter ist selbst anklickbar (Bogen öffnen).
      onClick={(e) => e.stopPropagation()}
    >
      ⠿
    </button>
  );
}
