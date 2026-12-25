import {
  BUILTIN_ENTRIES,
  RULE_TITLES,
  hasRefs,
  refKey,
  stripRefs,
  type CalendarData,
  type Character,
  type CompendiumEntry,
  type Handout,
  type HouseRule,
  type JournalEntry,
  type LoreEntry,
  type Pin,
  type Quest,
} from '@vtt/shared';
import type { Db } from './db';
import { getAdventure, parseJson, toCompendium, toHandout, toPlayer } from './repo';
import { playerSceneOf, seesHandout, seesLore, type Viewer } from './visibility';

/**
 * Verweise `[[Name]]` in Texten der SL (Handout, Kartennotiz, Kalender, Aufgabe, Bühne, Personen und Orte, Hausregel): Ein Spieler bekommt
 * sie nur, wenn er das Ziel sieht. Sonst kommt nur der angezeigte Text an, gleich ob es das Ziel
 * nicht gibt oder ob es verborgen ist. Szenen, Tabellen, Notizen, Monster und NSC sind für Spieler
 * nie Ziele; Kartennotizen nur aufgedeckte auf ihrer Szene, Aufgaben, Personen und Orte nur freigegebene. Das Tagebuch
 * bleibt wörtlich: Alle schreiben mit und lesen, was getippt wurde. Chat: siehe `chat`.
 */

type PlayerViewer = Extract<Viewer, { role: 'player' }>;
type HandoutName = Pick<Handout, 'title' | 'visibility' | 'playerIds'>;
type LoreName = Pick<LoreEntry, 'name' | 'shown' | 'playerIds'>;
/** Aufgedeckte Kartennotiz: Ziel nur für Spieler auf ihrer Szene. */
interface PinName {
  key: string;
  sceneId: string;
}

/** Was als Ziel für Spieler infrage kommt. */
export interface RefNames {
  /** Namen, die jeder Spieler sieht (Schlüssel aus `refKey`). */
  open: ReadonlySet<string>;
  /** Namen aus dem Wissen der SL (Szenen, Notizen, Tabellen, NSC, eigene Monster). */
  hidden: ReadonlySet<string>;
  handouts: readonly HandoutName[];
  /** Personen und Orte, die nur einzelne Spieler kennen. */
  someLore: readonly LoreName[];
  pins: readonly PinName[];
  sceneOf: (playerId: string) => string | null;
}

export interface RefFilter {
  /** Text der SL. */
  (viewer: PlayerViewer, text: string): string;
  /**
   * Chat (ohne Formatierung). Bei Spielern als Verfasser zählt nur, was der Leser sieht: Ob außerdem
   * Verborgenes so heißt, ließe sich sonst mit einem eigenen Tagebucheintrag erraten.
   */
  chat(viewer: PlayerViewer, text: string, byGm: boolean): string;
}

const entryKeys = (entries: readonly CompendiumEntry[], monsters: boolean): string[] =>
  entries
    .filter((e) => (e.kind === 'monster') === monsters)
    .flatMap((e) => [e.name, e.nameEn])
    .map(refKey)
    .filter(Boolean);

const BUILTIN_KEYS: ReadonlySet<string> = new Set(entryKeys(BUILTIN_ENTRIES, false));
const BUILTIN_MONSTERS: ReadonlySet<string> = new Set(entryKeys(BUILTIN_ENTRIES, true));

const RULE_KEYS: ReadonlySet<string> = new Set(RULE_TITLES.map(refKey));

/** Eingebautes, auf das jeder Spieler verweisen kann (Zauber, Gegenstände, Regelhilfe). */
export const isPublicKey = (key: string): boolean => BUILTIN_KEYS.has(key) || RULE_KEYS.has(key);

export interface RefSource {
  handouts: readonly (HandoutName & { id: string })[];
  characters: readonly Pick<Character, 'id' | 'name' | 'ownerPlayerId'>[];
  journal: readonly Pick<JournalEntry, 'id' | 'title'>[];
  lore: readonly (LoreName & { id: string })[];
  houseRules: readonly Pick<HouseRule, 'id' | 'title' | 'shown'>[];
  compendium: readonly CompendiumEntry[];
  scenes: readonly {
    id: string;
    name: string;
    pins: readonly Pick<Pin, 'id' | 'title' | 'visible'>[];
  }[];
  rollTables: readonly { id: string; name: string }[];
  notes: readonly { id: string; title: string }[];
  quests: readonly Pick<Quest, 'id' | 'title' | 'shown'>[];
  players: readonly { id: string; sceneId?: string | null }[];
  activeSceneId: string | null;
}

/** Benannte Kartennotizen; ohne Titel sind sie kein Ziel. */
const pinNames = (s: RefSource, visible: boolean): PinName[] =>
  s.scenes.flatMap((sc) =>
    sc.pins
      .filter((p) => p.visible === visible && p.title.trim())
      .map((p) => ({ key: refKey(p.title), sceneId: sc.id })),
  );

export const refNames = (s: RefSource): RefNames => ({
  handouts: s.handouts,
  someLore: s.lore.filter((e) => !e.shown && e.playerIds.length > 0),
  pins: pinNames(s, true),
  sceneOf: playerSceneOf(s.players, s.activeSceneId),
  open: new Set([
    ...s.characters.filter((c) => c.ownerPlayerId !== null).map((c) => refKey(c.name)),
    ...s.journal.map((j) => refKey(j.title)),
    ...entryKeys(s.compendium, false),
    ...s.quests.filter((q) => q.shown).map((q) => refKey(q.title)),
    ...s.lore.filter((e) => e.shown).map((e) => refKey(e.name)),
    ...s.houseRules.filter((r) => r.shown).map((r) => refKey(r.title)),
  ]),
  hidden: new Set([
    ...s.characters.filter((c) => c.ownerPlayerId === null).map((c) => refKey(c.name)),
    ...[...s.scenes, ...s.rollTables].map((x) => refKey(x.name)),
    ...s.notes.map((n) => refKey(n.title)),
    ...entryKeys(s.compendium, true),
    ...s.quests.filter((q) => !q.shown).map((q) => refKey(q.title)),
    ...s.lore.filter((e) => !e.shown && !e.playerIds.length).map((e) => refKey(e.name)),
    ...s.houseRules.filter((r) => !r.shown).map((r) => refKey(r.title)),
    ...pinNames(s, false).map((p) => p.key),
  ]),
});

export function loadRefSource(db: Db, adventureId: string): RefSource {
  const all = (sql: string) => db.prepare(sql).all(adventureId) as Record<string, unknown>[];
  const named = (r: Record<string, unknown>) => ({ id: String(r.id), name: String(r.name) });
  const titled = (r: Record<string, unknown>) => ({ id: String(r.id), title: String(r.title) });
  const adventure = getAdventure(db, adventureId);
  return {
    handouts: all(
      'SELECT id, title, visibility, player_ids FROM handouts WHERE adventure_id = ? ORDER BY id',
    ).map(toHandout),
    characters: all(
      'SELECT id, name, owner_player_id FROM characters WHERE adventure_id = ? ORDER BY id',
    ).map((r) => ({
      ...named(r),
      ownerPlayerId: r.owner_player_id === null ? null : String(r.owner_player_id),
    })),
    journal: all('SELECT id, title FROM journal WHERE adventure_id = ? ORDER BY id').map(titled),
    scenes: all('SELECT id, name, pins FROM scenes WHERE adventure_id = ? ORDER BY id').map(
      (r) => ({
        ...named(r),
        pins: parseJson<Pin[]>(r.pins, []),
      }),
    ),
    rollTables: all('SELECT id, name FROM roll_tables WHERE adventure_id = ? ORDER BY id').map(
      named,
    ),
    notes: all('SELECT id, title FROM notes WHERE adventure_id = ? ORDER BY id').map(titled),
    lore: all(
      'SELECT id, name, shown, player_ids FROM lore WHERE adventure_id = ? ORDER BY id',
    ).map((r) => ({
      ...named(r),
      shown: Boolean(r.shown),
      playerIds: parseJson<string[]>(r.player_ids, []),
    })),
    houseRules: all(
      'SELECT id, title, shown FROM house_rules WHERE adventure_id = ? ORDER BY id',
    ).map((r) => ({ ...titled(r), shown: Boolean(r.shown) })),
    quests: adventure?.quests ?? [],
    players: all('SELECT * FROM players WHERE adventure_id = ? ORDER BY id').map(toPlayer),
    activeSceneId: adventure?.activeSceneId ?? null,
    compendium: all('SELECT * FROM compendium WHERE adventure_id = ? ORDER BY id').map(
      toCompendium,
    ),
  };
}

export const loadRefNames = (db: Db, adventureId: string): RefNames =>
  refNames(loadRefSource(db, adventureId));

/** Vergleichsschlüssel: ändert er sich, sehen Spieler womöglich andere Verweise. */
export const refSignature = (n: RefNames): string =>
  JSON.stringify([
    [...n.open],
    [...n.hidden],
    n.someLore.map((e) => [refKey(e.name), e.playerIds]),
    n.pins.map((p) => [p.key, p.sceneId]),
    n.handouts.map((h) => [
      refKey(h.title),
      h.visibility,
      h.visibility === 'some' ? h.playerIds : [],
    ]),
  ]);

/** Filter für Texte der SL; die Namen lädt erst der erste Text mit Verweis. */
export function refFilter(load: () => RefNames): RefFilter {
  let names: RefNames | null = null;
  /** `guard`: Namen hinter Beschriftungen schützen (Texte der SL). */
  const filter = (viewer: PlayerViewer, text: string, guard: boolean, plain: boolean): string => {
    if (!hasRefs(text)) return text;
    const { open, hidden, handouts, someLore, pins, sceneOf } = (names ??= load());
    const here = (p: PinName) => p.sceneId === sceneOf(viewer.playerId);
    const keep = (key: string, labelled: boolean): boolean => {
      const same = handouts.filter((h) => refKey(h.title) === key);
      const spots = pins.filter((p) => p.key === key);
      const met = someLore.filter((e) => refKey(e.name) === key);
      const seen =
        same.some((h) => seesHandout(viewer, h)) ||
        met.some((e) => seesLore(viewer, e)) ||
        spots.some(here);
      if (!seen && !open.has(key) && !isPublicKey(key)) return false;
      // Heißt auch etwas Verborgenes so, bleibt der Name hinter der Beschriftung geheim. Sonst
      // ließe er sich erraten: Tagebucheintrag so nennen und sehen, ob der Verweis aufgeht.
      return !(
        guard &&
        labelled &&
        (hidden.has(key) ||
          BUILTIN_MONSTERS.has(key) ||
          same.some((h) => !seesHandout(viewer, h)) ||
          met.some((e) => !seesLore(viewer, e)) ||
          !spots.every(here))
      );
    };
    return stripRefs(text, keep, plain);
  };
  return Object.assign((viewer: PlayerViewer, text: string) => filter(viewer, text, true, false), {
    chat: (viewer: PlayerViewer, text: string, byGm: boolean) => filter(viewer, text, byGm, true),
  });
}

/** Ohne Namen gilt jedes Ziel als verborgen: im Zweifel nichts verraten. */
export const NO_REFS: RefFilter = Object.assign(
  (_viewer: PlayerViewer, text: string) => stripRefs(text, () => false),
  { chat: (_viewer: PlayerViewer, text: string) => stripRefs(text, () => false, true) },
);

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
