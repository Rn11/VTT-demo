import { create } from 'zustand';

const KEY = 'vtt.reduceMotion';

function initial(): boolean {
  try {
    const v = localStorage.getItem(KEY);
    if (v) return v === 'on';
  } catch {
    /* Speicher gesperrt: Systemeinstellung nehmen */
  }
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
}

/** CSS-Animationen hängen an dieser Klasse (siehe styles.css). */
function apply(reduced: boolean): void {
  document.documentElement.classList.toggle('reduce-motion', reduced);
}

/** Pro Gerät: Animationen und Effekte reduzieren (Barrierefreiheit, schwache Geräte). */
export const useMotion = create<{ reduced: boolean; toggle(): void }>((set, get) => ({
  reduced: initial(),
  toggle() {
    const reduced = !get().reduced;
    try {
      localStorage.setItem(KEY, reduced ? 'on' : 'off');
    } catch {
      /* gilt dann nur bis zum Neuladen */
    }
    apply(reduced);
    set({ reduced });
  },
}));

apply(useMotion.getState().reduced);

// Ohne eigene Wahl auf diesem Gerät folgt die Einstellung dem Betriebssystem.
window.matchMedia?.('(prefers-reduced-motion: reduce)').addEventListener?.('change', (e) => {
  try {
    if (localStorage.getItem(KEY)) return;
  } catch {
    /* Speicher gesperrt: dem System folgen */
  }
  apply(e.matches);
  useMotion.setState({ reduced: e.matches });
});
