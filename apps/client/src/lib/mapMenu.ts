import type { Door } from '@vtt/shared';
import { create } from 'zustand';
import type { RideOptions } from './carry';
import {
  NO_THINGS,
  countThings,
  hasThing,
  onlyThing,
  type ThingRef,
  type Things,
} from './mapThings';

export type MapMenuAction =
  | 'edit'
  | 'doorOpen'
  | 'doorClose'
  | 'doorReveal'
  | 'hide'
  | 'show'
  | 'lightOn'
  | 'lightOff'
  | 'lock'
  | 'unlock'
  | 'look'
  | 'mount'
  | 'putOn'
  | 'carry'
  | 'dismount'
  | 'copy'
  | 'paste'
  | 'add'
  | 'remove'
  | 'introduce'
  | 'conditions'
  | 'shake'
  | 'ping'
  | 'wind'
  | 'delete';

/** Wofür die Einträge gelten; gedrückte Figur steht zuletzt (sie führt). */
export interface MenuTargets extends Things {
  readonly tokens: readonly string[];
}

export interface MapMenu {
  /** Stelle im Kartenfeld (Bildschirmpixel). */
  x: number;
  y: number;
  touch: boolean;
  /** Dieselbe Stelle auf der Karte. */
  at: { x: number; y: number };
  sceneId: string;
  tokenId: string | null;
  /** Gedrücktes Objekt oder Licht (nur SL). */
  thing: ThingRef | null;
  /** Gedrückte Tür (nur SL). */
  doorId: string | null;
  /** Auswahl vor dem Drücken. */
  before: readonly string[];
  picked: Things;
  targets: MenuTargets;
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

/** Was sich an einer Tür tun lässt: feste Fenster gehen nicht auf, Aufgebrochenes schließt nicht. */
function doorActions(door: Door): MapMenuAction[] {
  if (door.kind === 'secret') return ['edit', 'doorReveal', door.locked ? 'unlock' : 'lock'];
  const swing = door.open ? 'doorClose' : 'doorOpen';
  if (door.kind === 'window') return door.opens || door.open ? ['edit', swing] : ['edit'];
  if (door.broken) return ['edit', swing];
  return ['edit', swing, door.locked ? 'unlock' : 'lock'];
}

/** Welche Einträge passen? Leer = kein Menü. */
export function menuActions(c: {
  tokenId: string | null;
  before: readonly string[];
  isGm: boolean;
  hasCopied: boolean;
  mayPing: boolean;
  /** Hat die gedrückte Figur Zustände zum Erklären? */
  hasConditions: boolean;
  /** Lässt sich die gedrückte Figur von meiner wachrütteln? */
  mayShake?: boolean;
  /** SL kann die gedrückte Figur vorstellen (NSC mit Namen). */
  mayIntroduce?: boolean;
  /** Sind alle Figuren und Objekte, für die das Menü gilt, schon versteckt? */
  allHidden: boolean;
  /** Sind sie alle gesperrt? */
  allLocked?: boolean;
  /** Brennt eines der Lichter, für die das Menü gilt? null = keine Lichter dabei. */
  lit?: boolean | null;
  ride?: RideOptions;
  /** Hat die gedrückte Figur mehrere Bilder, die der Betrachter umschalten darf? */
  hasLooks?: boolean;
  /** Liegen Wolken auf der Szene, die Wind auflösen kann? */
  hasClouds?: boolean;
  thing?: ThingRef | null;
  picked?: Things;
  door?: Door | null;
}): MapMenuAction[] {
  const { tokenId, before, ride, thing = null, picked = NO_THINGS, door = null, lit = null } = c;
  const actions: MapMenuAction[] = [];
  // Ändern und Löschen nur am Gedrückten, nie an einer Auswahl anderswo.
  const pressed = tokenId !== null || thing !== null;
  const mayEdit = c.isGm && (pressed || door !== null);
  const chosen = before.length + countThings(picked);
  if (c.isGm && door) actions.push(...doorActions(door));
  if (c.isGm && pressed) {
    const inGroup = thing !== null && hasThing(picked, thing);
    actions.push('edit');
    // Lichter allein kennen weder Verstecken noch Sperren.
    if (thing?.kind !== 'lights' || (inGroup && before.length + picked.props.length > 0))
      actions.push(c.allHidden ? 'show' : 'hide', c.allLocked ? 'unlock' : 'lock');
    if (lit !== null) actions.push(lit ? 'lightOff' : 'lightOn');
  }
  if (tokenId && c.hasLooks) actions.push('look');
  if (ride?.mount.length) actions.push(c.isGm ? 'putOn' : 'mount');
  if (ride?.carryOn) actions.push('carry');
  if (ride?.dismount.length) actions.push('dismount');
  if (c.isGm && !door && (pressed || chosen)) actions.push('copy');
  if (c.isGm && c.hasCopied) actions.push('paste');
  if (tokenId && chosen) {
    if (!before.includes(tokenId)) actions.push('add');
    else if (chosen > 1) actions.push('remove');
  }
  // Objekte und Lichter wählt ein Klick nicht aus: Hier beginnt ihre Auswahl.
  if (c.isGm && thing) actions.push(hasThing(picked, thing) ? 'remove' : 'add');
  if (c.isGm && c.mayIntroduce) actions.push('introduce');
  if (tokenId && c.mayShake) actions.push('shake');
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

/** Gehört das Gedrückte zur Auswahl, gilt das Menü für alles darin, sonst nur dafür. */
export function menuTargets(
  tokenId: string | null,
  thing: ThingRef | null,
  before: readonly string[],
  picked: Things,
): MenuTargets {
  if (tokenId) {
    const things = before.includes(tokenId) ? picked : NO_THINGS;
    return { tokens: menuSelection(tokenId, before), ...things };
  }
  if (thing && !hasThing(picked, thing)) return { tokens: [], ...onlyThing(thing) };
  return { tokens: before, props: picked.props, lights: picked.lights };
}
