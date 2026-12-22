import { useEffect, useRef } from 'react';
import { useGame, type SidebarTab } from './store';

/** Hervorhebung nach dem Sprung (siehe `.revealed` in styles.css). */
const HIGHLIGHT_MS = 1800;

/** Reiter: Suchtreffer aufschlagen, sobald einer für ihn ansteht. */
export function useReveal(tab: SidebarTab, onReveal: (id: string) => void): void {
  const reveal = useGame((s) => (s.reveal?.tab === tab ? s.reveal : null));
  const handler = useRef(onReveal);
  handler.current = onReveal;
  useEffect(() => {
    if (!reveal) return;
    handler.current(reveal.id);
    useGame.getState().clearReveal();
  }, [reveal]);
}

/** Eintrag mit `data-item-id` ins Bild holen: Ordner aufklappen, hinrollen, kurz hervorheben. */
export function scrollToItem(id: string): void {
  // Nach dem nächsten Rendern: Filter und Reiterwechsel sind dann angekommen.
  requestAnimationFrame(() => {
    const el = document.querySelector<HTMLElement>(`[data-item-id="${CSS.escape(id)}"]`);
    if (!el) return;
    el.closest('details')?.setAttribute('open', '');
    el.scrollIntoView({ block: 'nearest' });
    el.tabIndex = -1;
    el.focus({ preventScroll: true });
    el.classList.add('revealed');
    setTimeout(() => el.classList.remove('revealed'), HIGHLIGHT_MS);
  });
}
