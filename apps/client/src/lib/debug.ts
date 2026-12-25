import type { ClientMessage, ServerMessage } from '@vtt/shared';
import type { GameState } from './store';

/**
 * Entwickler-Einblick für Tests und Fehlersuche: `?debug=1` schaltet ihn (pro Gerät) ein,
 * `?debug=0` aus; im Vite-Entwicklungsmodus immer an. Dann gibt es `window.__vttDebug`
 * und die WebSocket-Nachrichten landen per `console.debug` in der Konsole.
 * Zeigt nur, was dieser Browser ohnehin kennt (Server filtert pro Empfänger).
 */
const STORAGE_KEY = 'vtt-debug';
/** So viele Nachrichten behält das Protokoll. */
export const DEBUG_LOG_SIZE = 300;

export interface DebugEntry {
  /** Zeitpunkt in ms seit Seitenstart. */
  t: number;
  dir: 'in' | 'out';
  type: string;
  /** Kurzinfo (Objektart, ID, Fehlercode) statt der ganzen Nachricht. */
  info?: string;
}

/** Liest/setzt den Schalter aus der Adresse; Ergebnis: Einblick aktiv? */
export function resolveDebugFlag(search: string, stored: string | null, dev: boolean): boolean {
  const flag = new URLSearchParams(search).get('debug');
  if (flag !== null) return flag !== '0' && flag !== 'off';
  return dev || stored === '1';
}

/** Kurzinfo zu einer Nachricht, damit das Protokoll klein und lesbar bleibt. */
export function describeMessage(msg: ServerMessage | ClientMessage): string | undefined {
  const m = msg as { kind?: string; id?: string; item?: { id?: string }; code?: string };
  const parts = [m.kind, m.item?.id ?? m.id, m.code].filter(Boolean);
  return parts.length ? parts.join(' ') : undefined;
}

/** Ringpuffer: neue Einträge hinten, älteste fallen vorn heraus. */
export function pushEntry(log: DebugEntry[], entry: DebugEntry, max = DEBUG_LOG_SIZE): void {
  log.push(entry);
  if (log.length > max) log.splice(0, log.length - max);
}

const LIST_KEYS = [
  'players',
  'scenes',
  'tokens',
  'handouts',
  'notes',
  'characters',
  'assets',
  'rollTables',
  'drawings',
  'clocks',
  'decks',
  'journal',
  'playerNotes',
  'lore',
  'houseRules',
  'compendium',
  'prefabs',
] as const satisfies readonly (keyof GameState)[];

/** Kompakter, JSON-fähiger Überblick über den Client-Zustand. */
export function summarizeState(s: GameState) {
  return {
    status: s.status,
    me: s.me,
    adventureId: s.adventure?.id ?? null,
    activeSceneId: s.adventure?.activeSceneId ?? null,
    viewSceneId: s.viewSceneId,
    selectedTokenId: s.selectedTokenId,
    selectedTokenIds: s.selectedTokenIds,
    sidebarTab: s.sidebarTab,
    mapTool: s.mapTool,
    online: s.online,
    counts: {
      ...Object.fromEntries(LIST_KEYS.map((k) => [k, Object.keys(s[k]).length])),
      messages: s.messages.length,
    },
    combat: { active: s.combat.active, round: s.combat.round },
    errors: s.errors.map((e) => e.text),
  };
}

const log: DebugEntry[] = [];
let enabled = false;

/** Vom Socket aufgerufen; kostet nichts, solange der Einblick aus ist. */
export function debugMessage(dir: DebugEntry['dir'], msg: ServerMessage | ClientMessage): void {
  if (!enabled) return;
  const entry: DebugEntry = { t: Math.round(performance.now()), dir, type: msg.type };
  const info = describeMessage(msg);
  if (info) entry.info = info;
  pushEntry(log, entry);
  console.debug(`[vtt] ${dir === 'in' ? '⇐' : '⇒'} ${msg.type}${info ? ` ${info}` : ''}`, msg);
}

export interface VttDebug {
  /** Überblick über den Zustand (Zähler statt Inhalte). */
  state(): ReturnType<typeof summarizeState>;
  /** Vollständiger Zustand (ohne Funktionen). */
  raw(): Partial<GameState>;
  /** Letzte WebSocket-Nachrichten; optional nur eines Typs. */
  log(type?: string): DebugEntry[];
  clear(): void;
}

declare global {
  interface Window {
    __vttDebug?: VttDebug;
  }
}

/** Beim Start einmal aufrufen (Zustand als Parameter: hält dieses Modul ohne Browser testbar). */
export function initDebug(getState: () => GameState): void {
  let stored: string | null = null;
  try {
    stored = localStorage.getItem(STORAGE_KEY);
  } catch {
    /* Speicher gesperrt: nur Adresse zählt */
  }
  enabled = resolveDebugFlag(location.search, stored, import.meta.env.DEV);
  const flag = new URLSearchParams(location.search).get('debug');
  try {
    if (flag !== null) {
      if (enabled) localStorage.setItem(STORAGE_KEY, '1');
      else localStorage.removeItem(STORAGE_KEY);
    }
  } catch {
    /* egal */
  }
  if (!enabled) return;
  window.__vttDebug = {
    state: () => summarizeState(getState()),
    raw: () =>
      Object.fromEntries(
        Object.entries(getState()).filter(([, v]) => typeof v !== 'function'),
      ) as Partial<GameState>,
    log: (type) => (type ? log.filter((e) => e.type === type) : [...log]),
    clear: () => void log.splice(0),
  };
  console.info('[vtt] Entwickler-Einblick aktiv: window.__vttDebug.state() / .log()');
}
