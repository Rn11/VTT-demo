import { useLayoutEffect, type RefObject } from 'react';

/**
 * Höhe eines Felds als CSS-Variable am umgebenden `host`: Andere Felder rücken mit (styles.css), auch
 * wenn der Inhalt umbricht. Ein offenes Formular liegt darüber und schiebt nichts weg.
 */
export function usePanelHeight(
  ref: RefObject<HTMLElement | null>,
  name: `--${string}`,
  host: '.map' | '.table-main',
  shown: boolean,
): void {
  useLayoutEffect(() => {
    const el = ref.current;
    const box = el?.closest<HTMLElement>(host);
    if (!shown || !el || !box) return;
    const observer = new ResizeObserver(() => {
      if (el.querySelector('form')) return;
      box.style.setProperty(name, `${el.offsetHeight}px`);
    });
    observer.observe(el);
    return () => {
      observer.disconnect();
      box.style.removeProperty(name);
    };
  }, [ref, name, host, shown]);
}
