import type { WebSocket } from 'ws';
import type {
  Combat,
  Combatant,
  EntityKind,
  EntityMap,
  Explored,
  CalendarData,
  GameTime,
  MacroBar,
  PartyStash,
  Shop,
  PlanStep,
  Quest,
  Session,
  SessionPoll,
  Message,
  Stage,
  TableFrame,
  TableView,
  ServerMessage,
  Snapshot,
  Token,
  HouseRule,
  LoreEntry,
  SoundLoop,
  SoundTile,
  EffectTemplate,
} from '@vtt/shared';
import {
  playerAudio,
  playerShops,
  playerQuests,
  type Boundary,
  type SafetyCard,
  type SheetTemplate,
  resolveLoops,
  calendarForPlayer,
  gameTimeForPlayer,
  hasRefs,
  hasObscurers,
  isDarkBurned,
  openingsOf,
} from '@vtt/shared';
import { belowFor, type BelowSource } from './below';
import { newId, type Db } from './db';
import { ridersOn } from './carry';
import { coGmKey } from './coGm';
import { exploreScene, loadExplored } from './explored';
import { linkedTokens } from './hplink';
import { loadMacros } from './macros';
import {
  allScenes,
  getAdventure,
  getOne,
  loadAdventureData,
  type AdventureData,
  toCharacter,
  toHandout,
  toHouseRule,
  toLore,
  toPlayer,
  toScene,
  toToken,
  editionOf,
} from './repo';
import {
  calendarRefs,
  loadRefNames,
  questRefs,
  refFilter,
  refSignature,
  type RefFilter,
} from './refs';
import { SeatReturns } from './seatReturns';
import { loadSpeaker, speechFor } from './speech';
import { stageFor } from './stage';
import { shownImages } from './textImages';
import { tableViewFor } from './tableScreen';
import {
  buildSnapshot,
  loopsFor,
  combatTokenCheck,
  tokenDownCheck,
  tokenUnknownCheck,
  visibleCombat,
  visibleCrawl,
  eyesOf,
  visibleEntity,
  visibleMessage,
  visibleOffers,
  visibleParty,
  playerSceneOf,
  splitVisibilityContext,
  seesLore,
  type Viewer,
  type VisibilityContext,
} from './visibility';
import { standsForField } from './standIn';

/** Höchstzahl gleichzeitiger Verbindungen einer Person (Tabs, Geräte) je Abenteuer. */
export const WS_MAX_PER_VIEWER = 10;

/**
 * Schlüssel einer Person im Abenteuer: Spielleitung, zweite Spielleitung (`gm:<id>`) oder Spieler-ID. Die Spieleransicht der SL hat
 * einen eigenen: Sie belegt keine Plätze des Spielers und bekommt seine Makroleiste nicht.
 */
/** So lange lädt ein Spieler das Bild eines Sprechers, den er sonst nicht sieht. */
const SPEECH_IMAGE_MS = 5 * 60_000;

export const viewerKey = (v: Viewer): string => {
  if (v.role === 'gm') return v.coGmId ? coGmKey(v.coGmId) : 'gm';
  if (!v.preview) return v.playerId;
  return v.coGmId ? `preview:${v.coGmId}:${v.playerId}` : `preview:${v.playerId}`;
};

/** Arten, die für Spieler Ziel eines Verweises sein können (refs.ts). */
const REF_KINDS: ReadonlySet<EntityKind> = new Set([
  'handout',
  'character',
  'journal',
  'compendium',
  'lore',
  'houseRule',
]);

/** Einträge, die die SL aufdeckt: Spieler bekommen nur, was sich für sie ändert. */
const REVEALED = { lore: ['lore', toLore], houseRule: ['house_rules', toHouseRule] } as const;
type RevealedKind = keyof typeof REVEALED;
const isRevealed = (kind: EntityKind): kind is RevealedKind => kind in REVEALED;

const isPreview = (v: Viewer): boolean => v.role === 'player' && v.preview === true;
/** Sitzt hier die Spielleitung (auch in der Spieleransicht)? */
const isLead = (v: Viewer): boolean => v.role === 'gm' || isPreview(v);

/** Nur der Besitzer des Abenteuers (auch in seiner Spieleransicht), nicht die zweite Spielleitung. */
const isOwner = (v: Viewer): boolean => isLead(v) && !v.coGmId;

/** Liste im Gesamtzustand je Objektart (Record: neue Arten erzwingen hier einen Eintrag). */
const SNAPSHOT_LISTS: Record<Exclude<EntityKind, 'adventure'>, keyof Snapshot> = {
  player: 'players',
  scene: 'scenes',
  token: 'tokens',
  handout: 'handouts',
  note: 'notes',
  character: 'characters',
  asset: 'assets',
  rollTable: 'rollTables',
  drawing: 'drawings',
  clock: 'clocks',
  deck: 'decks',
  journal: 'journal',
  playerNote: 'playerNotes',
  lore: 'lore',
  houseRule: 'houseRules',
  compendium: 'compendium',
  encounter: 'encounters',
  prefab: 'prefabs',
};

/** Vergleichsschlüssel dessen, was sich ohne Szenenänderung ändert: Wände, Türen, Objekte und Lichter (Sicht), Pins (Handout-Freigabe). */
const viewKey = (
  sc: Pick<EntityMap['scene'], 'walls' | 'doors' | 'pins' | 'props' | 'lights'>,
): string => JSON.stringify([sc.walls, sc.doors, sc.pins, sc.props, sc.lights]);

function knownFromSnapshot(state: Snapshot): Map<EntityKind, Set<string>> {
  const map = new Map<EntityKind, Set<string>>();
  for (const [kind, key] of Object.entries(SNAPSHOT_LISTS) as [EntityKind, keyof Snapshot][])
    map.set(kind, new Set((state[key] as { id: string }[]).map((x) => x.id)));
  map.set('adventure', new Set([state.adventure.id]));
  return map;
}

export interface Conn {
  ws: WebSocket;
  viewer: Viewer;
  adventureId: string;
  /** Sitzung der SL, über die der Zugang läuft (nie an Clients); fehlt bei Spielern und zweiter SL. */
  session?: string;
}

/** Schließcode „Anmeldung beendet“: Der Client versucht es mit seinem aktuellen Cookie noch einmal. */
const SESSION_ENDED = 4440;

/** So viele Geräusche merkt sich der Server je Abenteuer zum Abbrechen. */
const SENT_SFX_MAX = 50;

/** Verwaltet die offenen Verbindungen je Abenteuer und verteilt Änderungen gefiltert pro Empfänger. */
export class Rooms {
  private rooms = new Map<string, Set<Conn>>();
  /** Offene Anfragen „Zurück an den Tisch“. */
  readonly returns = new SeatReturns();

  constructor(private db: Db) {}

  join(conn: Conn): void {
    let set = this.rooms.get(conn.adventureId);
    if (!set) this.rooms.set(conn.adventureId, (set = new Set()));
    set.add(conn);
    this.sendSnapshot(conn);
    this.broadcastPresence(conn.adventureId);
  }

  leave(conn: Conn): void {
    const set = this.rooms.get(conn.adventureId);
    if (!set) return;
    set.delete(conn);
    this.setTableFrame(conn, null);
    if (set.size === 0) this.rooms.delete(conn.adventureId);
    else this.broadcastPresence(conn.adventureId);
  }

  /** Hat diese Person schon die Höchstzahl an Verbindungen offen? */
  isFull(adventureId: string, viewer: Viewer): boolean {
    const key = viewerKey(viewer);
    let n = 0;
    for (const c of this.rooms.get(adventureId) ?? []) if (viewerKey(c.viewer) === key) n++;
    return n >= WS_MAX_PER_VIEWER;
  }

  connections(adventureId: string): Conn[] {
    return [...(this.rooms.get(adventureId) ?? [])];
  }

  online(adventureId: string): string[] {
    const ids = new Set<string>();
    // Auch die zweite Spielleitung zählt als SL. Wer nur als Spieler zusieht, ist die Spielleitung: Der Spieler selbst gilt nicht als da.
    for (const c of this.connections(adventureId))
      ids.add(c.viewer.role === 'gm' || isPreview(c.viewer) ? 'gm' : viewerKey(c.viewer));
    return [...ids];
  }

  /** Welche Objekte kennt diese Verbindung? `remove` nur dafür, sonst verrät es Verstecktes. */
  private known = new WeakMap<Conn, Map<EntityKind, Set<string>>>();

  /** Führt Buch über bekannte Objekte; `false` = Nachricht wäre für diesen Empfänger sinnlos. */
  private track(conn: Conn, msg: ServerMessage): boolean {
    if (msg.type === 'snapshot') {
      this.known.set(conn, knownFromSnapshot(msg.state));
      return true;
    }
    if (msg.type !== 'upsert' && msg.type !== 'remove') return true;
    let byKind = this.known.get(conn);
    if (!byKind) this.known.set(conn, (byKind = new Map()));
    let ids = byKind.get(msg.kind);
    if (!ids) byKind.set(msg.kind, (ids = new Set()));
    if (msg.type === 'upsert') {
      ids.add(msg.item.id);
      return true;
    }
    return ids.delete(msg.id);
  }

  /** Zuletzt gesendete Wände/Türen/Pins/Objekte/Lichter je Verbindung und Szene (gefiltert, siehe sight.ts). */
  private sentViews = new WeakMap<Conn, Map<string, string>>();
  /** Zuletzt gesendeter Blick durch Öffnungen je Verbindung. */
  private sentBelow = new WeakMap<Conn, string>();
  /** Zuletzt gesendete Handout-Texte (nur mit Verweisen neu verteilt, siehe refreshRefs). */
  private sentHandouts = new WeakMap<Conn, Map<string, string>>();
  /** Zuletzt gesendete (gefilterte) Personen, Orte und Hausregeln je Verbindung. */
  private sentEntries = new WeakMap<Conn, Map<string, string>>();
  /** Zuletzt gesendeter (gefilterter) Kalender je Verbindung. */
  private sentCalendar = new WeakMap<Conn, string>();
  /** Zuletzt gesendete (gefilterte) Aufgaben je Verbindung. */
  private sentQuests = new WeakMap<Conn, string>();
  /** Zuletzt gesendete (gefilterte) Schleifen je Verbindung. */
  private sentLoops = new WeakMap<Conn, string>();
  /** Zuletzt gesendete (gefilterte) Kampfleiste je Verbindung. */
  private sentCombat = new WeakMap<Conn, string>();
  /** Zuletzt gesendete (gefilterte) Erkundungsrunden je Verbindung. */
  private sentCrawl = new WeakMap<Conn, string>();

  send(conn: Conn, msg: ServerMessage): void {
    if (conn.ws.readyState !== conn.ws.OPEN) return;
    if (!this.track(conn, msg)) return;
    if (msg.type === 'snapshot') {
      this.sentViews.set(conn, new Map(msg.state.scenes.map((sc) => [sc.id, viewKey(sc)])));
      this.sentCombat.set(conn, JSON.stringify(msg.state.combat));
      this.sentCrawl.set(conn, JSON.stringify(msg.state.crawl));
      this.sentLoops.set(conn, JSON.stringify(msg.state.loops ?? []));
      this.sentBelow.set(conn, JSON.stringify(msg.state.below ?? null));
      this.sentHandouts.set(conn, new Map(msg.state.handouts.map((h) => [h.id, h.body])));
      this.sentEntries.set(
        conn,
        new Map([...msg.state.lore, ...msg.state.houseRules].map((e) => [e.id, JSON.stringify(e)])),
      );
      this.sentCalendar.set(conn, JSON.stringify(msg.state.calendar));
      this.sentQuests.set(conn, JSON.stringify(msg.state.quests));
    } else if (msg.type === 'combat') {
      this.sentCombat.set(conn, JSON.stringify(msg.state));
    } else if (msg.type === 'crawl') {
      this.sentCrawl.set(conn, JSON.stringify(msg.state));
    } else if (msg.type === 'loops') {
      this.sentLoops.set(conn, JSON.stringify(msg.state));
    } else if (msg.type === 'below') {
      this.sentBelow.set(conn, JSON.stringify(msg.below));
    } else if (msg.type === 'calendar') {
      this.sentCalendar.set(conn, JSON.stringify(msg.state));
    } else if (msg.type === 'quests') {
      this.sentQuests.set(conn, JSON.stringify(msg.state));
    } else if (msg.type === 'upsert' && msg.kind === 'handout') {
      const h = msg.item as EntityMap['handout'];
      this.sentHandouts.get(conn)?.set(h.id, h.body);
    } else if (msg.type === 'upsert' && isRevealed(msg.kind)) {
      this.sentEntries.get(conn)?.set(msg.item.id, JSON.stringify(msg.item));
    } else if (msg.type === 'remove' && isRevealed(msg.kind)) {
      this.sentEntries.get(conn)?.delete(msg.id);
    } else if (msg.type === 'upsert' && msg.kind === 'scene') {
      const sc = msg.item as EntityMap['scene'];
      let m = this.sentViews.get(conn);
      if (!m) this.sentViews.set(conn, (m = new Map()));
      m.set(sc.id, viewKey(sc));
    }
    conn.ws.send(JSON.stringify(msg));
  }

  /** Gefilterter Stand des Abenteuers samt Blick auf das Stockwerk darunter. */
  private stateFor(data: AdventureData, viewer: Viewer): Snapshot {
    const adventureId = data.adventure.id;
    const state = buildSnapshot(data, viewer, this.online(adventureId), Date.now());
    if (viewer.role !== 'player') return state;
    const active = data.scenes.find((sc) => sc.id === state.adventure.activeSceneId);
    if (!active) return state;
    return {
      ...state,
      explored: loadExplored(this.db, active, viewer.playerId),
      below: belowFor(viewer, active, {
        scenes: () => data.scenes,
        tokens: (sc) => data.tokens.filter((t) => t.sceneId === sc.id),
      }),
    };
  }

  /** Zuletzt groß gezeigtes Gesprächsbild je Spieler, gilt nur kurz. */
  private speechImages = new Map<string, { id: string; until: number }>();

  /** Bilder, die dieser Spieler gerade sieht (siehe textImages.ts). */
  imagesFor(adventureId: string, viewer: Extract<Viewer, { role: 'player' }>): Set<string> {
    const data = loadAdventureData(this.db, adventureId);
    if (!data) return new Set();
    const stage = stageFor(viewer, this.stage(adventureId), this.refs(adventureId));
    const shown = shownImages(this.stateFor(data, viewer), stage);
    const spoken = this.speechImages.get(`${adventureId}:${viewer.playerId}`);
    return spoken && spoken.until > Date.now() ? shown.add(spoken.id) : shown;
  }

  sendSnapshot(conn: Conn): void {
    const data = loadAdventureData(this.db, conn.adventureId);
    if (!data) {
      conn.ws.close(4404, 'Abenteuer nicht gefunden');
      return;
    }
    const state = this.stateFor(data, conn.viewer);
    const { soundboard, activeSceneId } = data.adventure;
    state.loops = loopsFor(
      conn.viewer,
      resolveLoops(this.soundLoops(conn.adventureId), soundboard),
      activeSceneId,
      playerSceneOf(data.players, activeSceneId),
    );
    state.macros = loadMacros(this.db, conn.adventureId, conn.viewer);
    this.send(conn, { type: 'snapshot', state });
    if (isLead(conn.viewer))
      this.send(conn, { type: 'safety.card', card: data.adventure.safetyCard });
    if (isOwner(conn.viewer))
      this.send(conn, { type: 'returns', state: this.returns.list(conn.adventureId) });
    // Bühne ist flüchtig (nicht im Zustand); Client leert sie beim Snapshot.
    const stage = stageFor(
      conn.viewer,
      this.stages.get(conn.adventureId) ?? null,
      this.refs(conn.adventureId),
    );
    if (stage) this.send(conn, { type: 'stage', stage });
    const table = tableViewFor(
      conn.viewer,
      data.adventure.tableView,
      state.adventure.activeSceneId,
    );
    if (table) this.send(conn, { type: 'tableView', state: table });
    if (conn.viewer.role === 'gm')
      this.send(conn, { type: 'tableFrames', state: this.frames(conn.adventureId) });
  }

  /** Was die Tisch-Bildschirme gerade zeigen (flüchtig, je Verbindung). */
  private tableFrames = new Map<Conn, TableFrame>();

  private frames(adventureId: string): TableFrame[] {
    return [...this.tableFrames].flatMap(([c, f]) => (c.adventureId === adventureId ? [f] : []));
  }

  /** Meldung eines Tisch-Bildschirms (null = keiner mehr), nur an die Spielleitung. */
  setTableFrame(conn: Conn, frame: TableFrame | null): void {
    if (!frame && !this.tableFrames.has(conn)) return;
    if (frame) this.tableFrames.set(conn, frame);
    else this.tableFrames.delete(conn);
    const state = this.frames(conn.adventureId);
    for (const c of this.connections(conn.adventureId))
      if (c.viewer.role === 'gm') this.send(c, { type: 'tableFrames', state });
  }

  /** Tisch-Bildschirm gefiltert verteilen; mit `sceneId` nur an Zuschauer dieser Szene. */
  broadcastTableView(adventureId: string, view: TableView, sceneId?: string): void {
    const sceneOf = this.sceneResolver(adventureId);
    for (const c of this.connections(adventureId)) {
      const own = c.viewer.role === 'player' ? sceneOf(c.viewer.playerId) : null;
      if (sceneId && c.viewer.role === 'player' && own !== sceneId) continue;
      const state = tableViewFor(c.viewer, view, own);
      if (state) this.send(c, { type: 'tableView', state });
    }
  }

  /** Gezeigtes Bild je Abenteuer (nur im Speicher, wie Ping und Lineal). */
  private stages = new Map<string, Stage>();

  stage(adventureId: string): Stage | null {
    return this.stages.get(adventureId) ?? null;
  }

  /** Bühne setzen/schließen und gefiltert verteilen (Nicht-Empfänger bekommen null). */
  setStage(adventureId: string, stage: Stage | null): void {
    const before = this.stages.get(adventureId) ?? null;
    if (stage) this.stages.set(adventureId, stage);
    else this.stages.delete(adventureId);
    const refs = this.refs(adventureId);
    for (const c of this.connections(adventureId)) {
      const next = stageFor(c.viewer, stage, refs);
      // Wer weder vorher noch jetzt etwas sah, erfährt nichts von der Bühne.
      if (!next && !stageFor(c.viewer, before)) continue;
      this.send(c, { type: 'stage', stage: next });
    }
  }

  /** Erkundeten Nebel an alle Verbindungen eines Spielers. */
  sendExplored(
    adventureId: string,
    playerId: string,
    sceneId: string,
    explored: Explored | null,
  ): void {
    for (const c of this.connections(adventureId))
      if (c.viewer.role === 'player' && c.viewer.playerId === playerId)
        this.send(c, { type: 'explored', sceneId, explored });
  }

  /** Was Spielerfiguren jetzt in der Dunkelheit sehen, als erkundet merken und melden. */
  exploreActive(adventureId: string): void {
    const sceneOf = this.sceneResolver(adventureId);
    const watching = (
      this.db
        .prepare('SELECT id, name, spectator FROM players WHERE adventure_id = ?')
        .all(adventureId) as { id: string; name: string; spectator: number }[]
    ).map((r) => ({ id: r.id, eyes: eyesOf(this.playerViewer(adventureId, r)) }));
    for (const scene of this.playerScenes(adventureId)) {
      if (scene.darkness <= 0) continue;
      const tokens = this.sceneTokens(adventureId, scene.id);
      const here = watching.filter((w) => sceneOf(w.id) === scene.id);
      const changed = exploreScene(this.db, scene, tokens, here);
      for (const [playerId, e] of changed) this.sendExplored(adventureId, playerId, scene.id, e);
    }
  }

  /** Betrachter für einen Spieler, auch wenn er gerade nicht verbunden ist. */
  private playerViewer(
    adventureId: string,
    p: { id: string; name: string; spectator: number },
  ): Extract<Viewer, { role: 'player' }> {
    return {
      role: 'player',
      playerId: p.id,
      name: p.name,
      spectator: Boolean(p.spectator),
      ...standsForField(this.db, adventureId, p.id),
    };
  }

  /** Vertretung geändert: offene Verbindungen nachziehen; wen es betrifft, der bekommt alles neu. */
  refreshStandIns(adventureId: string): void {
    const changed = new Set<string>();
    for (const c of this.connections(adventureId)) {
      if (c.viewer.role !== 'player') continue;
      const { standsFor: before = [], ...viewer } = c.viewer;
      const field = standsForField(this.db, adventureId, viewer.playerId);
      if (before.join() === (field.standsFor ?? []).join()) continue;
      c.viewer = { ...viewer, ...field };
      changed.add(viewer.playerId);
    }
    this.exploreActive(adventureId);
    for (const id of changed) this.resyncPlayer(adventureId, id);
  }

  /** Rolle eines Spielers in offenen Verbindungen nachziehen (Zuschauer ↔ Spieler). */
  setSpectator(adventureId: string, playerId: string, spectator: boolean): void {
    for (const c of this.connections(adventureId))
      if (c.viewer.role === 'player' && c.viewer.playerId === playerId) {
        c.viewer = { ...c.viewer, spectator };
        if (!spectator) this.setTableFrame(c, null);
      }
    // Lineal und Zeigestock könnte er als Zuschauer nicht mehr beenden.
    if (spectator)
      for (const c of this.connections(adventureId)) {
        this.send(c, { type: 'ruler', from: playerId, sceneId: '', line: null });
        this.send(c, { type: 'pointer', from: playerId, sceneId: '', at: null });
      }
    this.exploreActive(adventureId);
    this.resyncPlayer(adventureId, playerId);
  }

  /** Neuer Gesamtzustand für alle Spieler (z. B. nach Szenenwechsel). */
  resyncPlayers(adventureId: string): void {
    for (const c of this.connections(adventureId))
      if (c.viewer.role === 'player') this.sendSnapshot(c);
  }

  /** Neuer Gesamtzustand für einen Spieler (z. B. von der SL in eine andere Szene geschickt). */
  resyncPlayer(adventureId: string, playerId: string): void {
    for (const c of this.connections(adventureId))
      if (c.viewer.role === 'player' && c.viewer.playerId === playerId) this.sendSnapshot(c);
  }

  /** Szene, die ein Spieler gerade sieht (eigene bei aufgeteilter Gruppe, sonst die aktive). */
  sceneOfPlayer(adventureId: string, playerId: string): string | null {
    return this.sceneResolver(adventureId)(playerId);
  }

  /** Szene je Spieler (einmal laden, für viele Empfänger). */
  sceneResolver(adventureId: string): (playerId: string) => string | null {
    const activeSceneId = getAdventure(this.db, adventureId)?.activeSceneId ?? null;
    const players = (
      this.db
        .prepare('SELECT * FROM players WHERE adventure_id = ? AND scene_id IS NOT NULL')
        .all(adventureId) as Record<string, unknown>[]
    ).map(toPlayer);
    return playerSceneOf(players, activeSceneId);
  }

  /** Alle Szenen, auf denen gerade Spieler sind (aktive + Szenen aufgeteilter Spieler). */
  private playerScenes(adventureId: string) {
    const ids = new Set<string>();
    const active = getAdventure(this.db, adventureId)?.activeSceneId;
    if (active) ids.add(active);
    const rows = this.db
      .prepare(
        'SELECT DISTINCT scene_id FROM players WHERE adventure_id = ? AND scene_id IS NOT NULL',
      )
      .all(adventureId) as { scene_id: string }[];
    for (const r of rows) ids.add(String(r.scene_id));
    return [...ids].flatMap((id) => {
      const sc = getOne(this.db, 'scenes', toScene, id, adventureId);
      return sc ? [sc] : [];
    });
  }

  /**
   * Nach Nebel-, Licht-, Wand- oder Figurenänderung: Spieler bekommen nur Figuren, die auftauchen
   * oder verschwinden, und die Szene nur, wenn sich ihre sichtbaren Wände/Türen/Pins ändern – statt
   * eines kompletten Gesamtzustands bei jedem Pinselstrich oder Schritt.
   */
  refreshPlayerViews(adventureId: string): void {
    const ctx = this.visibilityContext(adventureId);
    const scenes = new Map<string, { scene: EntityMap['scene']; tokens: Token[] } | null>();
    const sceneData = (id: string) => {
      if (!scenes.has(id)) {
        const scene = getOne(this.db, 'scenes', toScene, id, adventureId);
        scenes.set(id, scene ? { scene, tokens: this.sceneTokens(adventureId, id) } : null);
      }
      return scenes.get(id) ?? null;
    };
    const source = this.belowSource(adventureId);
    for (const c of this.connections(adventureId)) {
      if (c.viewer.role !== 'player') continue;
      const id = ctx.sceneOf(c.viewer.playerId);
      const d = id ? sceneData(id) : null;
      if (!d) continue;
      const known = this.known.get(c)?.get('token');
      const appeared = new Set(
        d.tokens
          .filter((t) => !known?.has(t.id) && visibleEntity(c.viewer, 'token', t, ctx))
          .map((t) => t.id),
      );
      for (const t of d.tokens) {
        const v = visibleEntity(c.viewer, 'token', t, ctx);
        const knows = known?.has(t.id) ?? false;
        // Auch wer auf einer gerade aufgetauchten Figur sitzt: Bisher kam er ohne Träger an.
        const seated = !!t.carrier && appeared.has(t.carrier);
        if (v && (!knows || seated)) this.send(c, { type: 'upsert', kind: 'token', item: v });
        else if (!v && knows) this.send(c, { type: 'remove', kind: 'token', id: t.id });
      }
      const sc = visibleEntity(c.viewer, 'scene', d.scene, ctx);
      if (sc && this.sentViews.get(c)?.get(sc.id) !== viewKey(sc))
        this.send(c, { type: 'upsert', kind: 'scene', item: sc });
      const below = belowFor(c.viewer, d.scene, source);
      if (this.sentBelow.get(c) !== JSON.stringify(below)) this.send(c, { type: 'below', below });
    }
  }

  /** Szenen und Figuren für den Blick durch Öffnungen, je Verteilung höchstens einmal geladen. */
  belowSource(adventureId: string): BelowSource {
    let scenes: EntityMap['scene'][] | null = null;
    const tokens = new Map<string, Token[]>();
    return {
      scenes: () => (scenes ??= allScenes(this.db, adventureId)),
      tokens: (sc) => {
        const known = tokens.get(sc.id) ?? this.sceneTokens(adventureId, sc.id);
        tokens.set(sc.id, known);
        return known;
      },
    };
  }

  private sceneTokens(adventureId: string, sceneId: string) {
    return (
      this.db
        .prepare('SELECT * FROM tokens WHERE scene_id = ? AND adventure_id = ?')
        .all(sceneId, adventureId) as Record<string, unknown>[]
    ).map(toToken);
  }

  /** Nach Änderungen an Figuren/Szenen: Sicht der Spieler nachziehen, wo sie davon abhängt. */
  private afterChange(adventureId: string, kind: EntityKind): void {
    if (REF_KINDS.has(kind) || (kind === 'scene' && this.pinsChanged(adventureId)))
      this.refreshRefs(adventureId);
    if (isRevealed(kind)) this.refreshRevealed(adventureId, kind);
    // Auch neue Spieler: Ohne Figur erkunden sie mit den Augen der Gruppe.
    if (kind === 'scene' || kind === 'token' || kind === 'adventure' || kind === 'player')
      this.exploreActive(adventureId);
    if (kind === 'scene' || kind === 'token' || kind === 'adventure') {
      this.refreshCombat(adventureId);
      if (getAdventure(this.db, adventureId)?.crawl) this.broadcastCrawl(adventureId);
    }
    // Freigabe eines Handouts entscheidet, ob Pins darauf verweisen dürfen.
    if (kind === 'scene' || kind === 'handout') return this.refreshPlayerViews(adventureId);
    if (kind !== 'token') return;
    // Figuren bewegen Licht, Augen und Sinne: Fremdes hängt nur in eingebrannter oder magischer
    // Dunkelheit oder bei unsichtbaren SL-Figuren (Blindsicht, Wahre Sicht …) davon ab. Durch
    // Öffnungen sieht man auch Figuren auf dem Stockwerk darunter.
    const sightMatters = this.playerScenes(adventureId).some(
      (sc) =>
        isDarkBurned(sc) ||
        sc.darkZones.length > 0 ||
        hasObscurers(sc) ||
        openingsOf(sc, false).length > 0 ||
        this.hasInvisibleNpc(adventureId, sc.id),
    );
    if (sightMatters) this.refreshPlayerViews(adventureId);
  }

  /** Unsichtbare SL-Figur auf der Szene? Dann entscheiden Sinne der Spielerfiguren mit. */
  private hasInvisibleNpc(adventureId: string, sceneId: string): boolean {
    return this.sceneTokens(adventureId, sceneId).some(
      (t) => !t.ownerPlayerId && t.conditions.includes('invisible'),
    );
  }

  /** Sendet je Empfänger entweder die (gefilterte) Fassung oder eine Entfernung. */
  private visibilityContext(adventureId: string): VisibilityContext {
    // Je Verteilung einmal geladen: Gefragt wird für jeden Eintrag und jeden Spieler.
    let places: ReadonlyMap<string, LoreEntry> | null = null;
    let days: boolean | null = null;
    const loadPlaces = () =>
      new Map(
        (
          this.db
            .prepare("SELECT * FROM lore WHERE adventure_id = ? AND kind = 'place'")
            .all(adventureId) as Record<string, unknown>[]
        )
          .map(toLore)
          .map((e) => [e.id, e] as const),
      );
    return splitVisibilityContext(
      this.sceneResolver(adventureId),
      (id) => getOne(this.db, 'scenes', toScene, id, adventureId),
      (scene) => this.sceneTokens(adventureId, scene.id),
      (id) => getOne(this.db, 'handouts', toHandout, id, adventureId),
      (id) => getOne(this.db, 'characters', toCharacter, id, adventureId),
      this.refs(adventureId),
      () => editionOf({ db: this.db, advId: adventureId }),
      {
        placeShown: (viewer, id) => {
          const place = (places ??= loadPlaces()).get(id);
          return place !== undefined && seesLore(viewer, place);
        },
        daysShown: () => (days ??= getAdventure(this.db, adventureId)?.time.shown === true),
      },
    );
  }

  /** Filter für Verweise in Texten; gilt für eine Verteilung (Namen werden einmal geladen). */
  private refs(adventureId: string): RefFilter {
    return refFilter(() => loadRefNames(this.db, adventureId));
  }

  /** Stand der möglichen Verweisziele bei der letzten Verteilung je Abenteuer. */
  private refState = new Map<string, string>();

  /**
   * Name oder Freigabe eines Verweisziels geändert: Texte mit Verweisen neu an die Spieler. Sonst
   * bliebe ein Verweis auf ein gerade aufgedecktes Handout bis zum Neuladen bloßer Text. Wer
   * dadurch nichts Neues liest, bekommt nichts (verrät keine Freigabe an andere).
   */
  private refreshRefs(adventureId: string): void {
    const state = refSignature(loadRefNames(this.db, adventureId));
    if (this.refState.get(adventureId) === state) return;
    this.refState.set(adventureId, state);
    this.refreshTexts(adventureId);
  }

  /** Namen und Kartennotizen der Szenen bei der letzten Prüfung (Nebel & Co. ändern sie nicht). */
  private pinState = new Map<string, string>();

  private pinsChanged(adventureId: string): boolean {
    const state = JSON.stringify(
      this.db
        .prepare('SELECT id, name, pins FROM scenes WHERE adventure_id = ? ORDER BY id')
        .all(adventureId),
    );
    if (this.pinState.get(adventureId) === state) return false;
    this.pinState.set(adventureId, state);
    return true;
  }

  /** Texte mit Verweisen an Spieler, soweit sich für sie etwas ändert. */
  refreshTexts(adventureId: string): void {
    const players = this.connections(adventureId).filter((c) => c.viewer.role === 'player');
    if (players.length === 0) return;
    const ctx = this.visibilityContext(adventureId);
    const linked = (
      this.db
        .prepare("SELECT * FROM handouts WHERE adventure_id = ? AND body LIKE '%[[%'")
        .all(adventureId) as Record<string, unknown>[]
    ).map(toHandout);
    for (const c of players)
      for (const h of linked) {
        const item = visibleEntity(c.viewer, 'handout', h, ctx);
        if (item && this.sentHandouts.get(c)?.get(h.id) !== item.body)
          this.send(c, { type: 'upsert', kind: 'handout', item });
      }
    const adv = getAdventure(this.db, adventureId);
    if (adv?.calendar.events.some((e) => e.shown && hasRefs(e.text))) {
      const forPlayers = calendarForPlayer(adv.calendar, adv.time.shown);
      for (const c of players) {
        if (c.viewer.role !== 'player') continue;
        const state = calendarRefs(forPlayers, c.viewer, ctx.refs);
        if (this.sentCalendar.get(c) !== JSON.stringify(state))
          this.send(c, { type: 'calendar', state });
      }
    }
    if (adv) this.sendPlayerQuests(adventureId, adv.quests, ctx.refs);
    this.refreshRevealed(adventureId, 'lore');
    this.refreshRevealed(adventureId, 'houseRule');
    this.refreshPlayerViews(adventureId);
  }

  /**
   * Personen, Orte und Hausregeln an die Spieler, soweit sich für sie etwas ändert: Arbeit an Verborgenem oder am
   * Teil der SL bemerkt niemand. Zieht auch nach, was von anderem abhängt (Ort, Spielzeit, Verweise).
   */
  private refreshRevealed(adventureId: string, kind: RevealedKind): void {
    const players = this.connections(adventureId).filter((c) => c.viewer.role === 'player');
    if (players.length === 0) return;
    const [table, read] = REVEALED[kind];
    const entries = (
      this.db.prepare(`SELECT * FROM ${table} WHERE adventure_id = ?`).all(adventureId) as Record<
        string,
        unknown
      >[]
    ).map((r): LoreEntry | HouseRule => read(r));
    if (entries.length === 0) return;
    const ctx = this.visibilityContext(adventureId);
    for (const c of players)
      for (const e of entries) {
        const item = visibleEntity(c.viewer, kind, e, ctx);
        if (!item) this.send(c, { type: 'remove', kind, id: e.id });
        else if (this.sentEntries.get(c)?.get(e.id) !== JSON.stringify(item))
          this.send(c, { type: 'upsert', kind, item } as ServerMessage);
      }
  }

  /** Geänderte Personen und Orte: SL ganz, Spieler nur, was für sie neu ist. */
  broadcastLore(adventureId: string, ids: readonly string[]): void {
    if (ids.length === 0) return;
    for (const id of ids) {
      const item = getOne(this.db, 'lore', toLore, id, adventureId);
      if (item) this.sendGm(adventureId, { type: 'upsert', kind: 'lore', item });
    }
    this.afterChange(adventureId, 'lore');
  }

  /** Geänderte Hausregel: SL ganz, Spieler nur, was für sie neu ist. */
  broadcastHouseRule(adventureId: string, id: string): void {
    const item = getOne(this.db, 'house_rules', toHouseRule, id, adventureId);
    if (item) this.sendGm(adventureId, { type: 'upsert', kind: 'houseRule', item });
    this.afterChange(adventureId, 'houseRule');
  }

  /**
   * Viele neue Einträge, die Spieler nicht sehen (eingelesene Texte): Die SL bekommt den Stand in
   * einem Stück, Spieler nur Texte, deren Verweise sich dadurch ändern.
   */
  broadcastHiddenBatch(adventureId: string): void {
    for (const c of this.connections(adventureId)) if (c.viewer.role === 'gm') this.sendSnapshot(c);
    this.refreshRefs(adventureId);
  }

  /** Aktuelle (gefilterte) Fassung an eine Verbindung, z. B. nach abgelehnter Bewegung. */
  sendEntity<K extends EntityKind>(conn: Conn, kind: K, item: EntityMap[K]): void {
    const v = visibleEntity(conn.viewer, kind, item, this.visibilityContext(conn.adventureId));
    if (v) this.send(conn, { type: 'upsert', kind, item: v } as ServerMessage);
  }

  /**
   * Bewegungspfad zum Abgleiten (vor dem `upsert` der Figur senden). Spieler bekommen ihn nur,
   * wenn sie die Figur an jedem Punkt sehen würden: verrät keinen Weg durch Nebel oder Dunkel.
   */
  broadcastTokenPath(
    adventureId: string,
    token: Token,
    points: { x: number; y: number }[],
    undo: boolean,
  ): void {
    const ctx = this.visibilityContext(adventureId);
    const msg: ServerMessage = { type: 'tokenPath', id: token.id, points, undo };
    for (const c of this.connections(adventureId)) {
      const seen =
        c.viewer.role === 'gm' ||
        points.every((p) => visibleEntity(c.viewer, 'token', { ...token, ...p }, ctx));
      if (seen) this.send(c, msg);
    }
  }

  broadcastEntity<K extends EntityKind>(
    adventureId: string,
    kind: K,
    item: EntityMap[K],
    /** Ohne Treffer- und Heileffekt (zurückgenommener Schaden). */
    quiet = false,
  ): void {
    const ctx = this.visibilityContext(adventureId);
    for (const c of this.connections(adventureId)) {
      const v = visibleEntity(c.viewer, kind, item, ctx);
      if (v)
        this.send(c, {
          type: 'upsert',
          kind,
          item: v,
          ...(quiet ? { quiet } : {}),
        } as ServerMessage);
      else this.send(c, { type: 'remove', kind, id: item.id });
    }
    if (kind === 'character') this.refreshKnown(adventureId, item.id, ctx);
    this.afterChange(adventureId, kind);
  }

  /** Bogen geändert: freigegebene RK, Abwehr und Reitrate seiner Figuren bei den Spielern nachziehen. */
  private refreshKnown(adventureId: string, characterId: string, ctx: VisibilityContext): void {
    const tokens = linkedTokens(this.db, adventureId, characterId).filter(
      (t) =>
        (t.ownerPlayerId === null && (t.knowledge?.ac || t.knowledge?.defense)) ||
        ridersOn({ db: this.db, advId: adventureId }, t).length > 0,
    );
    for (const t of tokens)
      for (const c of this.connections(adventureId)) {
        if (c.viewer.role !== 'player') continue;
        const item = visibleEntity(c.viewer, 'token', t, ctx);
        if (item) this.send(c, { type: 'upsert', kind: 'token', item });
      }
  }

  /**
   * Geändertes Objekt: `upsert` an alle, die es jetzt sehen; `remove` nur an die, die es vorher
   * sahen. Wer es nie sah, bekommt nichts (verrät keine Existenz oder Aktivität).
   */
  broadcastChanged<K extends EntityKind>(
    adventureId: string,
    kind: K,
    before: EntityMap[K],
    after: EntityMap[K],
  ): void {
    const ctx = this.visibilityContext(adventureId);
    for (const c of this.connections(adventureId)) {
      const v = visibleEntity(c.viewer, kind, after, ctx);
      if (v) this.send(c, { type: 'upsert', kind, item: v } as ServerMessage);
      else if (visibleEntity(c.viewer, kind, before, ctx))
        this.send(c, { type: 'remove', kind, id: after.id });
    }
    if (kind === 'character') this.refreshKnown(adventureId, after.id, ctx);
    this.afterChange(adventureId, kind);
  }

  /** Neues Objekt nur an Empfänger, die es sehen (kein `remove` an andere: verrät keine Existenz). */
  broadcastCreated<K extends EntityKind>(adventureId: string, kind: K, item: EntityMap[K]): void {
    const ctx = this.visibilityContext(adventureId);
    for (const c of this.connections(adventureId)) {
      const v = visibleEntity(c.viewer, kind, item, ctx);
      if (v) this.send(c, { type: 'upsert', kind, item: v } as ServerMessage);
    }
    this.afterChange(adventureId, kind);
  }

  /** Entfernung nur an Empfänger, die das Objekt sehen durften (verrät keine Geheimnisse). */
  broadcastRemoveVisible<K extends EntityKind>(
    adventureId: string,
    kind: K,
    item: EntityMap[K],
  ): void {
    const ctx = this.visibilityContext(adventureId);
    for (const c of this.connections(adventureId))
      if (visibleEntity(c.viewer, kind, item, ctx))
        this.send(c, { type: 'remove', kind, id: item.id });
    this.afterChange(adventureId, kind);
  }

  broadcastRemove(adventureId: string, kind: EntityKind, id: string): void {
    for (const c of this.connections(adventureId)) this.send(c, { type: 'remove', kind, id });
    this.afterChange(adventureId, kind);
  }

  /** Würfe mit Ziel, die neu sind oder sich geändert haben (booking.ts). */
  private rolls = new Map<string, Set<string>>();

  /** … seit dem letzten Aufruf. */
  takeRolls(adventureId: string): string[] {
    const ids = [...(this.rolls.get(adventureId) ?? [])];
    this.rolls.delete(adventureId);
    return ids;
  }

  broadcastMessage(adventureId: string, message: Message): void {
    if (message.attack || message.save || message.heal)
      this.rolls.set(adventureId, (this.rolls.get(adventureId) ?? new Set()).add(message.id));
    const refs = this.refs(adventureId);
    for (const c of this.connections(adventureId)) {
      const v = visibleMessage(c.viewer, message, refs);
      if (v) this.send(c, { type: 'message', item: v });
    }
  }

  /** Sprechblase bzw. Gesprächsbild zu einer Chatzeile, die der Empfänger bekommen hat. */
  broadcastSpeech(adventureId: string, message: Message, speakerId: string, big: boolean): void {
    const speaker = loadSpeaker(this.db, adventureId, speakerId);
    const ctx = this.visibilityContext(adventureId);
    for (const c of this.connections(adventureId)) {
      if (!visibleMessage(c.viewer, message)) continue;
      const speech = speechFor(c.viewer, speaker, ctx, message.id, big);
      if (!speech) continue;
      if (speech.image && c.viewer.role === 'player')
        this.speechImages.set(`${adventureId}:${c.viewer.playerId}`, {
          id: speech.image,
          until: Date.now() + SPEECH_IMAGE_MS,
        });
      this.send(c, { type: 'speech', speech });
    }
  }

  /** Gespeicherten Ton verteilen: SL alles, Spieler nur den ihrer Szene. */
  broadcastAudio(adventureId: string): void {
    const adv = getAdventure(this.db, adventureId);
    if (!adv) return;
    const { audio, sceneAudio } = adv;
    const sceneOf = this.sceneResolver(adventureId);
    const serverTime = Date.now();
    for (const c of this.connections(adventureId)) {
      const v = c.viewer;
      if (v.role === 'gm')
        this.send(c, { type: 'audio', state: audio, scenes: sceneAudio, serverTime });
      else {
        const state = playerAudio(audio, sceneAudio, sceneOf(v.playerId));
        this.send(c, { type: 'audio', state, serverTime });
      }
    }
  }

  /** Klangbrett: nur an die Spielleitung. */
  sendSoundboard(adventureId: string, tiles: SoundTile[]): void {
    for (const c of this.connections(adventureId))
      if (c.viewer.role === 'gm') this.send(c, { type: 'soundboard', state: tiles });
  }

  /** Laufende Schleifen je Abenteuer (nur im Speicher, wie die Bühne). */
  private loops = new Map<string, readonly SoundLoop[]>();

  soundLoops(adventureId: string): readonly SoundLoop[] {
    return this.loops.get(adventureId) ?? [];
  }

  /** Schleifen setzen und verteilen: SL alle, Spieler nur die ihrer Szene. */
  setSoundLoops(adventureId: string, loops: readonly SoundLoop[]): void {
    if (loops.length === 0 && this.soundLoops(adventureId).length === 0) return;
    if (loops.length > 0) this.loops.set(adventureId, loops);
    else this.loops.delete(adventureId);
    const adv = getAdventure(this.db, adventureId);
    if (!adv) return;
    const playing = resolveLoops(loops, adv.soundboard);
    const sceneOf = this.sceneResolver(adventureId);
    for (const c of this.connections(adventureId)) {
      const state = loopsFor(c.viewer, playing, adv.activeSceneId, sceneOf);
      // Wer nichts davon hört, soll auch nicht merken, dass anderswo etwas läuft.
      if (this.sentLoops.get(c) !== JSON.stringify(state)) this.send(c, { type: 'loops', state });
    }
  }

  broadcastTime(adventureId: string, time: GameTime): void {
    const forPlayers = gameTimeForPlayer(time);
    for (const c of this.connections(adventureId))
      this.send(c, { type: 'time', state: c.viewer.role === 'gm' ? time : forPlayers });
    // Tage in Personen und Orten zeigen sich nur mit der Spielzeit.
    this.refreshRevealed(adventureId, 'lore');
  }

  /** Kalender: Spieler nur mit eingeblendeter Spielzeit, ohne verdeckte Einträge. */
  broadcastCalendar(adventureId: string, data: CalendarData, timeShown: boolean): void {
    const forPlayers = calendarForPlayer(data, timeShown);
    const refs = this.refs(adventureId);
    for (const c of this.connections(adventureId))
      this.send(c, {
        type: 'calendar',
        state: c.viewer.role === 'gm' ? data : calendarRefs(forPlayers, c.viewer, refs),
      });
  }

  /** Gruppenkasse/-inventar: Unerkanntes für Spieler nur mit Decknamen. */
  broadcastParty(adventureId: string, party: PartyStash): void {
    const forPlayers = visibleParty({ role: 'player' }, party);
    for (const c of this.connections(adventureId))
      this.send(c, { type: 'party', state: c.viewer.role === 'gm' ? party : forPlayers });
  }

  /** Händler: Spieler nur offene Läden. */
  broadcastShops(adventureId: string, shops: Shop[]): void {
    const forPlayers = playerShops(shops);
    for (const c of this.connections(adventureId))
      this.send(c, { type: 'shops', state: c.viewer.role === 'gm' ? shops : forPlayers });
  }

  /** Ablaufplan: nur an die Spielleitung. */
  sendPlan(adventureId: string, plan: PlanStep[]): void {
    for (const c of this.connections(adventureId))
      if (c.viewer.role === 'gm') this.send(c, { type: 'plan', state: plan });
  }

  /** Vorlagen für eigene Effekte: nur an die Spielleitung. */
  sendEffectTemplates(adventureId: string, list: EffectTemplate[]): void {
    for (const c of this.connections(adventureId))
      if (c.viewer.role === 'gm') this.send(c, { type: 'effectTemplates', state: list });
  }

  /** Linien und Schleier: alle am Tisch sehen dasselbe. */
  broadcastBoundaries(adventureId: string, list: Boundary[]): void {
    for (const c of this.connections(adventureId))
      this.send(c, { type: 'boundaries', state: list });
  }

  /** Eigene Bogen-Vorlagen: alle sehen den Aufbau (Werte stehen nur in den Bögen). */
  broadcastSheetTemplates(adventureId: string, list: readonly SheetTemplate[]): void {
    for (const c of this.connections(adventureId))
      this.send(c, { type: 'sheetTemplates', state: [...list] });
  }

  /** Offene X-Karte: nur an die Spielleitung, auch wenn sie gerade durch die Augen eines Spielers sieht. */
  sendSafetyCard(adventureId: string, card: SafetyCard | null): void {
    for (const c of this.connections(adventureId))
      if (isLead(c.viewer)) this.send(c, { type: 'safety.card', card });
  }

  /** Anfragen „Zurück an den Tisch“: Plätze vergibt nur der Besitzer, wie Einladungen und persönliche Links. */
  sendReturns(adventureId: string): void {
    const state = this.returns.list(adventureId);
    for (const c of this.connections(adventureId))
      if (isOwner(c.viewer)) this.send(c, { type: 'returns', state });
  }

  /** Nur an die Spielleitung (Spieler zieht `refreshTexts` nach). */
  sendGm(adventureId: string, msg: ServerMessage): void {
    for (const c of this.connections(adventureId)) if (c.viewer.role === 'gm') this.send(c, msg);
  }

  /** Aufgaben: Spieler nur freigegebene, Verweise nach Sicht. */
  broadcastQuests(adventureId: string, quests: Quest[]): void {
    for (const c of this.connections(adventureId))
      if (c.viewer.role === 'gm') this.send(c, { type: 'quests', state: quests });
    this.sendPlayerQuests(adventureId, quests, this.refs(adventureId));
    // Aufgaben sind selbst Ziele.
    this.refreshRefs(adventureId);
  }

  /** Nur wer etwas Neues liest, bekommt etwas: verrät keine Arbeit an verborgenen Aufgaben. */
  private sendPlayerQuests(adventureId: string, quests: readonly Quest[], refs: RefFilter): void {
    const shown = playerQuests(quests);
    for (const c of this.connections(adventureId)) {
      if (c.viewer.role !== 'player') continue;
      const state = questRefs(shown, c.viewer, refs);
      if (this.sentQuests.get(c) !== JSON.stringify(state)) this.send(c, { type: 'quests', state });
    }
  }

  /** Offene Angebote: jeder Spieler nur seine (als Geber oder Empfänger). */
  broadcastOffers(adventureId: string): void {
    const row = getAdventure(this.db, adventureId);
    if (!row) return;
    const owners = (
      this.db
        .prepare('SELECT id, owner_player_id FROM characters WHERE adventure_id = ?')
        .all(adventureId) as { id: string; owner_player_id: string | null }[]
    ).map((r) => ({ id: r.id, ownerPlayerId: r.owner_player_id }));
    for (const c of this.connections(adventureId))
      if (c.viewer.role === 'player')
        this.send(c, { type: 'offers', state: visibleOffers(c.viewer, row.offers, owners) });
  }

  /** Nächste Sitzung mit Antworten: alle am Tisch sehen dasselbe. */
  broadcastSchedule(adventureId: string, session: Session | null): void {
    for (const c of this.connections(adventureId))
      this.send(c, { type: 'schedule', state: session });
  }

  /** Terminabstimmung: Vorschläge und Stimmen sehen alle am Tisch. */
  broadcastSessionPoll(adventureId: string, poll: SessionPoll | null): void {
    for (const c of this.connections(adventureId))
      this.send(c, { type: 'schedule.poll', state: poll });
  }

  /** Makroleiste: nur an die Verbindungen der Person, der sie gehört. */
  sendMacros(adventureId: string, viewer: Viewer, bar: MacroBar): void {
    const key = viewerKey(viewer);
    for (const c of this.connections(adventureId))
      if (viewerKey(c.viewer) === key) this.send(c, { type: 'macros', state: bar });
  }

  broadcastCombat(adventureId: string, combat: Combat): void {
    const ctx = this.visibilityContext(adventureId);
    const tokens = this.combatTokens(adventureId, combat);
    const down = tokenDownCheck(tokens);
    const unknown = tokenUnknownCheck(tokens);
    for (const c of this.connections(adventureId))
      this.send(c, {
        type: 'combat',
        state: visibleCombat(
          c.viewer,
          combat,
          combatTokenCheck(c.viewer, tokens, ctx),
          down,
          unknown,
        ),
      });
  }

  /** Figuren der Kampfteilnehmer (für die Sichtprüfung der Initiative-Leiste). */
  private combatTokens(adventureId: string, combat: Combat): Token[] {
    return this.tokensOf(
      adventureId,
      combat.combatants.flatMap((c) => (c.tokenId ? [c.tokenId] : [])),
    );
  }

  /** Erkundungsrunden verteilen, je Verbindung nur bei Änderung (auch wenn sich Sicht oder Name ändern). */
  broadcastCrawl(adventureId: string): void {
    const state = getAdventure(this.db, adventureId)?.crawl ?? null;
    const ctx = this.visibilityContext(adventureId);
    const tokens = this.tokensOf(adventureId, state?.order ?? []);
    for (const c of this.connections(adventureId)) {
      const view = visibleCrawl(c.viewer, state, tokens, combatTokenCheck(c.viewer, tokens, ctx));
      if (this.sentCrawl.get(c) !== JSON.stringify(view))
        this.send(c, { type: 'crawl', state: view });
    }
  }

  private tokensOf(adventureId: string, ids: readonly string[]): Token[] {
    if (ids.length === 0) return [];
    return (
      this.db
        .prepare(
          `SELECT * FROM tokens WHERE adventure_id = ? AND id IN (${ids.map(() => '?').join(',')})`,
        )
        .all(adventureId, ...ids) as Record<string, unknown>[]
    ).map(toToken);
  }

  /**
   * Bleibt ein Kampfteilnehmer im Protokoll SL-Sache? Ja, wenn verdeckt oder wenn seine Figur
   * nicht jeder Spieler sieht (Dunkelheit, Nebel) – sonst verrät die Zeile den Gegner.
   */
  combatantSecret(adventureId: string, c: Pick<Combatant, 'hidden' | 'tokenId'>): boolean {
    if (c.hidden) return true;
    if (!c.tokenId) return false;
    const t = getOne(this.db, 'tokens', toToken, c.tokenId, adventureId);
    // Figuren der Spieler sind kein Geheimnis.
    if (!t || t.ownerPlayerId) return false;
    const ctx = this.visibilityContext(adventureId);
    // Zuschauer zählen mit ihrer Sicht (Augen der Gruppe).
    // Nur Spieler auf der Szene der Figur zählen (Gruppe aufgeteilt); sieht sie dort keiner: geheim.
    const all = this.db
      .prepare('SELECT id, name, spectator FROM players WHERE adventure_id = ?')
      .all(adventureId) as { id: string; name: string; spectator: number }[];
    const players = all.filter((p) => ctx.sceneOf(p.id) === t.sceneId);
    if (players.length === 0) return all.length > 0;
    return players.some((p) => !visibleEntity(this.playerViewer(adventureId, p), 'token', t, ctx));
  }

  /**
   * Initiative-Leiste der Spieler nachziehen, wenn sich ihre Sicht geändert hat
   * (Figur verschwindet im Dunkeln/Nebel oder taucht auf). Sendet nur bei Änderung.
   */
  private refreshCombat(adventureId: string): void {
    const combat = getAdventure(this.db, adventureId)?.combat;
    if (!combat?.active) return;
    const ctx = this.visibilityContext(adventureId);
    const tokens = this.combatTokens(adventureId, combat);
    const down = tokenDownCheck(tokens);
    const unknown = tokenUnknownCheck(tokens);
    for (const c of this.connections(adventureId)) {
      if (c.viewer.role !== 'player') continue;
      const state = visibleCombat(
        c.viewer,
        combat,
        combatTokenCheck(c.viewer, tokens, ctx),
        down,
        unknown,
      );
      if (this.sentCombat.get(c) !== JSON.stringify(state)) this.send(c, { type: 'combat', state });
    }
  }

  /** Geräusch einmal abspielen; mit Szene nur für Spieler dort (die SL hört immer mit). */
  broadcastSfx(adventureId: string, assetId: string, volume: number, sceneId?: string): void {
    const id = newId();
    const reached = new Set<string>();
    const sceneOf = this.sceneResolver(adventureId);
    for (const c of this.connections(adventureId)) {
      const v = c.viewer;
      if (sceneId && v.role === 'player' && sceneOf(v.playerId) !== sceneId) continue;
      this.send(c, { type: 'sfx', id, assetId, volume });
      reached.add(viewerKey(v));
    }
    const sent = this.sentSfx.get(adventureId) ?? [];
    this.sentSfx.set(adventureId, [...sent, { id, reached }].slice(-SENT_SFX_MAX));
  }

  /**
   * Zuletzt gesendete Geräusche und wer sie bekam: Nur diese Personen erfahren vom Abbruch. Je
   * Person statt je Verbindung, denn ein Geräusch läuft nach kurzem Netzausfall weiter.
   */
  private sentSfx = new Map<string, readonly { id: string; reached: ReadonlySet<string> }[]>();

  /** Geräusch bei allen abbrechen, die es bekommen haben; null = alle Geräusche. */
  stopSfx(adventureId: string, id: string | null): void {
    const sent = this.sentSfx.get(adventureId) ?? [];
    const stopped = id === null ? sent : sent.filter((x) => x.id === id);
    for (const c of this.connections(adventureId)) {
      const key = viewerKey(c.viewer);
      if (stopped.some((x) => x.reached.has(key))) this.send(c, { type: 'sfx.stop', id });
    }
    this.sentSfx.set(
      adventureId,
      sent.filter((x) => !stopped.includes(x)),
    );
  }

  broadcastPresence(adventureId: string): void {
    const online = this.online(adventureId);
    for (const c of this.connections(adventureId)) this.send(c, { type: 'presence', online });
  }

  /** Schließt Verbindungen, z. B. wenn ein Abenteuer gelöscht oder der Einladungslink erneuert wurde. */
  closeWhere(adventureId: string, pred: (c: Conn) => boolean, code: number, reason: string): void {
    for (const c of this.connections(adventureId)) if (pred(c)) c.ws.close(code, reason);
  }

  /** Schließt an allen Tischen Verbindungen, deren Anmeldung nicht mehr gilt. */
  closeAll(pred: (c: Conn) => boolean): void {
    for (const id of this.rooms.keys())
      this.closeWhere(id, pred, SESSION_ENDED, 'Anmeldung beendet');
  }
}
