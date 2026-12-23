import { create } from 'zustand';
import type { RideOptions } from './carry';

export type MapMenuAction =
  | 'edit'
  | 'hide'
  | 'show'
  | 'mount'
  | 'putOn'
  | 'carry'
  | 'dismount'
  | 'copy'
  | 'paste'
  | 'add'
  | 'remove'
  | 'conditions'
  | 'ping'
  | 'wind'
  | 'delete';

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
  /** Wer auf- oder absteigen kann (carry.ts). */
  ride: RideOptions;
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
  ride?: RideOptions;
  /** Liegen Wolken auf der Szene, die Wind auflösen kann? */
  hasClouds?: boolean;
}): MapMenuAction[] {
  const { tokenId, before, ride } = c;
  const actions: MapMenuAction[] = [];
  // Ändern und Löschen nur an der gedrückten Figur, nie an einer Auswahl anderswo.
  const mayEdit = c.isGm && tokenId !== null;
  if (mayEdit) actions.push('edit', c.allHidden ? 'show' : 'hide');
  if (ride?.mount.length) actions.push(c.isGm ? 'putOn' : 'mount');
  if (ride?.carryOn) actions.push('carry');
  if (ride?.dismount.length) actions.push('dismount');
  if (c.isGm && (tokenId || before.length)) actions.push('copy');
  if (c.isGm && c.hasCopied) actions.push('paste');
  if (tokenId && before.length) {
    if (!before.includes(tokenId)) actions.push('add');
    else if (before.length > 1) actions.push('remove');
  }
  if (c.hasConditions) actions.push('conditions');
  if (c.mayPing) actions.push('ping');
  if (c.isGm && c.hasClouds && !tokenId) actions.push('wind');
  if (mayEdit) actions.push('delete');
  return actions;
}

/** Auswahl bei offenem Menü: die Gruppe der gedrückten Figur (sie führt), sonst nur sie. */
export function menuSelection(tokenId: string | null, before: readonly string[]): string[] {
  if (!tokenId) return [...before];
  if (!before.includes(tokenId)) return [tokenId];
  return [...before.filter((id) => id !== tokenId), tokenId];
}
