import type { Picks } from './mapThings';
import { forgetShared, markSharedSeen, newlyShared } from './sharedNotes';
import { create } from 'zustand';
import { NO_SPEECH, useSpeechShown, withSpeech, type SpeechState } from './speech';
import type {
  HistoryState,
  SheetLogEntry,
  Adventure,
  Asset,
  AudioState,
  Character,
  ClientMessage,
  Combat,
  Crawl,
  Below,
  Explored,
  CalendarData,
  GameTime,
  EntityKind,
  HouseRule,
  LoreEntry,
  PlayerNote,
  Handout,
  Me,
  Message,
  Note,
  Player,
  RollTable,
  TableProposal,
  Clock,
  Deck,
  Encounter,
  GridType,
  Prefab,
  JournalEntry,
  CompendiumEntry,
  Drawing,
  RulerLine,
  Scene,
  ServerMessage,
  Token,
  CoverChoice,
  FireMode,
  Stage,
  Advantage,
  TableFrame,
  TableView,
} from '@vtt/shared';

import { queueAsk, type DiceAsk } from './handDice';
import {
  EMPTY_COMBAT,
  EMPTY_MACROS,
  EMPTY_PARTY,
  localizeError,
  type LootInput,
  type PropBox,
  LIGHT_PRESETS,
  type LightLook,
  type SceneLight,
  type MacroBar,
  type SceneAudioMap,
  type PlayingLoop,
  type SoundTile,
  type PartyStash,
  type ItemOffer,
  type Shop,
  type EffectTemplate,
  type PlanStep,
  type Quest,
  type Boundary,
  type SafetyCard,
  type SeatReturn,
  type SheetTemplate,
  prefabTurnStep,
  registerTemplates,
  snapTurn,
  APP_VERSION,
  type Session,
  type SessionPoll,
  DEFAULT_TABLE_VIEW,
} from '@vtt/shared';
import { lang } from '../i18n';

/** Reiter der Seitenleiste. */
export type SidebarTab =
  | 'log'
  | 'combat'
  | 'handouts'
  | 'characters'
  | 'journal'
  | 'compendium'
  | 'audio'
  | 'scene'
  | 'notes'
  | 'tables'
  | 'players'
  | 'party';

/** Suchtreffer, den der passende Reiter aufschlagen soll. */
export interface Reveal {
  tab: SidebarTab;
  id: string;
}

/** Aktives Kartenwerkzeug; `pan` = verschieben und Figuren ziehen. */
export type DrawTool =
  | 'draw-free'
  | 'draw-line'
  | 'draw-rect'
  | 'draw-circle'
  | 'draw-cone'
  | 'draw-burst'
  | 'draw-darkness'
  | 'draw-text';
export type MapTool =
  | 'pan'
  | 'select'
  | 'ruler'
  | 'pointer'
  | 'fog-reveal-rect'
  | 'fog-hide-rect'
  | 'fog-reveal-poly'
  | 'fog-hide-poly'
  | 'fog-reveal-brush'
  | 'fog-hide-brush'
  | 'fog-reveal-cell'
  | 'fog-hide-cell'
  | 'travel-go'
  | 'travel-terrain'
  | 'wall'
  | 'door'
  | 'region-rect'
  | 'region-poly'
  | 'plate-link'
  | 'pin'
  | 'loot'
  | 'prop'
  | 'light'
  | 'area-place'
  | 'grid-align'
  | 'map-scan'
  | 'prefab-frame'
  | 'prefab-place'
  | 'table-screen'
  | DrawTool
  | 'draw-erase';

/** Stelle, auf die jemand gerade zeigt. */
export interface PointerSpot {
  sceneId: string;
  at: { x: number; y: number };
  seen: number;
}

/** Offene Kartennotiz: vorhandene (ID) oder neue an einer Kartenstelle. */
export type PinOpen = { id: string } | { x: number; y: number } | null;
/** Offene Beute: vorhandene (ID) oder neue mit Vorgaben (Kartenstelle, NSC). */
export type LootOpen = { id: string } | { draft: LootInput } | null;

/** Aufgezogener Rahmen für einen neuen Baustein (nur SL): was darin liegt. */
export interface PrefabDraft {
  sceneId: string;
  tokenIds: string[];
  drawingIds: string[];
  regionIds: string[];
  propIds: string[];
  lightIds: string[];
  walls: [number, number, number, number][];
  doorIds: string[];
  pinIds: string[];
  lootIds: string[];
}

/** Nebel-Pinsel (Aufdecken oder Zudecken)? */
export const isBrushTool = (tool: MapTool): boolean => tool.endsWith('-brush');

/** Fertig eingestellte Zauberfläche ohne Stelle. */
export type AreaDraft = Omit<Extract<ClientMessage, { type: 'area.cast' }>, 'at'>;

export interface DrawStyle {
  color: string;
  width: number;
  /** Nur für die Spielleitung sichtbar. */
  gmOnly: boolean;
}

export type Status =
  'idle' | 'connecting' | 'online' | 'offline' | 'denied' | 'gone' | 'kicked' | 'full';

type Rec<T> = Record<string, T>;
type PlacedThing = { id: string; x: number; y: number };

export interface GameState {
  status: Status;
  me: Me | null;
  adventure: Adventure | null;
  players: Rec<Player>;
  scenes: Rec<Scene>;
  tokens: Rec<Token>;
  /** Stand von `tokens`, der nur Schaden/Heilung zurücknahm: kein Treffer- oder Heileffekt. */
  quietTokens: Rec<Token> | null;
  handouts: Rec<Handout>;
  notes: Rec<Note>;
  characters: Rec<Character>;
  assets: Rec<Asset>;
  rollTables: Rec<RollTable>;
  drawings: Rec<Drawing>;
  clocks: Rec<Clock>;
  decks: Rec<Deck>;
  journal: Rec<JournalEntry>;
  /** Eigene Notizen (SL: von Spielern geteilte). */
  playerNotes: Rec<PlayerNote>;
  lore: Rec<LoreEntry>;
  houseRules: Rec<HouseRule>;
  compendium: Rec<CompendiumEntry>;
  encounters: Rec<Encounter>;
  /** Bausteine (nur SL). */
  prefabs: Rec<Prefab>;
  messages: Message[];
  audio: AudioState | null;
  combat: Combat;
  /** Erkundungsrunden; null = keine. */
  crawl: Crawl | null;
  /** Spielzeit (Spieler: null, solange verdeckt). */
  time: GameTime | null;
  /** Kalender der Spielwelt (Spieler: null, solange verdeckt). */
  calendar: CalendarData | null;
  /** Gruppenkasse und Gruppeninventar. */
  party: PartyStash;
  /** Offene Angebote (eigene, als Geber oder Empfänger). */
  offers: ItemOffer[];
  /** Händler (Spieler: nur offene). */
  shops: Shop[];
  /** Aufgaben der Gruppe (Spieler: nur freigegebene). */
  quests: Quest[];
  /** Linien und Schleier (alle). */
  boundaries: Boundary[];
  /** Eigene Bogen-Vorlagen; auch bei `getTemplate` angemeldet. */
  sheetTemplates: SheetTemplate[];
  /** Offene X-Karte (nur SL). */
  safetyCard: SafetyCard | null;
  /** Anfragen „Zurück an den Tisch“ (nur Besitzer). */
  seatReturns: SeatReturn[];
  /** Der Server hat die eigene X-Karte angenommen. */
  safetySent: boolean;
  /** Ablaufplan (nur SL, sonst leer). */
  plan: PlanStep[];
  /** Vorlagen für eigene Effekte (nur SL, sonst leer). */
  effectTemplates: EffectTemplate[];
  /** Nächste Sitzung mit Zu-/Absagen. */
  schedule: Session | null;
  sessionPoll: SessionPoll | null;
  /** Eigene Makroleiste (zehn Plätze). */
  macros: MacroBar;
  /** Eigene Spuren der Teilgruppen (nur SL, sonst leer). */
  sceneAudio: SceneAudioMap;
  /** Klangbrett (nur SL, sonst leer). */
  soundboard: SoundTile[];
  /** Erkundeter Nebel des Spielers auf der aktiven Szene. */
  explored: Explored | null;
  /** Blick durch Öffnungen im Boden (nur Spieler, vom Server gefiltert). */
  below: Below | null;
  online: string[];
  /** Rückgängig-/Wiederholen-Schritte der SL (Server zählt). */
  history: HistoryState;
  /** Zuletzt angeforderter Verlauf eines Bogens. */
  sheetLog: { characterId: string; entries: SheetLogEntry[] } | null;
  /** serverzeit − lokale Zeit in ms */
  serverOffset: number;
  /** Der Server läuft in anderer Version als dieser Tab. */
  outdated: boolean;
  errors: { id: number; text: string }[];
  /** Eigene Würfe, die auf die Augen echter Würfel warten (lib/handDice.ts). */
  handAsks: DiceAsk[];
  /** Handouts, die seit dem letzten Öffnen des Reiters neu sichtbar wurden. */
  unseenHandouts: string[];
  /** Personen und Orte, die seit dem letzten Öffnen des Tagebuchs aufgedeckt wurden. */
  unseenLore: string[];
  /** SL: von Spielern neu geteilte Notizen, die sie noch nicht gesehen hat. */
  unseenNotes: string[];
  /** SL: offener Vorschlag aus einer Zufallstabelle (noch nicht übernommen). */
  tableResult: TableProposal | null;
  /** Letzter Beutewurf fürs Beutefenster (getrennt: Ein offener Vorschlag bleibt stehen). */
  lootRoll: TableProposal | null;
  /** Lokal: Szene, Reiter und weggeklickte Bühne der SL, solange sie die Spieleransicht zeigt. */
  gmPlace: Pick<GameState, 'viewSceneId' | 'sidebarTab' | 'stageDismissed'> | null;
  /** Lokal: welche Szene der Spielleiter gerade bearbeitet. */
  viewSceneId: string | null;
  /** Lokal (SL): Stockwerk darunter durchscheinen lassen. */
  floorGhost: boolean;
  selectedTokenId: string | null;
  /** Lokal: alle ausgewählten Figuren (Umschalt+Klick, Rahmen), enthält `selectedTokenId`. */
  selectedTokenIds: string[];
  /** Dazu ausgewählte Objekte und Lichter (nur SL). */
  picks: Picks | null;
  /** Lokal: Deckung der Angriffsziele (`auto` = aus Wänden). */
  attackCover: CoverChoice;
  /** Lokal: Bonus-/Strafwürfel bzw. Schritte zu 20 % für den nächsten Prozentangriff. */
  attackSteps: number;
  /** Lokal: Feuerart für den nächsten Prozentangriff (null = ein Schuss). */
  attackFire: FireMode | null;
  /** Lokal: Vorteil/Nachteil für den nächsten Wurf (Würfelfeld und Makros). */
  rollMode: Advantage;
  /** Lokal: offener Reiter der Seitenleiste. */
  sidebarTab: SidebarTab;
  /** Lokal: Suchtreffer, den der Reiter noch aufschlagen muss (null = erledigt). */
  reveal: Reveal | null;
  sfx: { id: string; assetId: string; volume: number; n: number } | null;
  /** Zuletzt abgebrochenes Geräusch (`id` null = alle). */
  sfxStop: { id: string | null; n: number } | null;
  /** Laufende Schleifen des Klangbretts. */
  loops: PlayingLoop[];
  mapTool: MapTool;
  /** Zauberfläche, die der nächste Klick auf die Karte setzt. */
  areaDraft: AreaDraft | null;
  /** Liegende Fläche, die gerade versetzt wird (Werkzeug `area-place`). */
  areaMoveId: string | null;
  /** Lokal (SL): Inhalt des nächsten Bausteins; Baustein, den der nächste Klick setzt. */
  prefabDraft: PrefabDraft | null;
  /** Gewähltes Objekt (Werkzeug „Objekte“) und ob es am Raster einrastet. */
  propId: string | null;
  propSnap: boolean;
  /** Hebel verbinden: Der nächste Klick wählt, was das Objekt schaltet. */
  propLink: boolean;
  /** Gewähltes festes Licht (Werkzeug „Lichter“) und Einstellungen für das nächste neue. */
  lightId: string | null;
  lightLook: LightLook;
  prefabPlaceId: string | null;
  /** Drehung des Bausteins, der gerade gesetzt wird (Grad im Uhrzeigersinn). */
  prefabTurn: number;
  /** Lokal (SL): Region im Bearbeitungsfeld. */
  selectedRegionId: string | null;
  /** Lokal: offene Kartennotiz (ID) oder neue an einer Kartenstelle (SL). */
  pinOpen: PinOpen;
  /** Lokal: Regelhilfe offen; `keys` = nur diese Einträge zeigen (leer = alles). */
  rulesOpen: { keys: readonly string[] } | null;
  lootOpen: LootOpen;
  /** Zählt geöffnete Beute: jede beginnt mit frischem Formular. */
  lootSeq: number;
  drawStyle: DrawStyle;
  /** Pinseldurchmesser für den Nebel in Feldern. */
  fogBrush: number;
  /** Raster ausrichten: Felder je Seite im aufgezogenen Rahmen. */
  alignCells: number;
  /** Zuletzt empfangenes Kartensignal; `n` zählt hoch, damit gleiche Pings erkannt werden. */
  ping: {
    from: string;
    sceneId: string;
    x: number;
    y: number;
    focus: boolean;
    zoom: number | null;
    n: number;
  } | null;
  /** Bühne: von der SL gezeigtes Bild (null = keins). */
  stage: Stage | null;
  /** Tisch-Bildschirm: Ausschnitt und Drehung (SL und Zuschauer). */
  tableView: TableView;
  /** Verbundene Tisch-Bildschirme (nur SL). */
  tableFrames: TableFrame[];
  /** Sprechblasen und großes Gesprächsbild (flüchtig). */
  speech: SpeechState;
  /** Lokal weggeklickte Bühne (deren `n`). */
  stageDismissed: number;
  /** Geteilte Lineale anderer Teilnehmer, nach Absender. */
  rulers: Rec<{ sceneId: string; line: RulerLine }>;
  /** Zeigestöcke (auch der eigene) nach Absender; `seen` = zuletzt gehört (`Date.now()`). */
  pointers: Rec<PointerSpot>;
  /** Eigenes Lineal für alle sichtbar machen. */
  shareRuler: boolean;
  /** Zuletzt empfangener Bewegungspfad je Figur (zum Abgleiten); `n` zählt hoch. */
  tokenPaths: Rec<{ points: { x: number; y: number }[]; n: number }>;
  /** Seit dem Laden gesehene, nicht zurückgenommene Bewegungen je Figur (Knopf „zurücknehmen“). */
  moveCounts: Rec<number>;

  apply(msg: ServerMessage): void;
  setStatus(s: Status): void;
  dismissError(id: number): void;
  /** Fehler aus REST-Aufrufen als Hinweis anzeigen. */
  pushError(text: string): void;
  markHandoutsSeen(): void;
  markLoreSeen(): void;
  markNotesSeen(): void;
  /** Bühne nur bei mir schließen. */
  /** Gesprächsbild schließen (nur dieses, nicht ein inzwischen neues). */
  endTalk(messageId: string): void;
  dismissStage(): void;
  setTableResult(r: GameState['tableResult']): void;
  setViewScene(id: string | null): void;
  /** `additive`: Figur zur Auswahl hinzufügen bzw. wieder herausnehmen (Umschalt+Klick). */
  selectToken(id: string | null, additive?: boolean): void;
  /** Mehrere Figuren auswählen (z. B. alle in einer Zauberfläche), dazu Objekte und Lichter. */
  selectTokens(ids: string[], picks?: Picks | null): void;
  setSidebarTab(tab: SidebarTab): void;
  /** Reiter öffnen und dort den Eintrag aufschlagen. */
  revealItem(target: Reveal): void;
  clearReveal(): void;
  setFloorGhost(on: boolean): void;
  setMapTool(tool: MapTool): void;
  setRollMode(mode: Advantage): void;
  placeArea(draft: AreaDraft): void;
  startAreaMove(id: string): void;
  setPrefabDraft(draft: PrefabDraft | null): void;
  selectProp(id: string | null): void;
  setPropSnap(on: boolean): void;
  setPropLink(on: boolean): void;
  /** Wählt ein Licht; neue Lichter übernehmen seine Einstellungen. */
  selectLight(light: SceneLight | null): void;
  setLightLook(patch: Partial<LightLook>): void;
  /** Neuen Ort sofort zeigen, bis der Server ihn bestätigt. */
  moveLightLocal(sceneId: string, id: string, at: { x: number; y: number }): void;
  /** Gemeinsam Gezogenes sofort zeigen, bis der Server es bestätigt. */
  moveThingsLocal(sceneId: string, spots: { props: PlacedThing[]; lights: PlacedThing[] }): void;
  /** Lage sofort zeigen, bis der Server sie bestätigt. */
  placePropLocal(sceneId: string, id: string, box: PropBox): void;
  placePrefab(id: string): void;
  /** Baustein vor dem Setzen um einen Schritt weiterdrehen. */
  turnPrefab(grid: GridType): void;
  selectRegion(id: string | null): void;
  openPin(pin: PinOpen): void;
  openRules(keys?: readonly string[]): void;
  closeRules(): void;
  openLoot(loot: LootOpen): void;
  setFogBrush(cells: number): void;
  setAlignCells(cells: number): void;
  setDrawStyle(patch: Partial<DrawStyle>): void;
  setShareRuler(on: boolean): void;
  /** Optimistische Bewegung während des Ziehens. */
  moveTokenLocal(id: string, x: number, y: number): void;
  /** Spieleransicht betreten/verlassen: Auswahl, Werkzeug und Offenes der anderen Sicht vergessen. */
  switchView(preview: boolean): void;
  reset(): void;
}

const byId = <T extends { id: string }>(items: T[]): Rec<T> =>
  Object.fromEntries(items.map((i) => [i.id, i]));

const keyOf: Record<Exclude<EntityKind, 'adventure'>, keyof GameState> = {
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

let errorSeq = 0;

const empty = {
  status: 'idle' as Status,
  me: null,
  adventure: null,
  players: {},
  scenes: {},
  tokens: {},
  quietTokens: null,
  handouts: {},
  notes: {},
  characters: {},
  assets: {},
  rollTables: {},
  drawings: {},
  clocks: {},
  decks: {},
  journal: {},
  playerNotes: {},
  lore: {},
  houseRules: {},
  compendium: {},
  encounters: {},
  prefabs: {},
  messages: [],
  audio: null,
  combat: EMPTY_COMBAT,
  crawl: null,
  time: null,
  calendar: null,
  party: EMPTY_PARTY,
  offers: [],
  shops: [],
  quests: [],
  boundaries: [],
  sheetTemplates: [],
  safetyCard: null,
  seatReturns: [],
  safetySent: false,
  plan: [],
  effectTemplates: [],
  schedule: null,
  sessionPoll: null,
  macros: EMPTY_MACROS,
  sceneAudio: {},
  soundboard: [],
  explored: null,
  below: null,
  online: [],
  history: { undo: 0, redo: 0 },
  sheetLog: null,
  serverOffset: 0,
  outdated: false,
  errors: [],
  handAsks: [],
  unseenHandouts: [],
  unseenLore: [],
  unseenNotes: [],
  tableResult: null,
  lootRoll: null,
  gmPlace: null as GameState['gmPlace'],
  viewSceneId: null,
  floorGhost: false,
  selectedTokenId: null,
  selectedTokenIds: [],
  picks: null as Picks | null,
  attackCover: 'auto' as CoverChoice,
  attackSteps: 0,
  attackFire: null as FireMode | null,
  rollMode: 'normal' as Advantage,
  sidebarTab: 'log' as SidebarTab,
  reveal: null as Reveal | null,
  sfx: null,
  sfxStop: null,
  loops: [],
  mapTool: 'pan' as MapTool,
  areaDraft: null as AreaDraft | null,
  areaMoveId: null as string | null,
  prefabDraft: null as PrefabDraft | null,
  propId: null as string | null,
  propSnap: true,
  propLink: false,
  lightId: null as string | null,
  lightLook: LIGHT_PRESETS.torch,
  prefabPlaceId: null as string | null,
  prefabTurn: 0,
  selectedRegionId: null as string | null,
  pinOpen: null as PinOpen,
  rulesOpen: null as { keys: readonly string[] } | null,
  lootOpen: null as LootOpen,
  lootSeq: 0,
  drawStyle: { color: '#c0392b', width: 4, gmOnly: false } as DrawStyle,
  fogBrush: 2,
  alignCells: 1,
  ping: null as GameState['ping'],
  stage: null as Stage | null,
  stageDismissed: 0,
  speech: NO_SPEECH,
  tableView: DEFAULT_TABLE_VIEW,
  tableFrames: [] as TableFrame[],
  rulers: {} as Rec<{ sceneId: string; line: RulerLine }>,
  pointers: {} as Rec<PointerSpot>,
  shareRuler: false,
  tokenPaths: {} as GameState['tokenPaths'],
  moveCounts: {} as Rec<number>,
};

/** Was beim Wechsel zwischen SL-Sicht und Spieleransicht nicht mitkommt. */
const FORGET_ON_SWITCH = {
  handAsks: [],
  selectedTokenId: null,
  selectedTokenIds: [],
  picks: null,
  selectedRegionId: null,
  mapTool: 'pan',
  areaDraft: null,
  areaMoveId: null,
  prefabDraft: null,
  propId: null,
  propLink: false,
  lightId: null,
  prefabPlaceId: null,
  pinOpen: null,
  rulesOpen: null,
  lootOpen: null,
  reveal: null,
  tableResult: null,
  lootRoll: null,
  unseenHandouts: [],
  unseenLore: [],
  unseenNotes: [],
  ping: null,
  tokenPaths: {},
  moveCounts: {},
} satisfies Partial<GameState>;

/** Auswahl auf noch vorhandene Figuren kürzen; Hauptauswahl bleibt oder wird die letzte übrige. */
function keptSelection(
  prev: Pick<GameState, 'selectedTokenId' | 'selectedTokenIds'>,
  tokens: readonly { id: string }[],
): Pick<GameState, 'selectedTokenId' | 'selectedTokenIds'> {
  const ids = prev.selectedTokenIds.filter((id) => tokens.some((x) => x.id === id));
  const keep = prev.selectedTokenId !== null && ids.includes(prev.selectedTokenId);
  return {
    selectedTokenIds: ids,
    selectedTokenId: keep ? prev.selectedTokenId : (ids.at(-1) ?? null),
  };
}

export const useGame = create<GameState>((set, get) => ({
  ...empty,

  apply(msg) {
    switch (msg.type) {
      case 'snapshot': {
        const s = msg.state;
        const prev = get();
        const known = new Set(Object.keys(prev.handouts));
        const unseen =
          s.me.role === 'player' && prev.me
            ? s.handouts.filter((h) => !known.has(h.id)).map((h) => h.id)
            : [];
        const unseenLore =
          s.me.role === 'player' && prev.me
            ? (s.lore ?? []).filter((e) => !prev.lore[e.id]).map((e) => e.id)
            : [];
        const viewSceneId =
          s.me.role === 'gm' && prev.viewSceneId && s.scenes.some((x) => x.id === prev.viewSceneId)
            ? prev.viewSceneId
            : firstView(s.adventure.activeSceneId, s.me.role, s.scenes);
        registerTemplates(s.adventure.id, s.sheetTemplates ?? []);
        set({
          status: 'online',
          me: s.me,
          adventure: s.adventure,
          players: byId(s.players),
          scenes: byId(s.scenes),
          tokens: byId(s.tokens),
          handouts: byId(s.handouts),
          notes: byId(s.notes),
          characters: byId(s.characters),
          assets: byId(s.assets),
          rollTables: byId(s.rollTables),
          drawings: byId(s.drawings),
          clocks: byId(s.clocks),
          decks: byId(s.decks),
          journal: byId(s.journal),
          playerNotes: byId(s.playerNotes ?? []),
          lore: byId(s.lore ?? []),
          houseRules: byId(s.houseRules ?? []),
          compendium: byId(s.compendium),
          encounters: byId(s.encounters),
          prefabs: byId(s.prefabs ?? []),
          messages: s.messages,
          audio: s.audio,
          combat: s.combat,
          crawl: s.crawl ?? null,
          time: s.time,
          calendar: s.calendar ?? null,
          party: s.party ?? EMPTY_PARTY,
          offers: s.offers ?? [],
          shops: s.shops ?? [],
          quests: s.quests ?? [],
          boundaries: s.boundaries ?? [],
          sheetTemplates: s.sheetTemplates ?? [],
          plan: s.plan ?? [],
          effectTemplates: s.effectTemplates ?? [],
          schedule: s.schedule ?? null,
          sessionPoll: s.sessionPoll ?? null,
          macros: s.macros ?? EMPTY_MACROS,
          sceneAudio: s.sceneAudio ?? {},
          soundboard: s.soundboard ?? [],
          loops: s.loops ?? [],
          explored: s.explored ?? null,
          below: s.below ?? null,
          online: s.online,
          outdated: s.version !== undefined && s.version !== APP_VERSION,
          serverOffset: s.serverTime - Date.now(),
          viewSceneId,
          rulers: {},
          // Bühne ist flüchtig: Server schickt sie nach dem Snapshot erneut, falls offen.
          stage: null,
          speech: NO_SPEECH,
          unseenHandouts: [...new Set([...prev.unseenHandouts, ...unseen])],
          unseenLore: [...new Set([...prev.unseenLore, ...unseenLore])],
          unseenNotes:
            s.me.role === 'gm'
              ? newlyShared(
                  s.adventure.id,
                  (s.playerNotes ?? []).map((n) => n.id),
                )
              : [],
          ...keptSelection(prev, s.tokens),
        });
        return;
      }
      case 'upsert': {
        if (msg.kind === 'adventure') {
          const adv = msg.item;
          const st = get();
          set({
            adventure: adv,
            rulers: {},
            viewSceneId:
              st.me?.role === 'gm' ? (st.viewSceneId ?? adv.activeSceneId) : adv.activeSceneId,
          });
          return;
        }
        const key = keyOf[msg.kind];
        const current = get()[key] as Rec<{ id: string }>;
        const patch: Partial<GameState> = {
          [key]: { ...current, [msg.item.id]: msg.item },
        } as Partial<GameState>;
        if (msg.kind === 'token' && msg.quiet) patch.quietTokens = patch.tokens;
        if (msg.kind === 'handout' && get().me?.role === 'player' && !current[msg.item.id]) {
          patch.unseenHandouts = [...get().unseenHandouts, msg.item.id];
        }
        if (msg.kind === 'lore' && get().me?.role === 'player' && !current[msg.item.id])
          patch.unseenLore = [...get().unseenLore, msg.item.id];
        if (msg.kind === 'playerNote' && get().me?.role === 'gm' && !current[msg.item.id])
          patch.unseenNotes = [...get().unseenNotes, msg.item.id];
        // Figur hat das gezeigte Stockwerk verlassen: nicht unsichtbar ausgewählt lassen, sonst
        // träfen Schaden und Zauber sie weiter mit.
        if (msg.kind === 'token' && get().selectedTokenIds.includes(msg.item.id)) {
          const before = (current as Rec<Token>)[msg.item.id];
          const { sceneId } = msg.item as Token;
          if (before && before.sceneId !== sceneId && sceneId !== shownSceneId(get()))
            Object.assign(
              patch,
              keptSelection(
                get(),
                Object.values(current).filter((x) => x.id !== msg.item.id),
              ),
            );
        }
        if (msg.kind === 'scene' && get().me?.role === 'gm' && !get().viewSceneId)
          patch.viewSceneId = msg.item.id;
        set(patch);
        return;
      }
      case 'remove': {
        if (msg.kind === 'adventure') return;
        const key = keyOf[msg.kind];
        const current = { ...(get()[key] as Rec<unknown>) };
        if (!(msg.id in current)) return;
        delete current[msg.id];
        const patch: Partial<GameState> = { [key]: current } as Partial<GameState>;
        if (msg.kind === 'token' && get().selectedTokenIds.includes(msg.id)) {
          Object.assign(patch, keptSelection(get(), Object.values(current) as { id: string }[]));
        }
        if (msg.kind === 'scene' && get().viewSceneId === msg.id)
          patch.viewSceneId = firstView(
            get().adventure?.activeSceneId ?? null,
            get().me?.role,
            Object.values(current) as Scene[],
          );
        if (msg.kind === 'handout')
          patch.unseenHandouts = get().unseenHandouts.filter((h) => h !== msg.id);
        if (msg.kind === 'lore') patch.unseenLore = get().unseenLore.filter((id) => id !== msg.id);
        if (msg.kind === 'playerNote' && get().me?.role === 'gm') {
          patch.unseenNotes = get().unseenNotes.filter((id) => id !== msg.id);
          forgetShared(get().adventure?.id ?? '', msg.id);
        }
        set(patch);
        return;
      }
      case 'message': {
        // Gleiche ID = Aktualisierung (z. B. Rettungswürfe eines Zaubers).
        const list = get().messages;
        const at = list.findIndex((m) => m.id === msg.item.id);
        if (at >= 0) set({ messages: list.map((m, i) => (i === at ? msg.item : m)) });
        else set({ messages: [...list.slice(-499), msg.item] });
        return;
      }
      case 'audio':
        set({
          audio: msg.state,
          sceneAudio: msg.scenes ?? {},
          serverOffset: msg.serverTime - Date.now(),
        });
        return;
      case 'combat':
        set({ combat: msg.state });
        return;
      case 'crawl':
        set({ crawl: msg.state });
        return;
      case 'party':
        set({ party: msg.state });
        break;
      case 'offers':
        set({ offers: msg.state });
        break;
      case 'shops':
        set({ shops: msg.state });
        break;
      case 'quests':
        set({ quests: msg.state });
        break;
      case 'boundaries':
        set({ boundaries: msg.state });
        break;
      case 'sheetTemplates': {
        const adventureId = get().adventure?.id;
        if (adventureId) registerTemplates(adventureId, msg.state);
        set({ sheetTemplates: msg.state });
        break;
      }
      case 'safety.card':
        set({ safetyCard: msg.card });
        break;
      case 'returns':
        set({ seatReturns: msg.state });
        break;
      case 'safety.sent':
        set({ safetySent: true });
        break;
      case 'effectTemplates':
        set({ effectTemplates: msg.state });
        break;
      case 'plan':
        set({ plan: msg.state });
        break;
      case 'schedule':
        set({ schedule: msg.state });
        return;
      case 'schedule.poll':
        set({ sessionPoll: msg.state });
        return;
      case 'soundboard':
        set({ soundboard: msg.state });
        return;
      case 'macros':
        set({ macros: msg.state });
        return;
      case 'calendar':
        set({ calendar: msg.state });
        return;
      case 'time':
        set({ time: msg.state });
        return;
      case 'stage':
        set({ stage: msg.stage });
        return;
      case 'speech':
        if (useSpeechShown.getState().on)
          set({ speech: withSpeech(get().speech, msg.speech, get().messages, Date.now()) });
        return;
      case 'tableView':
        set({ tableView: msg.state });
        return;
      case 'tableFrames':
        set({ tableFrames: msg.state });
        return;
      case 'ping': {
        const { type: _t, ...p } = msg;
        set({ ping: { ...p, n: (get().ping?.n ?? 0) + 1 } });
        return;
      }
      case 'tokenPath': {
        const st = get();
        const count = Math.max(0, (st.moveCounts[msg.id] ?? 0) + (msg.undo ? -1 : 1));
        set({
          tokenPaths: {
            ...st.tokenPaths,
            [msg.id]: { points: msg.points, n: (st.tokenPaths[msg.id]?.n ?? 0) + 1 },
          },
          moveCounts: { ...st.moveCounts, [msg.id]: count },
        });
        return;
      }
      case 'ruler': {
        const { [msg.from]: _old, ...rest } = get().rulers;
        set({
          rulers: msg.line
            ? { ...rest, [msg.from]: { sceneId: msg.sceneId, line: msg.line } }
            : rest,
        });
        return;
      }
      case 'pointer': {
        const { [msg.from]: _old, ...rest } = get().pointers;
        set({
          pointers: msg.at
            ? { ...rest, [msg.from]: { sceneId: msg.sceneId, at: msg.at, seen: Date.now() } }
            : rest,
        });
        return;
      }
      case 'sfx':
        set({
          sfx: {
            id: msg.id,
            assetId: msg.assetId,
            volume: msg.volume,
            n: (get().sfx?.n ?? 0) + 1,
          },
        });
        return;
      case 'sfx.stop':
        set({ sfxStop: { id: msg.id, n: (get().sfxStop?.n ?? 0) + 1 } });
        return;
      case 'loops':
        set({ loops: msg.state });
        return;
      case 'explored':
        set({ explored: msg.explored });
        return;
      case 'below':
        set({ below: msg.below });
        return;
      case 'presence': {
        // Lineale von Teilnehmern, die gegangen sind, verschwinden.
        const rulers = Object.fromEntries(
          Object.entries(get().rulers).filter(([from]) => msg.online.includes(from)),
        );
        set({ online: msg.online, rulers });
        return;
      }
      case 'history':
        set({ history: { undo: msg.undo, redo: msg.redo } });
        return;
      case 'sheetLog':
        set({ sheetLog: { characterId: msg.characterId, entries: msg.entries } });
        return;
      case 'dice.ask':
        set((s) => ({ handAsks: queueAsk(s.handAsks, msg) }));
        return;
      case 'tableResult': {
        const { type: _t, ...r } = msg;
        set(r.loot ? { lootRoll: r } : { tableResult: r });
        return;
      }
      case 'encounterPlaced':
        get().setViewScene(msg.sceneId);
        // Inzwischen neu gewürfelt? Dann bleibt das neue Ergebnis stehen.
        if (get().tableResult?.resultId === msg.resultId) set({ tableResult: null });
        return;
      case 'error':
        set({
          errors: [...get().errors.slice(-4), { id: ++errorSeq, text: localizeError(msg, lang) }],
        });
        return;
    }
  },

  setStatus: (status) => set({ status }),
  dismissError: (id) => set({ errors: get().errors.filter((e) => e.id !== id) }),
  pushError: (text) => set({ errors: [...get().errors.slice(-4), { id: ++errorSeq, text }] }),
  markHandoutsSeen: () => set({ unseenHandouts: [] }),
  markLoreSeen: () => set({ unseenLore: [] }),
  markNotesSeen: () => {
    markSharedSeen(get().adventure?.id ?? '', get().unseenNotes);
    set({ unseenNotes: [] });
  },
  endTalk: (messageId) =>
    set((s) =>
      s.speech.talk?.messageId === messageId ? { speech: { ...s.speech, talk: null } } : s,
    ),
  dismissStage: () => set((s) => ({ stageDismissed: s.stage?.n ?? s.stageDismissed })),
  setTableResult: (tableResult) => set({ tableResult }),
  setViewScene: (viewSceneId) =>
    set({ viewSceneId, selectedTokenId: null, selectedTokenIds: [], picks: null }),
  selectToken: (id, additive = false) => {
    if (id === null) return set({ selectedTokenId: null, selectedTokenIds: [], picks: null });
    if (!additive) return set({ selectedTokenId: id, selectedTokenIds: [id], picks: null });
    const ids = get().selectedTokenIds;
    if (!ids.includes(id)) return set({ selectedTokenId: id, selectedTokenIds: [...ids, id] });
    const rest = ids.filter((x) => x !== id);
    set({ selectedTokenId: rest.at(-1) ?? null, selectedTokenIds: rest });
  },
  selectTokens: (ids, picks = null) =>
    set({ selectedTokenId: ids.at(-1) ?? null, selectedTokenIds: ids, picks }),
  setSidebarTab: (sidebarTab) => set({ sidebarTab, reveal: null }),
  revealItem: (reveal) => set({ sidebarTab: reveal.tab, reveal }),
  clearReveal: () => set({ reveal: null }),
  setFloorGhost: (floorGhost) => set({ floorGhost }),
  setRollMode: (rollMode) => set({ rollMode }),
  setMapTool: (mapTool) =>
    set({
      mapTool,
      areaDraft: null,
      areaMoveId: null,
      prefabPlaceId: null,
      propId: null,
      propLink: false,
      lightId: null,
    }),
  placeArea: (areaDraft) =>
    set({ areaDraft, areaMoveId: null, prefabPlaceId: null, mapTool: 'area-place' }),
  setPrefabDraft: (prefabDraft) => set({ prefabDraft }),
  selectProp: (propId) => set({ propId, propLink: false }),
  setPropSnap: (propSnap) => set({ propSnap }),
  setPropLink: (propLink) => set({ propLink }),
  selectLight: (light) => {
    if (!light) return set({ lightId: null });
    const { kind, radius, color, flicker } = light;
    set({ lightId: light.id, lightLook: { kind, radius, color, flicker } });
  },
  setLightLook: (patch) => set((s) => ({ lightLook: { ...s.lightLook, ...patch } })),
  moveLightLocal: (sceneId, id, at) =>
    set((s) => {
      const scene = s.scenes[sceneId];
      if (!scene) return s;
      const lights = scene.lights.map((l) => (l.id === id ? { ...l, ...at } : l));
      return { scenes: { ...s.scenes, [sceneId]: { ...scene, lights } } };
    }),
  moveThingsLocal: (sceneId, spots) =>
    set((s) => {
      const scene = s.scenes[sceneId];
      if (!scene) return s;
      const place = <T extends PlacedThing>(list: T[], to: PlacedThing[]): T[] =>
        list.map((o) => ({ ...o, ...to.find((p) => p.id === o.id) }));
      const props = place(scene.props, spots.props);
      const lights = place(scene.lights, spots.lights);
      return { scenes: { ...s.scenes, [sceneId]: { ...scene, props, lights } } };
    }),
  placePropLocal: (sceneId, id, box) =>
    set((s) => {
      const scene = s.scenes[sceneId];
      if (!scene) return s;
      const props = scene.props.map((p) => (p.id === id ? { ...p, ...box } : p));
      return { scenes: { ...s.scenes, [sceneId]: { ...scene, props } } };
    }),
  placePrefab: (prefabPlaceId) =>
    set({
      prefabPlaceId,
      prefabTurn: 0,
      areaDraft: null,
      areaMoveId: null,
      mapTool: 'prefab-place',
    }),
  turnPrefab: (grid) =>
    set((s) => ({
      prefabTurn: snapTurn(snapTurn(s.prefabTurn, grid) + prefabTurnStep(grid), grid),
    })),
  startAreaMove: (areaMoveId) =>
    set({ areaMoveId, areaDraft: null, prefabPlaceId: null, mapTool: 'area-place' }),
  selectRegion: (selectedRegionId) => set({ selectedRegionId }),
  // Beide Fenster liegen an derselben Stelle: nur eins offen.
  openRules: (keys = []) => set({ rulesOpen: { keys } }),
  closeRules: () => set({ rulesOpen: null }),
  openPin: (pinOpen) => set({ pinOpen, lootOpen: null }),
  openLoot: (lootOpen) => set({ lootOpen, pinOpen: null, lootSeq: get().lootSeq + 1 }),
  setFogBrush: (fogBrush) => set({ fogBrush }),
  setAlignCells: (alignCells) => set({ alignCells }),
  setShareRuler: (shareRuler) => set({ shareRuler }),
  setDrawStyle: (patch) => set({ drawStyle: { ...get().drawStyle, ...patch } }),
  moveTokenLocal(id, x, y) {
    const t = get().tokens[id];
    if (t) set({ tokens: { ...get().tokens, [id]: { ...t, x, y } } });
  },
  switchView: (preview) => {
    const { viewSceneId, sidebarTab, stageDismissed, gmPlace } = get();
    set({
      ...FORGET_ON_SWITCH,
      ...(preview
        ? {
            gmPlace: gmPlace ?? { viewSceneId, sidebarTab, stageDismissed },
            sidebarTab: 'log',
            stageDismissed: 0,
          }
        : { ...gmPlace, gmPlace: null }),
    });
  },
  reset: () => set({ ...empty }),
}));

/** Zeigt die SL den Spielern noch nichts, sieht sie selbst trotzdem ihre erste Szene. */
function firstView(
  activeId: string | null,
  role: 'gm' | 'player' | undefined,
  scenes: readonly Scene[],
): string | null {
  if (activeId || role !== 'gm') return activeId;
  return [...scenes].sort((a, b) => a.sort - b.sort)[0]?.id ?? null;
}

export const isGm = () => useGame.getState().me?.role === 'gm';

/** Die Szene, die dieser Client gerade auf der Karte zeigt. */
export function shownSceneId(s: GameState): string | null {
  return s.me?.role === 'gm' ? s.viewSceneId : (s.adventure?.activeSceneId ?? null);
}

// Für Tests und Fehlersuche im Browser erreichbar (Unit-Tests laufen ohne `window`).
if (typeof window !== 'undefined') (window as unknown as { __vtt: typeof useGame }).__vtt = useGame;
