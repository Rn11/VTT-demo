import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';

/** So nah am Ende (px) gilt eine Liste als „unten“. */
const NEAR_END = 40;

/**
 * Liste bleibt am Ende: bei neuen Einträgen und wenn der Platz schrumpft (Würfelfeld wächst).
 * Wer weiter oben liest, bleibt dort; `jump` holt ihn trotzdem ans Ende (eigener Eintrag).
 */
export function useStickToEnd(
  list: RefObject<HTMLElement | null>,
  entries: readonly { id: string }[],
  jump: boolean,
): void {
  const pinned = useRef(true);
  const lastId = useRef<string>(undefined);

  useLayoutEffect(() => {
    const el = list.current;
    if (!el) return;
    // Die Kennung zählt, nicht die Länge: Das Protokoll ist gedeckelt.
    const newest = entries.at(-1)?.id;
    const added = newest !== lastId.current;
    lastId.current = newest;
    if (added && jump) pinned.current = true;
    if (pinned.current) el.scrollTop = el.scrollHeight;
  }, [list, entries, jump]);

  useEffect(() => {
    const el = list.current;
    if (!el) return;
    const onScroll = () => {
      pinned.current = el.scrollHeight - el.scrollTop - el.clientHeight <= NEAR_END;
    };
    const resized = new ResizeObserver(() => {
      if (pinned.current) el.scrollTop = el.scrollHeight;
    });
    el.addEventListener('scroll', onScroll, { passive: true });
    resized.observe(el);
    return () => {
      el.removeEventListener('scroll', onScroll);
      resized.disconnect();
    };
  }, [list]);
}
