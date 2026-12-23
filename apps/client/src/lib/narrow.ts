import { useSyncExternalStore } from 'react';

/** Handybreite; gleiche Grenze wie die Handy-Regeln in styles.css. */
const NARROW = '(max-width: 700px)';

const query = (): MediaQueryList | undefined => globalThis.matchMedia?.(NARROW);

function subscribe(onChange: () => void): () => void {
  const q = query();
  q?.addEventListener('change', onChange);
  return () => q?.removeEventListener('change', onChange);
}

export const isNarrow = (): boolean => query()?.matches ?? false;

/** Ist das Fenster gerade so schmal wie ein Handy? Folgt Drehen und Größenänderung. */
export function useNarrow(): boolean {
  return useSyncExternalStore(subscribe, isNarrow);
}
