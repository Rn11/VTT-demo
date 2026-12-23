import { create } from 'zustand';

export type MapMenuAction =
  'edit' | 'hide' | 'show' | 'copy' | 'paste' | 'add' | 'remove' | 'conditions' | 'ping' | 'delete';

export interface MapMenu {
  /** Stelle im Kartenfeld (Bildschirmpixel). */
  x: number;
  y: number;
  touch: boolean;
  /** Dieselbe Stelle auf der Karte. */
  at: { x: number; y: number };
  sceneId: string;
  tokenId: string | null;
  /** Auswahl vor dem Drücken. */
  before: readonly string[];
  actions: MapMenuAction[];
}

interface MapMenuState {
  menu: MapMenu | null;
  open(menu: MapMenu): void;
  close(): void;
}

/** Kontextmenü der Karte (langes Drücken oder Rechtsklick), nur im Browser. */
export const useMapMenu = create<MapMenuState>((set) => ({
  menu: null,
  open: (menu) => set({ menu }),
  close: () => set({ menu: null }),
}));

/** Welche Einträge passen? Leer = kein Menü. */
export function menuActions(c: {
  tokenId: string | null;
  before: readonly string[];
  isGm: boolean;
  hasCopied: boolean;
  mayPing: boolean;
  /** Hat die gedrückte Figur Zustände zum Erklären? */
  hasConditions: boolean;
  /** Sind alle Figuren, für die das Menü gilt, schon versteckt? */
  allHidden: boolean;
}): MapMenuAction[] {
  const { tokenId, before } = c;
  const actions: MapMenuAction[] = [];
  // Ändern und Löschen nur an der gedrückten Figur, nie an einer Auswahl anderswo.
  const mayEdit = c.isGm && tokenId !== null;
  if (mayEdit) actions.push('edit', c.allHidden ? 'show' : 'hide');
  if (c.isGm && (tokenId || before.length)) actions.push('copy');
  if (c.isGm && c.hasCopied) actions.push('paste');
  if (tokenId && before.length) {
    if (!before.includes(tokenId)) actions.push('add');
    else if (before.length > 1) actions.push('remove');
  }
  if (c.hasConditions) actions.push('conditions');
  if (c.mayPing) actions.push('ping');
  if (mayEdit) actions.push('delete');
  return actions;
}

/** Auswahl bei offenem Menü: die Gruppe der gedrückten Figur (sie führt), sonst nur sie. */
export function menuSelection(tokenId: string | null, before: readonly string[]): string[] {
  if (!tokenId) return [...before];
  if (!before.includes(tokenId)) return [tokenId];
  return [...before.filter((id) => id !== tokenId), tokenId];
}
