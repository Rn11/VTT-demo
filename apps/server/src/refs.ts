import {
  BUILTIN_ENTRIES,
  hasRefs,
  refKey,
  stripRefs,
  type CalendarData,
  type Character,
  type CompendiumEntry,
  type Handout,
  type JournalEntry,
  type Quest,
} from '@vtt/shared';
import type { Db } from './db';
import { toCompendium, toHandout } from './repo';
import { seesHandout, type Viewer } from './visibility';

/**
 * Verweise `[[Name]]` in Texten der SL (Handout, Kartennotiz, Kalender, Aufgabe, Bühne): Ein Spieler bekommt
 * sie nur, wenn er das Ziel sieht. Sonst kommt nur der angezeigte Text an, gleich ob es das Ziel
 * nicht gibt oder ob es verborgen ist. Szenen, Tabellen, Notizen, Monster und NSC sind für Spieler
 * nie Ziele. Das Tagebuch bleibt wörtlich: Alle schreiben mit und lesen, was getippt wurde.
 */

type PlayerViewer = Extract<Viewer, { role: 'player' }>;
type HandoutName = Pick<Handout, 'title' | 'visibility' | 'playerIds'>;

/** Was als Ziel für Spieler infrage kommt. */
export interface RefNames {
  /** Namen, die jeder Spieler sieht (Schlüssel aus `refKey`). */
  open: ReadonlySet<string>;
  /** Namen aus dem Wissen der SL (Szenen, Notizen, Tabellen, NSC, eigene Monster). */
  hidden: ReadonlySet<string>;
  handouts: readonly HandoutName[];
}

export type RefFilter = (viewer: PlayerViewer, text: string) => string;

const entryKeys = (entries: readonly CompendiumEntry[], monsters: boolean): string[] =>
  entries
    .filter((e) => (e.kind === 'monster') === monsters)
    .flatMap((e) => [e.name, e.nameEn])
    .map(refKey)
    .filter(Boolean);

const BUILTIN_KEYS: ReadonlySet<string> = new Set(entryKeys(BUILTIN_ENTRIES, false));
const BUILTIN_MONSTERS: ReadonlySet<string> = new Set(entryKeys(BUILTIN_ENTRIES, true));

interface RefSource {
  handouts: readonly HandoutName[];
  characters: readonly Pick<Character, 'name' | 'ownerPlayerId'>[];
  journal: readonly Pick<JournalEntry, 'title'>[];
  compendium: readonly CompendiumEntry[];
  scenes: readonly { name: string }[];
  rollTables: readonly { name: string }[];
  notes: readonly { title: string }[];
}

export const refNames = (s: RefSource): RefNames => ({
  handouts: s.handouts,
  open: new Set([
    ...s.characters.filter((c) => c.ownerPlayerId !== null).map((c) => refKey(c.name)),
    ...s.journal.map((j) => refKey(j.title)),
    ...entryKeys(s.compendium, false),
  ]),
  hidden: new Set([
    ...s.characters.filter((c) => c.ownerPlayerId === null).map((c) => refKey(c.name)),
    ...[...s.scenes, ...s.rollTables].map((x) => refKey(x.name)),
    ...s.notes.map((n) => refKey(n.title)),
    ...entryKeys(s.compendium, true),
  ]),
});

export function loadRefNames(db: Db, adventureId: string): RefNames {
  const all = (sql: string) => db.prepare(sql).all(adventureId) as Record<string, unknown>[];
  const named = (r: Record<string, unknown>) => ({ name: String(r.name) });
  return refNames({
    handouts: all(
      'SELECT id, title, visibility, player_ids FROM handouts WHERE adventure_id = ? ORDER BY id',
    ).map(toHandout),
    characters: all(
      'SELECT name, owner_player_id FROM characters WHERE adventure_id = ? ORDER BY id',
    ).map((r) => ({
      name: String(r.name),
      ownerPlayerId: r.owner_player_id === null ? null : String(r.owner_player_id),
    })),
    journal: all('SELECT title FROM journal WHERE adventure_id = ? ORDER BY id').map((r) => ({
      title: String(r.title),
    })),
    scenes: all('SELECT name FROM scenes WHERE adventure_id = ? ORDER BY id').map(named),
    rollTables: all('SELECT name FROM roll_tables WHERE adventure_id = ? ORDER BY id').map(named),
    notes: all('SELECT title FROM notes WHERE adventure_id = ? ORDER BY id').map((r) => ({
      title: String(r.title),
    })),
    compendium: all('SELECT * FROM compendium WHERE adventure_id = ? ORDER BY id').map(
      toCompendium,
    ),
  });
}

/** Vergleichsschlüssel: ändert er sich, sehen Spieler womöglich andere Verweise. */
export const refSignature = (n: RefNames): string =>
  JSON.stringify([
    [...n.open],
    [...n.hidden],
    n.handouts.map((h) => [
      refKey(h.title),
      h.visibility,
      h.visibility === 'some' ? h.playerIds : [],
    ]),
  ]);

/** Filter für Texte der SL; die Namen lädt erst der erste Text mit Verweis. */
export function refFilter(load: () => RefNames): RefFilter {
  let names: RefNames | null = null;
  return (viewer, text) => {
    if (!hasRefs(text)) return text;
    const { open, hidden, handouts } = (names ??= load());
    return stripRefs(text, (key, labelled) => {
      const same = handouts.filter((h) => refKey(h.title) === key);
      const seen = same.some((h) => seesHandout(viewer, h));
      if (!seen && !open.has(key) && !BUILTIN_KEYS.has(key)) return false;
      // Heißt auch etwas Verborgenes so, bleibt der Name hinter der Beschriftung geheim. Sonst
      // ließe er sich erraten: Tagebucheintrag so nennen und sehen, ob der Verweis aufgeht.
      return !(
        labelled &&
        (hidden.has(key) || BUILTIN_MONSTERS.has(key) || same.some((h) => !seesHandout(viewer, h)))
      );
    });
  };
}

/** Ohne Namen gilt jedes Ziel als verborgen: im Zweifel nichts verraten. */
export const NO_REFS: RefFilter = (_viewer, text) => stripRefs(text, () => false);

/** Kalendereinträge (schon für Spieler gefiltert) ohne verborgene Verweise. */
export const calendarRefs = (
  data: CalendarData | null,
  viewer: PlayerViewer,
  refs: RefFilter,
): CalendarData | null =>
  data && { ...data, events: data.events.map((e) => ({ ...e, text: refs(viewer, e.text) })) };

/** Aufgaben (schon für Spieler gefiltert) ohne verborgene Verweise. */
export const questRefs = (
  quests: readonly Quest[],
  viewer: PlayerViewer,
  refs: RefFilter,
): Quest[] => quests.map((q) => ({ ...q, text: refs(viewer, q.text) }));
