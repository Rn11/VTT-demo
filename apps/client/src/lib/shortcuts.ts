/** Tastaturkürzel am Spieltisch. Buchstaben bleiben frei für Kartenwerkzeuge. */
export type Shortcut = { kind: 'tab'; index: number } | { kind: 'help' } | { kind: 'chat' };

export interface KeyInfo {
  key: string;
  ctrlKey: boolean;
  altKey: boolean;
  metaKey: boolean;
  /** Fokus liegt in einem Eingabefeld (dann keine Kürzel). */
  typing: boolean;
}

export function isTypingTarget(el: EventTarget | null): boolean {
  if (!el || !(el instanceof Element)) return false;
  return Boolean(
    el.closest('input, textarea, select, [contenteditable=""], [contenteditable="true"]'),
  );
}

export function shortcutFor(k: KeyInfo): Shortcut | null {
  if (k.typing || k.ctrlKey || k.altKey || k.metaKey) return null;
  if (/^[1-9]$/.test(k.key)) return { kind: 'tab', index: Number(k.key) - 1 };
  if (k.key === '?') return { kind: 'help' };
  if (k.key === '/') return { kind: 'chat' };
  return null;
}

/**
 * Umschalt+1 … Umschalt+0 = Platz 0–9 der Makroleiste. Nach Tastenlage (`code`), weil Umschalt+Ziffer
 * je nach Tastatur andere Zeichen liefert (deutsch „!“, „/“ …).
 */
export function macroSlotFor(
  k: Omit<KeyInfo, 'key'> & { code: string; shiftKey: boolean },
): number | null {
  if (k.typing || !k.shiftKey || k.ctrlKey || k.altKey || k.metaKey) return null;
  const digit = /^Digit(\d)$/.exec(k.code)?.[1];
  return digit === undefined ? null : (Number(digit) + 9) % 10;
}

/** Umschalt+Buchstabe = Kachel des Klangbretts mit dieser Taste. */
export function soundKeyFor(k: KeyInfo & { shiftKey: boolean }): string | null {
  if (k.typing || !k.shiftKey || k.ctrlKey || k.altKey || k.metaKey) return null;
  const key = k.key.toLowerCase();
  return /^[a-z]$/.test(key) ? key : null;
}

/** Strg+Z = rückgängig, Strg+Y bzw. Strg+Umschalt+Z = wiederholen (Cmd auf dem Mac). */
export function historyKeyFor(k: KeyInfo & { shiftKey: boolean }): 'undo' | 'redo' | null {
  if (k.typing || k.altKey || !(k.ctrlKey || k.metaKey)) return null;
  const key = k.key.toLowerCase();
  if (key === 'z') return k.shiftKey ? 'redo' : 'undo';
  if (key === 'y' && !k.shiftKey) return 'redo';
  return null;
}

/** Strg+K (Cmd+K) = Suche, auch aus einem Eingabefeld heraus. */
export const isSearchKey = (k: Omit<KeyInfo, 'typing'> & { shiftKey: boolean }): boolean =>
  (k.ctrlKey || k.metaKey) && !k.altKey && !k.shiftKey && k.key.toLowerCase() === 'k';

/** Pfeiltasten in einer Reiterleiste (WAI-ARIA Tabs): nächster Index oder null. */
export function nextTabIndex(key: string, current: number, count: number): number | null {
  if (count <= 0) return null;
  switch (key) {
    case 'ArrowRight':
    case 'ArrowDown':
      return (current + 1) % count;
    case 'ArrowLeft':
    case 'ArrowUp':
      return (current - 1 + count) % count;
    case 'Home':
      return 0;
    case 'End':
      return count - 1;
    default:
      return null;
  }
}
