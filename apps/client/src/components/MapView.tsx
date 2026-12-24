// Pixi ohne eval: nötig, weil die Content-Security-Policy kein 'unsafe-eval' erlaubt.
import 'pixi.js/unsafe-eval';
import { useEffect, useRef } from 'react';
import {
  Application,
  Container,
  Graphics,
  Sprite,
  type FederatedPointerEvent,
  type Texture,
} from 'pixi.js';
import {
  animationFormat,
  seesThrough,
  sightEyes,
  GROUP_EYES,
  gridFromFrame,
  GRID_SIZE_MAX,
  GRID_SIZE_MIN,
  heightOf,
  movementWalls,
  openingsOf,
  dedupePath,
  metersPerCell,
  turnMembers,
  MOVE_WAYPOINTS_MAX,
  TOKEN_GROUP_MAX,
  pathMeters,
  darkKey,
  exploredKey,
  fogKey,
  snapToGrid,
  isDarkBurned,
  darkView,
  type Explored,
  type Scene,
  type Wall,
  darkReach,
  inDarkZone,
  exhaustionLevel,
  floorsOf,
  isDirected,
  placedAreas,
  circleOutline,
  fixedCircle,
  heatCircle,
  newLootInput,
  lightNear,
  usablePropAt,
  snapProp,
  liveProps,
  type ClientMessage,
  burnLabel,
  carrierOf,
  playerMoves,
  ridersOf,
  type Token,
  type Me,
  type TableFrame,
} from '@vtt/shared';
import { assetUrl, withQuery } from '../lib/api';
import { heightLabel } from '../lib/floors';
import { clampScale, distance, midpoint, pinchTransform, type PinchStart } from '../lib/pinch';
import { send } from '../lib/socket';
import {
  isBrushTool,
  shownSceneId,
  useGame,
  type AreaDraft,
  type GameState,
  type MapTool,
} from '../lib/store';
import { t } from '../i18n';
import { CellTool } from './map/CellTool';
import { TravelLayer } from './map/TravelLayer';
import { useTravelTool } from '../lib/travel';
import { FogLayer } from './map/FogLayer';
import { FogEditor, isFogTool } from './map/FogEditor';
import { WallEditor } from './map/WallEditor';
import { RegionLayer } from './map/RegionLayer';
import { LootLayer } from './map/LootLayer';
import { LootPanel } from './map/LootPanel';
import { PropLayer } from './map/PropLayer';
import { UseLayer } from './map/UseLayer';
import { PlateLink } from './map/PlateLink';
import { PropTool } from './map/PropTool';
import { LightTool } from './map/LightTool';
import { PinLayer } from './map/PinLayer';
import { PinBulkBar } from './map/PinBulkBar';
import { PinPanel } from './map/PinPanel';
import { openPin } from '../lib/pins';
import { DOOR_HIT, DoorLayer, doorRadius } from './map/DoorLayer';
import { fitMap, toolbarBox } from './map/fitMap';
import { DoorPanel } from './map/DoorPanel';
import { AreaLayer } from './map/AreaLayer';
import { AreaPlacer, movedArea, type AreaSpot } from './map/AreaPlacer';
import { DarkZoneLayer } from './map/DarkZoneLayer';
import { WeatherLayer } from './map/WeatherLayer';
import { LightingLayer, type FloorHoles, type LightSource, type Viewer } from './map/LightingLayer';
import { MapToolbar } from './map/MapToolbar';
import { MeasureLayer, type PathBudget } from './map/MeasureLayer';
import { meters, moveBudget } from '../lib/movement';
import { renderOnDemand } from './map/renderLoop';
import { DrawController, isDrawTool } from './map/DrawController';
import { AnimationPool } from './map/AnimationPool';
import { PingLayer } from './map/PingLayer';
import { PointerLayer } from './map/PointerLayer';
import { SpeechLayer, type SpeechAnchor } from './map/SpeechLayer';
import { Facing } from './Facing';
import { TalkPanel } from './TalkPanel';
import { PointerStick, type StickSpot } from './map/PointerStick';
import { SpellFxLayer, type FxSpot } from './map/SpellFxLayer';
import { ParticleLayer } from './map/ParticleLayer';
import { TrailLayer, printSize } from './map/TrailLayer';
import { dropTexture, loadTexture, mapTextureLimit } from './map/textures';
import { retryWhile } from '../lib/retry';
import { TokenView } from './map/TokenView';
import { drawGrid } from './map/grid';
import { ScanLayer } from './map/ScanLayer';
import { useMapScan } from '../lib/mapScan/tool';
import { GridAlignLayer } from './map/GridAlignLayer';
import { FloorGhost } from './map/FloorGhost';
import { BelowLayer } from './map/BelowLayer';
import { belowView } from '../lib/below';
import { FloorBar } from './Floors';
import { LassoLayer } from './map/LassoLayer';
import { ReachLayer } from './map/ReachLayer';
import { reachZones } from '../lib/reachZones';
import { TableFrameLayer } from './map/TableFrameLayer';
import type { MapArea } from './map/TableScreenTools';
import {
  facingOf,
  inRadians,
  isQuarter,
  isTableScreen,
  placeTable,
  realFieldPx,
  standsAsMini,
  useTableDevice,
} from '../lib/tableScreen';
import { PrefabTool, isPrefabTool } from './map/PrefabTool';
import { PrefabTurnBar } from './map/PrefabTurnBar';
import { LongPress, PRESS_SLOP_PX, type MapPress } from './map/LongPress';
import { PickTool, THING_HIT_PX } from './map/PickTool';
import { MapMenu, type MapMenuHandlers } from './map/MapMenu';
import { menuActions, menuTargets, useMapMenu, type MapMenu as Menu } from '../lib/mapMenu';
import { copyToClipboard, hasCopied, mapSelection, pasteCopied } from '../lib/tokenClipboard';
import {
  NO_THINGS,
  countThings,
  doorNear,
  liveThings,
  mergeThings,
  onlyThing,
  thingAt,
  toggleThing,
  type ThingRef,
} from '../lib/mapThings';
import { carriedPath, carriedWith, rideOptions, topCarrier } from '../lib/carry';
import { dragGroup, groupCrossesWall, type GroupMember } from '../lib/tokenGroup';
import { PauseBanner } from './Pause';
import { rememberMove, undoMove } from '../lib/undoMove';
import { InitiativeBar } from './InitiativeBar';
import { CrawlBar } from './CrawlBar';
import { SelectedTokenChip } from './map/SelectedTokenChip';
import { MonsterTurn } from './MonsterTurn';
import { LegendaryBar } from './LegendaryBar';
import { MacroBar } from './MacroBar';
import { Dice3DOverlay, useDice3D } from './Dice3D';
import { CritFlash } from './CritFlash';
import { SceneCurtain } from './SceneCurtain';
import { useDoorTool } from '../lib/doorTool';
import { useMotion } from '../lib/motion';
import { onReadabilityChange, textScale } from '../lib/readability';
import { useSpeechShown } from '../lib/speech';
import { AFTER_DICE_MS } from '../lib/rollDrama';
import { newRoll } from '../lib/sfxEvents';
import { isNarrow } from '../lib/narrow';
import { jumpScale, jumpTarget, ownTokens } from '../lib/ownTokens';
import { spellFxFor, useSpellFx, type FxCue } from '../lib/spellFx';
import { qualityParams, reportFrame, useQuality } from '../lib/quality';
import { stepDarkness, stepLight } from '../lib/lightFade';
import { tokenRing } from '../lib/tokenRing';
import { actorId, allowed, useAllowed, useSpectator, watching } from '../lib/rights';
import { realOwner } from '../lib/standIn';

/** Mindestabstand zwischen zwei gesendeten Lineal-Updates (ms). */
const RULER_SEND_MS = 80;
/** So weit (Bildschirmpixel) zieht der Finger bei offenem Menü, bis daraus Zeigen wird. */
const HOLD_POINT_PX = 24;
/** So lange nach dem Loslassen werden Positions-Echos der gezogenen Figur ignoriert (ms). */
const DROP_SETTLE_MS = 400;
/** Diese Taste gehalten = Zeigestock. */
const POINT_KEY = 'z';
/** Baustein vor dem Setzen drehen. */
const TURN_KEY = 'r';
/** Kürzere Zeigerwege (Bildschirmpixel) beim Greifen einer Figur zählen als Klick. */
const DRAG_MIN_PX = 4;
/** So lange wartet ein Klick auf ein Objekt, ob daraus ein Doppelklick (Signal) wird (ms). */
const DOUBLE_CLICK_MS = 280;
/** So nah (Bildschirmpixel) muss ein Klick an einem freigegebenen Licht sein. */
const USE_HIT_PX = 20;
/** Weder Tür noch Objekt gedrückt. */
const NOTHING_PRESSED = { door: null, thing: null };
type UseMessage = Extract<ClientMessage, { type: 'prop.use' | 'light.use' }>;
/** Vorschau einer Fläche, die sich dorthin nicht versetzen lässt. */
const AREA_BLOCKED_COLOR = '#d64545';
/** Neues Nebel-/Dunkelbild derselben Karte höchstens so oft (Server-Limit: 120 je Minute). */
const MAP_REFRESH_MS = 700;
/** Größte Kantenlänge animierter Figuren (px). */
const TOKEN_ANIMATION_EDGE = 512;

/**
 * Kartenbild-URL. Spieler bekommen bei Nebel ein serverseitig vernebeltes Bild;
 * `?f=` wechselt mit dem Nebelstand, damit der Browser es neu lädt.
 */
function mapUrl(s: GameState, scene: Scene): string | null {
  if (!scene.mapAssetId) return null;
  const params = new URLSearchParams();
  // Spieler: Nebel und tiefe Dunkelheit brennt der Server ein; der Schlüssel lädt bei Änderung neu.
  if (s.me?.role === 'player') {
    const tokens = Object.values(s.tokens);
    const dark = isDarkBurned(scene)
      ? darkKey(scene, darkView(scene, tokens, sightEyes(scene, tokens, s.me.playerId ?? '')))
      : '';
    const explored = dark ? exploredKey(sceneExplored(s, scene)) : '';
    const key = [scene.fog.enabled ? fogKey(scene.fog) : '', dark, explored]
      .filter(Boolean)
      .join('-');
    if (key) params.set('f', key);
  }
  // Zu große Karten verkleinert anfordern, sonst bleibt die Fläche auf schwachen Geräten leer.
  const limit = mapTextureLimit();
  if (Math.max(scene.mapWidth, scene.mapHeight) > limit) params.set('max', String(limit));
  return withQuery(assetUrl(scene.mapAssetId), params);
}
/** Erkundeter Nebel des Spielers, falls er zu dieser Szene gehört. */
function sceneExplored(s: GameState, scene: Scene): Explored | null {
  return s.me?.role === 'player' && s.explored?.sceneId === scene.id ? s.explored : null;
}
const baseUrl = (url: string) => url.split('?')[0];

/** Zaubereffekte zeigen? Pro Gerät abschaltbar, nie bei „Weniger Bewegung“. */
const spellFxOn = () => useSpellFx.getState().on && !useMotion.getState().reduced;

/* ---------- Karte ---------- */

class MapRenderer {
  private world = new Container();
  private mapLayer = new Container();
  private floorGhost = new FloorGhost();
  /** Stockwerk darunter in den Öffnungen des Bodens. */
  private below = new BelowLayer();
  /** Umrisse der Öffnungen, solange darunter etwas zu sehen ist. */
  private holes: FloorHoles | null = null;
  private grid = new Graphics();
  // Ausgewählte/überfahrene Figuren (voller Name) liegen oben.
  private tokenLayer = new Container({ sortableChildren: true });
  private tokens = new Map<string, TokenView>();
  private fog = new FogLayer();
  private lighting = new LightingLayer();
  private weather = new WeatherLayer();
  private motes = new ParticleLayer();
  private preview = new Graphics();
  private walls = new WallEditor(() => this.sceneId);
  private doors = new DoorLayer((e, click) => this.pressDoor(e, click));
  /** Tür unter dem Finger: gilt erst beim Loslassen, langes Drücken öffnet das Kartenmenü. */
  private doorTap: { click: () => void; x: number; y: number } | null = null;
  private darkZones = new DarkZoneLayer();
  /** Zauberflächen und Auren. */
  private areas = new AreaLayer();
  private placer = new AreaPlacer();
  /** Zauber und Szene, für die der gesetzte Anfang gilt. */
  private placing: { draft: AreaDraft | null; moveId: string | null; sceneId: string } | null =
    null;
  private regions = new RegionLayer();
  private pins = new PinLayer({
    open: (id) => this.sceneId && openPin(this.sceneId, id),
    covered: (x, y) => this.tokenTakes(x, y),
    move: (id, x, y) => {
      // Aktuellen Stand nehmen (Text kann sich seit dem Zeichnen geändert haben).
      const sceneId = this.sceneId;
      const pin = sceneId
        ? useGame.getState().scenes[sceneId]?.pins.find((p) => p.id === id)
        : null;
      if (sceneId && pin) send({ type: 'pin.save', sceneId, pin: { ...pin, x, y } });
    },
  });
  private loot = new LootLayer({
    open: (id) => useGame.getState().openLoot({ id }),
    covered: (x, y) => this.tokenTakes(x, y),
    move: (id, x, y) => {
      if (this.sceneId) send({ type: 'loot.set', sceneId: this.sceneId, id, x, y });
    },
  });
  /** Objekte unter den Figuren und ihr Werkzeug (SL). */
  private props = new PropLayer();
  private propTool = new PropTool(this.props);
  /** Ausgewählte Objekte und Lichter (SL). */
  private picks = new PickTool(this.props);
  private uses = new UseLayer();
  /** Druckplatte mit Türen, Lichtern und Regionen verbinden (SL). */
  private plateLink = new PlateLink();
  /** Marken der festen Lichter und ihr Werkzeug (SL). */
  private lightTool = new LightTool();
  /** Objekt mit zweitem Bild, auf das die SL gerade drückt: Loslassen ohne Ziehen wechselt es. */
  private propTap: { msg: UseMessage; x: number; y: number } | null = null;
  private propTimer: ReturnType<typeof setTimeout> | undefined;
  private fogEditor = new FogEditor(this.preview, () => {
    const state = this.state;
    return state && this.sceneId ? { state, sceneId: this.sceneId } : null;
  });
  /** Einzelne Felder (Nebel, Gelände) und Reiseziel. */
  private cellTool = new CellTool(this.preview, () => this.shownScene());
  private travel = new TravelLayer();
  private sceneKey = '';
  private sceneId: string | null = null;
  private mapAsset: string | null = null;
  /** Zählt Ladevorgänge: Kommt ein altes Bild derselben Adresse spät an, verfällt es. */
  private mapLoad = 0;
  /** Gezeigtes Kartenbild und sein Standbild (animierte Karten tauschen die Textur). */
  private mapSprite: { sprite: Sprite; still: Texture } | null = null;
  private animations = new AnimationPool();
  private wantedUrl: string | null = null;
  private readyUrl: string | null = null;
  private urlTimer: ReturnType<typeof setTimeout> | undefined;
  private drag: {
    id: string;
    dx: number;
    dy: number;
    /** Startpunkt der Figur (für die Distanzanzeige). */
    sx: number;
    sy: number;
    moved: boolean;
    /** Gespeicherte Stelle der Figur (Beginn des Pfads, wie der Server). */
    from: { x: number; y: number };
    /** Letzte Stelle ohne Wand dazwischen (Spieler laufen nicht durch Wände). */
    ok: { x: number; y: number };
    /** Wegpunkte (Leertaste/Rechtsklick; bei Spielern auch automatisch an Wandecken). */
    waypoints: { x: number; y: number }[];
    /** Nicht an einer Figur gegriffen, sondern an diesem Objekt oder Licht der Auswahl. */
    thing: ThingRef | null;
    /** Mit Umschalt gegriffen (Auswahl nach einem Klick nicht zurücksetzen). */
    additive: boolean;
    /** Alle mitgezogenen Figuren (auch die gegriffene) mit Abstand zu ihr. */
    group: GroupMember[];
    /** Wer auf ihnen sitzt: zieht hier nur im Bild mit, der Server setzt sie selbst um. */
    carried: GroupMember[];
  } | null = null;
  private lasso = new LassoLayer();
  /** Rahmen des Tisch-Bildschirms (SL). */
  private tableFrame = new TableFrameLayer();
  /** Dieses Gerät ist Tisch-Bildschirm: zuletzt gemeldeter Ausschnitt und die Sitzung dazu. */
  private tabled: { frame: string; me: Me | null } | null = null;
  private prefab = new PrefabTool();
  private align = new GridAlignLayer();
  private scan = new ScanLayer();
  private longPress = new LongPress((press) => this.openMenu(press));
  /** Letzte Zeigerstelle auf der Karte (Einfügen kopierter Figuren). */
  private pointer: { x: number; y: number } | null = null;
  /** Zuletzt abgeglittener Pfad je Figur (Zähler aus dem Store). */
  private pathsSeen = new Map<string, number>();
  private measureLayer = new MeasureLayer();
  /** Nahkampfreichweite beim Ziehen im Kampf. */
  private reach = new ReachLayer();
  /** Startpunkt des Lineals (Kartenkoordinaten). */
  private ruler: { x: number; y: number } | null = null;
  private draw = new DrawController();
  private pings: PingLayer;
  /** Fußspuren laufender Figuren (nur Darstellung). */
  private trail = new TrailLayer();
  /** Kurze Zaubereffekte auf Figuren und Flächen. */
  private spells = new SpellFxLayer();
  /** Bis dahin rollen die 3D-Würfel noch; Treffer warten so lange. */
  private diceUntil = 0;
  /** Schon gezeigte Flächen: Wieder in Sicht gekommene leuchten nicht erneut auf. */
  private areasPlayed = new Set<string>();
  private lastPing = 0;
  private pointers = new PointerLayer();
  private speech = new SpeechLayer();
  private stick = new PointerStick(
    () => this.stickSpot(),
    (sceneId, at) => {
      send({ type: 'map.pointer', sceneId, at });
      const { me, apply } = useGame.getState();
      const from = me?.role === 'gm' ? 'gm' : me?.playerId;
      if (from) apply({ type: 'pointer', from, sceneId, at });
    },
  );
  /** Finger liegt noch, der das Kartenmenü geöffnet hat (Bildschirmpixel). */
  private menuHold: { x: number; y: number } | null = null;
  private remoteRulers = new Map<string, MeasureLayer>();
  /** Zeitpunkt des letzten gesendeten Lineal-Updates; 0 = nichts geteilt. */
  private rulerSent = 0;
  private pan: { x: number; y: number; wx: number; wy: number } | null = null;
  private state: GameState | null = null;
  private destroyed = false;
  /** Aktive Finger (Touch) für Zwei-Finger-Zoom. */
  private touches = new Map<number, { x: number; y: number }>();
  private pinch: PinchStart | null = null;
  /** Szene, deren Figuren schon einmal gezeichnet wurden (danach wird animiert). */
  private tokensShown: string | null = null;
  /** Szene am Handy frisch betreten: Karte rückt auf die eigene Figur, sobald sie da ist. */
  private entering = false;
  /** Laufen gerade Figuren-Animationen? */
  private tokenFx = false;
  /** Gezeigter Lichtradius je Figur (blendet beim Entzünden/Löschen weich). */
  private litShown = new Map<string, number>();
  /** Gerade losgelassene Figuren: Server-Echos vom Ziehen eine Weile ignorieren. */
  private dropped: { ids: ReadonlySet<string>; until: number } | null = null;

  /** Gezeigte Dunkelheit der Szene (zieht der Lichtstufe weich nach). */
  private darkShown: { sceneId: string; value: number } | null = null;

  constructor(private app: Application) {
    this.world.addChild(
      this.mapLayer,
      this.below.root,
      this.floorGhost.root,
      this.props.root,
      this.grid,
      this.regions.root,
      this.travel.root,
      this.areas.root,
      this.draw.layer.root,
      this.lighting.glow,
      this.darkZones.root,
      this.trail.root,
      this.tokenLayer,
      this.spells.root,
      this.lighting.dark,
      this.fog.root,
      this.preview,
      this.walls.root,
      this.doors.root,
      this.uses.root,
      this.reach.root,
      this.measureLayer.root,
      this.picks.root,
      this.propTool.root,
      this.lightTool.root,
      this.loot.root,
      this.pins.root,
      this.lasso.root,
      this.tableFrame.root,
      this.prefab.root,
      this.scan.root,
      this.align.root,
    );
    this.fog.root.eventMode = 'none';
    app.stage.addChild(this.world, this.motes.root, this.weather.root, this.speech.root);
    app.stage.eventMode = 'static';
    app.stage.hitArea = app.screen;
    app.stage.on('pointerdown', (e) => this.onBackgroundDown(e));
    app.stage.on('globalpointermove', (e) => this.onMove(e));
    // Rechtsklick beim Ziehen setzt einen Wegpunkt und beendet das Ziehen nicht.
    const up = (e: FederatedPointerEvent) => {
      if (this.drag && e.button === 2) return;
      this.onUp();
      this.longPress.up(e.button);
    };
    app.stage.on('pointerup', up);
    app.stage.on('pointerupoutside', up);
    app.canvas.addEventListener('wheel', this.onWheel, { passive: false });
    app.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    this.pings = new PingLayer(app.ticker);
    this.world.addChild(this.pings.root, this.pointers.root);
    app.canvas.addEventListener('dblclick', this.onDoubleClick);
    window.addEventListener('keydown', this.onKey);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    app.canvas.addEventListener('pointerdown', this.onTouchDown);
    app.canvas.addEventListener('pointermove', this.onTouchMove);
    app.canvas.addEventListener('pointerup', this.onTouchEnd);
    app.canvas.addEventListener('pointercancel', this.onTouchEnd);
    app.canvas.addEventListener('touchend', this.onTapEnd, { passive: false });
    app.ticker.add(this.tickTokens);
  }

  private tickTokens = (ticker: { deltaMS: number }): void => {
    const now = performance.now();
    this.draw.layer.setSparkle(!useMotion.getState().reduced);
    this.draw.layer.casting = spellFxOn();
    this.draw.layer.tick(now);
    let busy = false;
    const zoom = this.world.scale.x;
    this.propTool.rescale(zoom);
    this.picks.rescale(zoom);
    this.uses.rescale(zoom);
    this.lightTool.rescale(zoom);
    this.tableFrame.rescale(zoom);
    for (const v of this.tokens.values()) {
      v.setZoom(zoom);
      busy = v.tick(now, ticker.deltaMS) || busy;
    }
    busy = this.below.tick(now, ticker.deltaMS, zoom) || busy;
    busy = this.tickTrail(now) || busy;
    this.tickAnimations(now);
    const fading = this.updateLighting(now, ticker.deltaMS);
    const casting = this.draw.layer.tickCasts(now);
    this.areas.follow((id) => this.tokens.get(id)?.root);
    busy = this.spells.tick(now) || busy;
    busy = this.pointers.tick(now, ticker.deltaMS, zoom, useMotion.getState().reduced) || busy;
    busy =
      this.speech.tick(
        now,
        this.faceSpeech(),
        (id) => this.speechAnchor(id),
        useMotion.getState().reduced,
        () => barBottom(this.app.canvas),
      ) || busy;
    this.tokenFx = this.doors.tick(now) || fading || casting || busy;
    const scene = this.sceneId ? this.state?.scenes[this.sceneId] : undefined;
    this.weather.set(scene?.weather ?? 'none', !useMotion.getState().reduced, now);
    this.weather.tick(now, this.app.screen.width, this.app.screen.height);
    this.motes.set(scene?.particles ?? 'none', !useMotion.getState().reduced, now);
    const { width, height } = this.app.screen;
    this.motes.tick(now, width, height, this.world.position.x, this.world.position.y);
    reportFrame(ticker.deltaMS, this.ambient);
  };

  /** Leserichtung des Tisch-Bildschirms (Bogenmaß). */
  private facing(): number {
    return inRadians(facingOf(this.state?.me ?? null, useTableDevice.getState().device));
  }

  /** Blasen in Leserichtung drehen; liefert die Bildschirmgröße, wie der Leser sie sieht. */
  private faceSpeech(): { width: number; height: number } {
    const { width, height } = this.app.screen;
    const turn = facingOf(this.state?.me ?? null, useTableDevice.getState().device);
    const size = isQuarter(turn) ? { width: height, height: width } : { width, height };
    const { root } = this.speech;
    root.rotation = inRadians(turn);
    root.pivot.set(size.width / 2, size.height / 2);
    root.position.set(width / 2, height / 2);
    return size;
  }

  /** Wo die sprechende Figur gerade steht, aus Sicht des Lesers (auch beim Gleiten und gedreht). */
  private speechAnchor(id: string): SpeechAnchor | null {
    const view = this.tokens.get(id);
    const tok = this.state?.tokens[id];
    const scene = tok && this.state?.scenes[tok.sceneId];
    if (!view || !scene) return null;
    const { x, y } = this.speech.root.toLocal(this.world.toGlobal(view.root.position));
    return { x, y, r: (tok.size * scene.gridSize * this.world.scale.x) / 2 };
  }

  /** Bewegte Karten und Figuren; Standbild bei „Weniger Bewegung“ und niedriger Grafik. */
  private tickAnimations(now: number): void {
    const s = this.state;
    const scene = s && this.sceneId ? s.scenes[this.sceneId] : undefined;
    const { animationEdge, ambientMs } = qualityParams();
    const wanted = new Map<string, number>();
    let mapId: string | null = null;
    if (s && scene && animationEdge > 0 && !useMotion.getState().reduced) {
      for (const id of this.tokens.keys()) {
        const asset = s.tokens[id]?.assetId;
        if (asset && animationFormat(asset))
          wanted.set(asset, Math.min(animationEdge, TOKEN_ANIMATION_EDGE));
      }
      for (const id of this.props.images)
        if (animationFormat(id)) wanted.set(id, Math.min(animationEdge, TOKEN_ANIMATION_EDGE));
      // Eingebrannter Nebel/Dunkelheit: Der Server gibt Spielern nur das Standbild.
      const burned = s.me?.role === 'player' && (scene.fog.enabled || isDarkBurned(scene));
      if (scene.mapAssetId && animationFormat(scene.mapAssetId) && !burned) {
        mapId = scene.mapAssetId;
        wanted.set(mapId, Math.min(animationEdge, mapTextureLimit()));
      }
    }
    this.animations.tick(wanted, now, ambientMs, (textureOf) => {
      for (const v of this.tokens.values()) v.setAnimated(textureOf);
      this.props.setAnimated(textureOf);
      const map = this.mapSprite;
      const tex = map && (textureOf(mapId) ?? map.still);
      if (!scene || !map || !tex || map.sprite.texture === tex) return;
      map.sprite.texture = tex;
      map.sprite.setSize(scene.mapWidth, scene.mapHeight);
    });
  }

  /** Laufende Figuren (gezogen oder gleitend) hinterlassen Fußspuren. */
  private tickTrail(now: number): boolean {
    const s = this.state;
    const scene = s && this.sceneId ? s.scenes[this.sceneId] : undefined;
    if (!s || !scene || useMotion.getState().reduced) {
      this.trail.clear();
      return false;
    }
    for (const [id, view] of this.tokens) {
      const tok = s.tokens[id];
      if (!tok) continue;
      if (!view.root.visible) continue;
      const moving = view.gliding || (!!this.drag?.moved && this.dragging(id));
      const size = printSize(scene.gridSize, tok.size);
      this.trail.follow(id, view.root.x, view.root.y, moving, size, now);
    }
    if (this.tokens.size < this.trail.walkerCount) this.trail.keep(new Set(this.tokens.keys()));
    return this.trail.tick(now);
  }

  /** Lichtquellen folgen den sichtbaren Figuren (auch beim Gleiten und Ziehen), dazu feste Lichter. */
  private updateLighting(now: number, dtMs: number): boolean {
    const s = this.state;
    const scene = s && this.sceneId ? s.scenes[this.sceneId] : undefined;
    if (!s || !scene) return false;
    const lights: LightSource[] = [];
    const reduced = useMotion.getState().reduced;
    let fading = false;
    const shown = new Map<string, number>();
    // Sichtlinien: Spieler sehen im Dunkeln nur, was ihre eigenen Figuren sehen (ohne: die der Gruppe).
    const me =
      s.me?.role === 'player'
        ? sightEyes(scene, Object.values(s.tokens), s.me.playerId ?? '')
        : null;
    if (scene.darkness > 0)
      for (const [id, view] of this.tokens) {
        const tok = s.tokens[id];
        if (!tok) continue;
        const half = (tok.size * scene.gridSize) / 2;
        const { x, y } = view.root;
        const up = Math.max(0, heightOf(tok));
        // Lichtquellen in magischer Dunkelheit leuchten nicht (wie litCircles).
        const lit = tok.light > 0 && !inDarkZone(scene, tok.x, tok.y);
        const target = lit ? tok.light * scene.gridSize + half : 0;
        const step = stepLight(this.litShown.get(id), target, dtMs, reduced);
        shown.set(id, step.shown);
        fading ||= step.busy;
        if (step.shown > 0) lights.push({ id, x, y, up, bright: step.shown });
        // Dunkelsicht/Blindsicht/Wahre Sicht wie darkvisionCircles: nur eigene Figuren, ohne Saum.
        const reach = darkReach(tok);
        if (me && seesThrough(tok.ownerPlayerId, me) && reach > 0)
          lights.push({
            id: `dv:${id}`,
            x,
            y,
            up,
            bright: (reach * scene.gridSize + half) / 2,
            sightOnly: true,
          });
      }
    if (scene.darkness > 0)
      for (const l of scene.lights) {
        const id = `fixed:${l.id}`;
        const lit = l.on && !inDarkZone(scene, l.x, l.y);
        const target = lit ? l.radius * scene.gridSize : 0;
        const step = stepLight(this.litShown.get(id), target, dtMs, reduced);
        shown.set(id, step.shown);
        fading ||= step.busy;
        if (step.shown > 0) {
          const own = this.lightTool.placeOf(l);
          const { x, y } = own === l ? this.picks.placeOf(l) : own;
          lights.push({ id, x, y, bright: step.shown, color: l.color, steady: !l.flicker });
        }
      }
    this.litShown = shown;
    const viewers: Viewer[] = [];
    if (me && scene.darkness > 0)
      for (const [id, view] of this.tokens)
        if (seesThrough(s.tokens[id]?.ownerPlayerId ?? null, me))
          viewers.push({
            id,
            x: view.root.x,
            y: view.root.y,
            up: Math.max(0, heightOf(s.tokens[id] ?? {})),
          });
    // Keine Figur der Gruppe da: Die Karte bleibt dunkel (wie `blind` in darkView).
    const blind = me === GROUP_EYES && !viewers.length && isDarkBurned(scene);
    const q = qualityParams();
    this.lighting.update(
      scene,
      blind ? [] : lights,
      s.me?.role === 'gm',
      now,
      !reduced,
      viewers,
      q.flickerDark,
      q.ambientMs,
      sceneExplored(s, scene),
      this.holes,
    );
    // Lichtstufe geändert: weich nachziehen. Szenenwechsel springt (dort blendet der Vorhang).
    const known = this.darkShown?.sceneId === scene.id ? this.darkShown.value : undefined;
    const dark = stepDarkness(known, scene.darkness, dtMs, reduced);
    this.darkShown = { sceneId: scene.id, value: dark.shown };
    this.lighting.showDarkness(dark.shown, s.me?.role === 'gm');
    return fading || dark.busy;
  }

  render(s: GameState): void {
    if (this.destroyed) return;
    this.state = s;
    const sceneId = shownSceneId(s);
    const scene = sceneId ? s.scenes[sceneId] : undefined;
    if (!scene) {
      this.clearScene();
      return;
    }
    const url = this.settledUrl(mapUrl(s, scene), scene.id);
    const aligning = s.mapTool === 'grid-align' && s.me?.role === 'gm';
    if (!aligning) this.align.cancel();
    const key = `${scene.id}|${url}|${scene.mapWidth}x${scene.mapHeight}|${scene.gridSize}|${scene.gridOffsetX}|${scene.gridOffsetY}|${scene.gridVisible}|${scene.gridType}|${aligning}`;
    if (key !== this.sceneKey) {
      const first = this.sceneId !== scene.id;
      this.sceneKey = key;
      this.sceneId = scene.id;
      if (first) {
        this.spells.clear();
        this.longPress.cancel();
        useMapMenu.getState().close();
      }
      this.drawScene(scene, url, aligning);
      if (first) {
        this.fit(scene);
        this.entering = s.me?.role === 'player' && isNarrow();
      }
    }
    this.syncTableScreen(s, scene);
    if (this.entering) this.enterScene(s, scene);
    // Spiel angehalten: laufendes Ziehen eines Spielers abbrechen.
    if (this.drag && s.adventure?.paused && s.me?.role !== 'gm') this.cancelDrag();
    this.floorGhost.sync(this.ghostScene(s, scene), scene);
    this.syncBelow(s, scene);
    this.props.sync(scene.props ?? []);
    this.propTool.sync(s, scene, this.world.scale.x);
    this.picks.sync(s, scene, this.world.scale.x);
    this.lightTool.sync(s, scene, this.world.scale.x);
    // Die Werkzeuge „Objekte“ und „Lichter“ zeichnen eigene Griffe.
    const editsThings = s.mapTool === 'prop' || s.mapTool === 'light';
    this.uses.sync(editsThings ? null : scene, s.me?.role === 'gm', this.world.scale.x);
    this.syncTokens(s, scene);
    this.draw.sync(s, scene.id);
    this.prefab.sync(s, scene, this.center(), this.world.scale.x);
    this.tableFrame.sync(s, s.mapTool === 'table-screen' ? scene : null, this.world.scale.x);
    this.areas.sync(scene, Object.values(s.tokens), s.me?.role === 'gm');
    const { areaDraft: draft, areaMoveId: moveId } = s;
    const { placing } = this;
    if (placing?.draft !== draft || placing.moveId !== moveId || placing.sceneId !== scene.id) {
      this.placing = { draft, moveId, sceneId: scene.id };
      this.placer.reset();
      this.areas.hidePreview();
    }
    this.darkZones.sync(scene.darkZones ?? [], s.me?.role === 'gm');
    this.regions.sync(scene, s.me?.role === 'gm', s.selectedRegionId);
    const openPinId = s.pinOpen && 'id' in s.pinOpen ? s.pinOpen.id : null;
    this.pins.sync(scene.pins ?? [], s.me?.role === 'gm', openPinId, scene.gridSize);
    const openLootId = s.lootOpen && 'id' in s.lootOpen ? s.lootOpen.id : null;
    this.loot.sync(scene.loot ?? [], s.me?.role === 'gm', openLootId, scene.gridSize);
    this.syncSignals(s, scene);
    this.fog.update(scene, s.me?.role === 'gm');
    const isGm = s.me?.role === 'gm';
    const walling = s.mapTool === 'wall' || s.mapTool === 'door';
    const zoom = this.world.scale.x;
    this.walls.sync(scene, isGm && (walling || scene.darkness > 0), zoom);
    const editing = isGm && s.mapTool === 'door';
    this.doors.sync(scene, {
      scale: zoom,
      reduced: useMotion.getState().reduced,
      editing,
      selectedId: editing ? useDoorTool.getState().selectedId : null,
      taken: (x, y) => !editing && this.coveredByOwn(x, y),
    });
    if (!walling && this.walls.active) this.walls.cancel();
    const scanning = isGm && s.mapTool === 'map-scan';
    this.scan.sync(scanning ? scene : null, zoom);
    const drawing = isFogTool(s.mapTool);
    const blocking =
      drawing ||
      walling ||
      isTravelTool(s.mapTool) ||
      s.mapTool === 'ruler' ||
      s.mapTool === 'pointer' ||
      s.mapTool === 'area-place' ||
      s.mapTool === 'grid-align' ||
      s.mapTool === 'map-scan' ||
      s.mapTool === 'prop' ||
      s.mapTool === 'light' ||
      s.mapTool === 'plate-link' ||
      s.mapTool === 'table-screen' ||
      isPrefabTool(s.mapTool) ||
      isDrawTool(s.mapTool);
    const passive = blocking || s.mapTool === 'pin' || s.mapTool === 'loot' ? 'none' : 'passive';
    this.tokenLayer.eventMode = passive;
    // Türgriffe ebenso: Zeichnen oder Nebel darüber darf keine Geheimtür aufdecken.
    this.doors.root.eventMode = editing ? 'passive' : passive;
    this.pins.setInteractive(!blocking);
    this.loot.setInteractive(!blocking);
    this.app.canvas.style.cursor =
      (blocking && s.mapTool !== 'prop') || s.mapTool === 'select' ? 'crosshair' : '';
    if (!drawing && this.fogEditor.active) this.fogEditor.cancel();
    if (!drawing && !isTravelTool(s.mapTool)) this.cellTool.cancel();
    this.travel.sync(s, scene);
  }

  private syncBelow(s: GameState, scene: Scene): void {
    const below = belowView(s, scene);
    const openings = below ? openingsOf(scene, s.me?.role === 'gm') : [];
    this.holes = below?.map
      ? { polygons: openings.map((r) => r.points), rect: below.map.rect }
      : null;
    const ownerColor = (id: string) => s.players[id]?.color ?? null;
    const animate = !useMotion.getState().reduced;
    this.below.sync(below, openings, scene.gridSize, ownerColor, animate);
  }

  /** SL: Szene des Stockwerks darunter, wenn sie durchscheinen soll. */
  private ghostScene(s: GameState, scene: Scene): Scene | null {
    if (!s.floorGhost || s.me?.role !== 'gm') return null;
    const floors = floorsOf(Object.values(s.scenes), scene);
    return floors[floors.findIndex((f) => f.id === scene.id) + 1] ?? null;
  }

  /**
   * Neuer Nebel-/Lichtstand derselben Karte höchstens alle MAP_REFRESH_MS laden: Beim Ziehen einer
   * Lichtfigur ändert er sich alle 80 ms, jedes Mal ein neues Bild vom Server wäre zu viel.
   */
  private settledUrl(url: string | null, sceneId: string): string | null {
    const shown = this.mapAsset;
    const immediate =
      !url ||
      !shown ||
      url === shown ||
      sceneId !== this.sceneId ||
      baseUrl(url) !== baseUrl(shown);
    if (immediate) {
      clearTimeout(this.urlTimer);
      this.urlTimer = undefined;
      this.wantedUrl = url;
      this.readyUrl = null;
      return url;
    }
    if (url === this.readyUrl) return url;
    this.wantedUrl = url;
    // Laufenden Timer nicht verlängern: so kommt beim Ziehen regelmäßig ein Zwischenstand.
    this.urlTimer ??= setTimeout(() => {
      this.urlTimer = undefined;
      this.readyUrl = this.wantedUrl;
      if (this.state && !this.destroyed) this.render(this.state);
    }, MAP_REFRESH_MS);
    return shown;
  }

  private clearScene(): void {
    this.longPress.cancel();
    useMapMenu.getState().close();
    this.sceneKey = '';
    this.mapAsset = null;
    this.mapSprite = null;
    clearTimeout(this.urlTimer);
    this.urlTimer = undefined;
    this.tokensShown = null;
    this.sceneId = null;
    this.spells.clear();
    this.pointers.sync([]);
    this.speech.clear();
    this.trail.clear();
    this.mapLayer.removeChildren().forEach((c) => c.destroy());
    this.floorGhost.sync(null, null);
    this.below.clear();
    this.holes = null;
    this.grid.clear();
    for (const v of this.tokens.values()) v.destroy();
    this.tokens.clear();
    this.fog.reset();
    this.lighting.reset();
    this.draw.clear();
    this.areas.clear();
    this.darkZones.clear();
    this.regions.clear();
    this.pins.clear();
    this.loot.clear();
    this.props.clear();
    this.propTool.sync(null, null, 1);
    this.picks.sync(null, null, 1);
    this.uses.sync(null, false, 1);
    this.lightTool.sync(null, null, 1);
    this.travel.sync(null, null);
    this.cellTool.cancel();
    this.propTap = null;
    this.fogEditor.cancel();
    this.walls.cancel();
    this.lasso.cancel();
    this.reportTable(null);
    this.world.rotation = 0;
    if (this.state) this.tableFrame.sync(this.state, null, 1);
    this.prefab.sync(null, null, { x: 0, y: 0 }, 1);
    this.align.cancel();
    this.scan.sync(null, 1);
  }

  private drawScene(scene: Scene, url: string | null, aligning: boolean): void {
    const w = scene.mapWidth;
    const h = scene.mapHeight;
    if (this.mapAsset !== url || this.mapLayer.children.length === 0) {
      const sameImage = Boolean(url && this.mapAsset && baseUrl(url) === baseUrl(this.mapAsset));
      const previous = this.mapAsset;
      this.mapAsset = url;
      // Neuer Nebelstand derselben Karte: altes Bild stehen lassen, bis das neue geladen ist.
      if (!sameImage) {
        this.mapSprite = null;
        this.mapLayer.removeChildren().forEach((c) => c.destroy());
        this.mapLayer.addChild(new Graphics().rect(0, 0, w, h).fill('#3a332b'));
      }
      if (url) {
        const load = ++this.mapLoad;
        const wanted = () => load === this.mapLoad && this.mapAsset === url && !this.destroyed;
        void retryWhile(() => loadTexture(url), wanted).then((tex) => {
          if (!tex || !wanted()) return;
          const sprite = new Sprite(tex);
          sprite.width = w;
          sprite.height = h;
          // Nicht `removeChildren(1)`: Das wirft, solange nur der Grund daliegt, und die Karte bliebe leer.
          if (sameImage) this.mapLayer.children.slice(1).forEach((c) => c.destroy());
          this.mapLayer.addChild(sprite);
          this.mapSprite = { sprite, still: tex };
          if (previous && previous !== url && previous.includes('?f=')) dropTexture(previous);
        });
      }
    }
    drawGrid(this.grid, scene, aligning);
  }

  private syncTokens(s: GameState, scene: Scene): void {
    // Gruppe am Zug: alle Mitglieder leuchten, gefallene nicht.
    const turnTokenIds = new Set(
      turnMembers(s.combat)
        .filter((c) => c.id === s.combat.currentId || s.tokens[c.tokenId ?? '']?.hp !== 0)
        .map((c) => c.tokenId),
    );
    const animate = !useMotion.getState().reduced && this.tokensShown === scene.id;
    const facing = this.facing();
    // Erst animieren, wenn die Figuren der Szene einmal da waren (nicht beim Laden aufploppen).
    if (Object.values(s.tokens).some((t) => t.sceneId === scene.id)) this.tokensShown = scene.id;
    const now = performance.now();
    const seen = new Set<string>();
    for (const tok of Object.values(s.tokens)) {
      if (tok.sceneId !== scene.id) continue;
      seen.add(tok.id);
      let view = this.tokens.get(tok.id);
      const added = !view;
      if (!view) {
        const v = new TokenView();
        view = v;
        this.tokens.set(tok.id, v);
        this.tokenLayer.addChild(v.root);
        v.root.on('pointerdown', (e) => this.onTokenDown(e, tok.id));
      }
      const draggable = this.canDrag(tok.id);
      const ownerColor = s.players[realOwner(tok) ?? '']?.color ?? null;
      const highlighted = s.selectedTokenIds.includes(tok.id) || turnTokenIds.has(tok.id);
      const onTurn = s.combat.active && turnTokenIds.has(tok.id);
      view.update(tok, scene.gridSize, highlighted, draggable, tokenRing(tok, ownerColor), {
        onTurn,
        animate,
        quiet: s.quietTokens === s.tokens,
        motion: !useMotion.getState().reduced,
        height: [heightLabel(tok, scene), burnLabel(tok)].filter(Boolean).join('  '),
        exhaustion: tok.characterId ? exhaustionLevel(s.characters[tok.characterId]?.values) : 0,
      });
      // Figuren stehen auf dem Tisch-Bildschirm in Leserichtung aufrecht; Miniaturen ersetzen ihr Bild.
      view.root.rotation = facing - this.world.rotation;
      view.root.visible = !this.tabled || !standsAsMini(s.tableView.hide, tok);
      // Kurz nach dem Loslassen eintreffende ältere Zwischenstände nicht zurückgleiten lassen.
      const settling = !!this.dropped?.ids.has(tok.id) && now < this.dropped.until;
      const path = s.tokenPaths[tok.id];
      const end = path?.points.at(-1);
      const fresh =
        path && this.pathsSeen.get(tok.id) !== path.n && end?.x === tok.x && end.y === tok.y;
      if (fresh) this.pathsSeen.set(tok.id, path.n);
      const carrier = topCarrier(s.tokens, tok);
      // Jeder Weg des Trägers gilt einmal; frühere Wege zählen beim Aufsitzen nicht mehr.
      const ride = carrier && s.tokenPaths[carrier.id];
      const rideKey = `${tok.id}<${carrier?.id}`;
      const ridePath =
        ride && this.pathsSeen.has(rideKey) && this.pathsSeen.get(rideKey) !== ride.n
          ? carriedPath(tok, view.root, ride.points, carrier)
          : null;
      if (carrier && (ridePath || settling || !this.pathsSeen.has(rideKey)))
        this.pathsSeen.set(rideKey, ride?.n ?? 0);
      if (added) {
        // Neu auf dieser Karte (auch gleich nach dem eigenen Zug durch einen Übergang).
        view.moveTo(tok.x, tok.y, false);
      } else if (this.dragging(tok.id)) {
        // eigener Zieh-Vorgang: Figur folgt dem Zeiger
      } else if (fresh && !settling) {
        view.moveAlong(path.points, animate, scene.gridSize);
      } else if (!settling && ridePath) {
        view.moveAlong(ridePath, animate, scene.gridSize);
      } else if (!settling) view.moveTo(tok.x, tok.y, animate);
      if (added && animate) view.appear();
    }
    for (const [id, view] of this.tokens) {
      if (!seen.has(id)) {
        view.destroy();
        this.tokens.delete(id);
      }
    }
    this.raiseCarried(s);
  }

  /** Getragene liegen über ihrem Träger, sonst wären sie unter Pferd und Boot verschwunden. */
  private raiseCarried(s: GameState): void {
    const here = [...this.tokens.keys()].flatMap((id) => s.tokens[id] ?? []);
    const layer = this.tokenLayer;
    for (const base of here.filter((t) => !carrierOf(t, (id) => s.tokens[id])))
      for (const r of ridersOf(here, base)) {
        const [rider, below] = [this.tokens.get(r.id), this.tokens.get(r.carrier!)];
        if (!rider || !below) continue;
        if (layer.getChildIndex(rider.root) < layer.getChildIndex(below.root))
          layer.addChild(rider.root);
      }
  }

  /** Tisch-Bildschirm: Ausschnitt und Drehung der SL übernehmen und die eigene Größe melden. */
  syncTableScreen(s: GameState, scene: Scene): void {
    const { device } = useTableDevice.getState();
    if (!isTableScreen(s.me, device)) {
      if (!this.tabled) return;
      // Kein Zuschauer mehr: Der Server hat den Rahmen schon gestrichen und lehnte die Meldung ab.
      if (s.me?.spectator) this.reportTable(null);
      this.tabled = null;
      this.world.rotation = 0;
      this.fit(scene);
      return;
    }
    this.entering = false;
    const { turn, spots } = s.tableView;
    const place = placeTable(this.app.screen, scene, {
      turn,
      spot: spots[scene.id],
      fieldPx: realFieldPx(device, window.devicePixelRatio || 1),
    });
    this.world.scale.set(place.scale);
    this.world.rotation = place.rotation;
    this.world.position.set(place.x, place.y);
    const { w, h } = place;
    if (w > 0 && h > 0) this.reportTable({ sceneId: scene.id, w, h, real: device.real });
  }

  /** Ausschnitt an die SL melden, wenn er sich ändert oder die Verbindung neu ist. */
  private reportTable(frame: TableFrame | null): void {
    if (!frame) {
      if (this.tabled) send({ type: 'screen.frame', frame: null });
      this.tabled = null;
      return;
    }
    const me = this.state?.me ?? null;
    const key = JSON.stringify(frame);
    if (this.tabled?.frame === key && this.tabled.me === me) return;
    this.tabled = { frame: key, me };
    send({ type: 'screen.frame', frame });
  }

  fit(scene: Scene): void {
    const { scale, x, y } = fitMap(this.app.screen, toolbarBox(this.app.canvas), scene);
    this.world.scale.set(scale);
    this.world.position.set(x, y);
  }

  /* --- Eingaben --- */

  private canDrag(id: string): boolean {
    const s = this.state;
    const tok = s?.tokens[id];
    if (!s || !tok || tok.locked) return false;
    if (s.me?.role === 'gm') return true;
    const me = actorId(s.me);
    const grid = s.scenes[tok.sceneId]?.gridSize ?? 0;
    return (
      !s.adventure?.paused && !!me && playerMoves(tok, me, grid, () => Object.values(s.tokens))
    );
  }

  /**
   * Steht hier (auf halben Radius genau) eine Figur, die der Betrachter ziehen darf? Figuren im
   * Nachbarfeld berühren den Punkt nur mit dem Rand und zählen nicht.
   */
  private coveredByOwn(x: number, y: number): boolean {
    for (const [id, { root }] of this.tokens)
      if (root.hitArea?.contains(2 * (x - root.x), 2 * (y - root.y)) && this.canDrag(id))
        return true;
    return false;
  }

  /** Wird die Figur gerade gezogen (allein oder in der Gruppe)? */
  private dragging(id: string): boolean {
    const d = this.drag;
    return !!d && [...d.group, ...d.carried].some((m) => m.id === id);
  }

  private onTokenDown(e: FederatedPointerEvent, id: string): void {
    if (this.drag && e.button === 2) {
      e.stopPropagation();
      this.addWaypoint();
      return;
    }
    if (e.button === 2) {
      e.stopPropagation();
      this.startPress(e, id);
      this.startPan(e);
      return;
    }
    if (e.button !== 0) return;
    e.stopPropagation();
    this.startPress(e, id);
    // Umschalt wählt mehrere (SL: Gruppen bewegen; Spieler: mehrere Ziele für Angriff/Zauber,
    // der Server prüft jedes Ziel auf Sicht).
    const st = useGame.getState();
    // Teil einer Auswahl gegriffen: Auswahl behalten und die ganze Gruppe ziehen.
    const inGroup =
      st.selectedTokenIds.includes(id) &&
      st.selectedTokenIds.length + countThings(this.picks.things) > 1;
    if (e.shiftKey || !inGroup || !this.canDrag(id)) st.selectToken(id, e.shiftKey);
    if (this.canDrag(id)) this.grabToken(e, id);
  }

  /** Figur greifen, samt Auswahl; `thing`: gegriffen ist eigentlich dieses Objekt oder Licht. */
  private grabToken(e: FederatedPointerEvent, id: string, thing: ThingRef | null = null): void {
    const view = this.tokens.get(id)!;
    const p = this.world.toLocal(e.global);
    // Wie der Server: ab der gespeicherten Stelle prüfen (nicht ab der gezeichneten).
    const tok = this.state?.tokens[id];
    const start = tok ? { x: tok.x, y: tok.y } : { x: view.root.x, y: view.root.y };
    const group = dragGroup(
      id,
      useGame.getState().selectedTokenIds,
      this.state?.tokens ?? {},
      (x) => this.canDrag(x) && this.tokens.has(x),
    ).slice(0, TOKEN_GROUP_MAX);
    const ids = group.map((m) => m.id);
    this.drag = {
      id,
      dx: view.root.x - p.x,
      dy: view.root.y - p.y,
      sx: view.root.x,
      sy: view.root.y,
      moved: false,
      from: start,
      ok: start,
      waypoints: [],
      additive: e.shiftKey,
      thing,
      group,
      carried: tok ? carriedWith(this.state?.tokens ?? {}, tok, ids) : [],
    };
    if (useGame.getState().selectedTokenIds.includes(id)) this.picks.hold();
    for (const m of [...this.drag.group, ...this.drag.carried]) {
      const v = this.tokens.get(m.id);
      if (!v) continue;
      v.stopGlide();
      this.tokenLayer.addChild(v.root); // nach oben holen
    }
    view.root.cursor = 'grabbing';
  }

  private onBackgroundDown(e: FederatedPointerEvent): void {
    this.entering = false;
    if (this.drag && e.button === 2) {
      this.addWaypoint();
      return;
    }
    const tool = useGame.getState().mapTool;
    if (e.button === 0 && this.cellTool.down(tool, this.world.toLocal(e.global))) return;
    if (e.button === 0 && this.fogEditor.down(tool, this.world.toLocal(e.global))) return;
    if (e.button === 0 && tool === 'wall') {
      this.walls.down(this.world.toLocal(e.global), this.world.scale.x);
      return;
    }
    if (e.button === 0 && tool === 'door') {
      this.walls.doorDown(this.world.toLocal(e.global));
      return;
    }
    if (e.button === 0 && tool === 'pin') {
      const p = this.world.toLocal(e.global);
      useGame.getState().openPin({ x: Math.round(p.x), y: Math.round(p.y) });
      return;
    }
    if (e.button === 0 && tool === 'loot') {
      const p = this.world.toLocal(e.global);
      useGame.getState().openLoot({ draft: newLootInput(p.x, p.y) });
      return;
    }
    if (
      e.button === 0 &&
      this.propTool.down(this.world.toLocal(e.global), this.world.scale.x, e.global)
    )
      return;
    if (
      e.button === 0 &&
      this.lightTool.down(this.world.toLocal(e.global), this.world.scale.x, e.global)
    )
      return;
    const shown = tool === 'plate-link' && e.button === 0 ? this.shownScene() : null;
    // Ohne Rücksprung: Ziehen verschiebt dabei weiter die Karte.
    if (shown)
      this.plateLink.down(shown, this.world.toLocal(e.global), this.world.scale.x, e.global);
    if (e.button === 0 && tool === 'table-screen') {
      this.tableFrame.down(this.world.toLocal(e.global), this.world.scale.x);
      return;
    }
    if (e.button === 0 && tool === 'grid-align') {
      this.align.down(this.world.toLocal(e.global));
      return;
    }
    if (e.button === 0 && tool === 'map-scan') {
      this.scan.down(this.world.toLocal(e.global));
      return;
    }
    if (e.button === 0 && this.prefab.down(this.world.toLocal(e.global), this.world.scale.x))
      return;
    if (e.button === 0 && tool === 'area-place') {
      const { areaDraft, areaMoveId } = useGame.getState();
      const scene = this.shownScene();
      if (areaMoveId) {
        this.dropMovedArea(this.world.toLocal(e.global));
        return;
      }
      if (areaDraft && scene)
        this.placeArea(this.placer.down(this.world.toLocal(e.global), areaDraft, scene));
      this.previewArea();
      return;
    }
    if (tool === 'pan' && e.button === 0 && e.altKey) {
      this.sendPing(e.global.x, e.global.y, e.shiftKey);
      return;
    }
    if (e.button === 0) {
      const p = this.world.toLocal(e.global);
      if (this.draw.down(tool, p.x, p.y, this.world.scale.x)) return;
    }
    if (tool === 'pointer' && e.button === 0) {
      this.pointer = { x: e.global.x, y: e.global.y };
      this.stick.hold('press', true);
      return;
    }
    if (tool === 'ruler' && e.button === 0) {
      const p = this.world.toLocal(e.global);
      this.ruler = { x: p.x, y: p.y };
      return;
    }
    this.startPress(e, null);
    if (this.grabThings(e, tool)) return;
    this.pressProp(e, tool);
    // Rahmen ziehen wählt Figuren: mit dem Werkzeug oder Umschalt+Ziehen.
    if (e.button === 0 && (tool === 'select' || (tool === 'pan' && e.shiftKey))) {
      this.lasso.down(this.world.toLocal(e.global), e.shiftKey);
      return;
    }
    if (this.hasSelection() && e.button === 0 && !e.shiftKey) useGame.getState().selectToken(null);
    this.startPan(e);
  }

  private hasSelection(): boolean {
    return useGame.getState().selectedTokenIds.length + countThings(this.picks.things) > 0;
  }

  /** Ausgewähltes Objekt oder Licht gegriffen: Die ganze Auswahl zieht mit, eine Figur darin führt. */
  private grabThings(e: FederatedPointerEvent, tool: MapTool): boolean {
    if (e.button !== 0 || e.shiftKey || (tool !== 'pan' && tool !== 'select')) return false;
    // Zweiter Finger beim Ziehen: nichts Neues greifen.
    if (this.drag || this.picks.dragging) return false;
    const [p, zoom] = [this.world.toLocal(e.global), this.world.scale.x];
    const thing = this.picks.hit(p, zoom);
    if (!thing) return false;
    const { selectedTokenId, selectedTokenIds } = useGame.getState();
    const lead = [selectedTokenId, ...selectedTokenIds].find(
      (id) => id !== null && this.tokens.has(id) && this.canDrag(id),
    );
    if (!lead) return this.picks.down(p, zoom);
    this.grabToken(e, lead, thing);
    return true;
  }

  /** Türgriff gedrückt: Maus schaltet sofort, der Finger erst beim Loslassen ohne Ziehen. */
  private pressDoor(e: FederatedPointerEvent, click: () => void): void {
    const { mapTool } = useGame.getState();
    if (e.pointerType === 'mouse' || (mapTool !== 'pan' && mapTool !== 'select')) return click();
    this.doorTap = { click, x: e.global.x, y: e.global.y };
    this.startPress(e, null);
  }

  /** Klick auf etwas Bedienbares mit freier Hand; die SL nur, wenn nichts gewählt ist. */
  private pressProp(e: FederatedPointerEvent, tool: MapTool): void {
    const { me } = useGame.getState();
    this.propTap = null;
    const second = this.propTimer !== undefined;
    this.dropPropSwap();
    if (second || !me || watching(me)) return;
    if (tool !== 'pan' || e.button !== 0 || e.shiftKey) return;
    if (me.role === 'gm' && this.hasSelection()) return;
    const msg = this.useAt(this.world.toLocal(e.global), me.role === 'gm');
    if (msg) this.propTap = { msg, x: e.global.x, y: e.global.y };
  }

  /** Freigegebenes Licht oder oberstes bedienbares Objekt an dieser Kartenstelle. */
  private useAt(p: { x: number; y: number }, isGm: boolean): UseMessage | null {
    const scene = this.shownScene();
    if (!scene) return null;
    const lights = scene.lights.filter((l) => l.usable);
    const light = lightNear(lights, p, USE_HIT_PX / this.world.scale.x);
    if (light) return { type: 'light.use', sceneId: scene.id, id: light.id, on: !light.on };
    const prop = usablePropAt(liveProps(scene, scene.props), p, isGm);
    return prop && { type: 'prop.use', sceneId: scene.id, id: prop.id };
  }

  private finishPropTap(): void {
    const tap = this.propTap;
    this.propTap = null;
    if (!tap) return;
    this.propTimer = setTimeout(() => {
      this.propTimer = undefined;
      send(tap.msg);
    }, DOUBLE_CLICK_MS);
  }

  private dropPropSwap(): void {
    clearTimeout(this.propTimer);
    this.propTimer = undefined;
  }

  private startPan(e: FederatedPointerEvent): void {
    this.pan = { x: e.global.x, y: e.global.y, wx: this.world.x, wy: this.world.y };
  }

  /* --- Kontextmenü: langes Drücken oder Rechtsklick --- */

  private startPress(e: FederatedPointerEvent, tokenId: string | null): void {
    const { mapTool, selectedTokenIds, picks } = useGame.getState();
    if (mapTool !== 'pan' && mapTool !== 'select') return;
    this.longPress.down(e, tokenId, selectedTokenIds, picks);
  }

  private openMenu(press: MapPress): void {
    const s = useGame.getState();
    const scene = this.shownScene();
    if (!scene || watching(s.me)) return;
    const isGm = s.me?.role === 'gm';
    const at = this.world.toLocal({ x: press.x, y: press.y });
    // Während des Drückens gelöschte Figuren fallen weg.
    const tokenId = press.tokenId && s.tokens[press.tokenId] ? press.tokenId : null;
    const before = press.selected.filter((id) => s.tokens[id]);
    const { door, thing } = isGm && !tokenId ? this.underPress(scene, at) : NOTHING_PRESSED;
    const picked = liveThings(press.picks, scene);
    const targets = menuTargets(tokenId, thing, before, picked);
    const props = scene.props.filter((p) => targets.props.includes(p.id));
    const lights = scene.lights.filter((l) => targets.lights.includes(l.id));
    const ride = rideOptions(s, tokenId, before);
    const actions = menuActions({
      tokenId,
      before,
      thing,
      door,
      picked,
      isGm,
      hasCopied: hasCopied(),
      mayPing: allowed(s, 'ping'),
      // Spieler bekommen weitere Bilder nur bei eigenen Figuren mitgeschickt.
      hasLooks: !!tokenId && !!s.tokens[tokenId]!.looks,
      hasConditions: !!tokenId && s.tokens[tokenId]!.conditions.length > 0,
      mayIntroduce:
        !!tokenId && !s.tokens[tokenId]!.ownerPlayerId && s.tokens[tokenId]!.name.trim() !== '',
      allHidden:
        targets.tokens.every((id) => s.tokens[id]!.hidden) && props.every((p) => !p.visible),
      allLocked: targets.tokens.every((id) => s.tokens[id]!.locked) && props.every((p) => p.locked),
      lit: lights.length ? lights.some((l) => l.on) : null,
      ride,
      hasClouds: !!scene.areas?.some((a) => a.air === 'cloud'),
    });
    if (!actions.length) return;
    // Was das Aufsetzen des Fingers begonnen hat, zurücknehmen.
    if (this.pan) this.world.position.set(this.pan.wx, this.pan.wy);
    this.pan = null;
    this.propTap = null;
    this.doorTap = null;
    this.lasso.cancel();
    this.cancelDrag();
    this.picks.release();
    // Ein gedrücktes Objekt außerhalb der Auswahl ersetzt sie nicht.
    const chosen = tokenId ? targets : { ...picked, tokens: before };
    s.selectTokens([...chosen.tokens], { ...chosen, sceneId: scene.id });
    const { x, y, touch } = press;
    this.menuHold = touch && allowed(s, 'ping') ? { x, y } : null;
    useMapMenu.getState().open({
      ...{ x, y, touch, at, sceneId: scene.id, tokenId, thing, doorId: door?.id ?? null },
      ...{ before, picked, targets, actions, ride },
    });
  }

  /** Tür, Licht oder Objekt an der gedrückten Stelle. */
  private underPress(scene: Scene, p: { x: number; y: number }) {
    const zoom = this.world.scale.x;
    const door = doorNear(scene.doors, p, doorRadius(zoom) * DOOR_HIT);
    return { door, thing: door ? null : thingAt(scene, p, THING_HIT_PX / zoom) };
  }

  /** Kopiertes an einer Kartenstelle einfügen. */
  pasteAt(at: { x: number; y: number }): boolean {
    const scene = this.shownScene();
    if (!scene) return false;
    return pasteCopied(scene.id, (lead) => {
      if (lead && 'size' in lead) return snapToGrid(at, lead.size, scene);
      const snap = lead && useGame.getState().propSnap;
      return snap ? snapProp({ ...lead.box, ...at }, scene) : at;
    });
  }

  private onMove(e: FederatedPointerEvent): void {
    this.pointer = { x: e.global.x, y: e.global.y };
    this.longPress.move(e.global);
    if (this.pinch) return;
    this.dragFromMenu(e.global);
    this.stick.moved();
    if (this.stick.pressed) return;
    const tap = this.propTap;
    if (tap && distance(tap, e.global) >= DRAG_MIN_PX) this.propTap = null;
    if (this.doorTap && distance(this.doorTap, e.global) > PRESS_SLOP_PX) {
      this.doorTap = null;
      this.startPan(e);
    }
    if (this.picks.move(this.world.toLocal(e.global), this.world.scale.x)) return;
    this.plateLink.move(e.global);
    if (this.propTool.move(this.world.toLocal(e.global), this.world.scale.x, e.global)) return;
    if (this.lightTool.move(this.world.toLocal(e.global), this.world.scale.x, e.global)) return;
    if (this.alignMove(this.world.toLocal(e.global))) return;
    if (this.scan.move(this.world.toLocal(e.global), this.world.scale.x)) return;
    if (this.lasso.move(this.world.toLocal(e.global), this.world.scale.x)) return;
    if (this.tableFrame.move(this.world.toLocal(e.global), this.world.scale.x)) return;
    if (this.prefab.move(this.world.toLocal(e.global), this.world.scale.x)) return;
    if (this.drag) {
      const view = this.tokens.get(this.drag.id);
      if (!view) return;
      const d = this.drag;
      const blockers = this.blockers();
      const p = this.world.toLocal(e.global);
      const x = Math.round(p.x + d.dx);
      const y = Math.round(p.y + d.dy);
      const px = Math.hypot(p.x + d.dx - d.sx, p.y + d.dy - d.sy) * this.world.scale.x;
      if (!d.moved && px < DRAG_MIN_PX) return;
      // An der Wand stehen bleiben statt hindurch.
      if (groupCrossesWall(d.group, d.ok, { x, y }, blockers)) return;
      // Um eine Ecke gezogen: letzter freier Punkt wird Wegpunkt (Server prüft jede Teilstrecke).
      const anchor = d.waypoints.at(-1) ?? d.from;
      if (groupCrossesWall(d.group, anchor, { x, y }, blockers)) d.waypoints.push(d.ok);
      d.ok = { x, y };
      this.placeGroup([...d.group, ...d.carried], d.ok);
      this.picks.shift({ x: d.ok.x - d.from.x, y: d.ok.y - d.from.y });
      d.moved = true;
      this.showDragPath();
    } else if (useGame.getState().mapTool === 'area-place') {
      const p = this.world.toLocal(e.global);
      this.placer.move(p);
      if (useGame.getState().areaMoveId) this.previewMovedArea(p);
      else this.previewArea();
    } else if (isDrawTool(useGame.getState().mapTool)) {
      const p = this.world.toLocal(e.global);
      this.draw.move(p.x, p.y);
      const line = this.draw.templateLine();
      if (line) this.showMeasure(...line);
    } else if (this.ruler) {
      const p = this.world.toLocal(e.global);
      this.showMeasure(this.ruler.x, this.ruler.y, p.x, p.y, true);
    } else if (this.walls.move(this.world.toLocal(e.global))) {
      // Wandzug folgt dem Zeiger
    } else if (this.cellTool.move(this.world.toLocal(e.global), e.buttons)) {
      // Felder gemalt
    } else if (this.fogEditor.move(this.world.toLocal(e.global), e.buttons)) {
      // Nebel bearbeitet
    } else if (this.pan) {
      this.world.position.set(
        this.pan.wx + e.global.x - this.pan.x,
        this.pan.wy + e.global.y - this.pan.y,
      );
    }
  }

  /** Finger nach dem Öffnen des Menüs weitergezogen: Menü zu, der Finger zeigt. */
  private dragFromMenu(p: { x: number; y: number }): void {
    if (!this.menuHold || distance(this.menuHold, p) < HOLD_POINT_PX) return;
    this.menuHold = null;
    useMapMenu.getState().close();
    this.stick.hold('press', true);
  }

  /** Kartenstelle unter dem Zeiger; null außerhalb der Karte oder ohne Recht. */
  private stickSpot(): StickSpot | null {
    const p = this.pointer;
    const { width, height } = this.app.screen;
    if (!p || p.x < 0 || p.y < 0 || p.x > width || p.y > height) return null;
    if (!this.sceneId || !allowed(useGame.getState(), 'ping')) return null;
    const { x, y } = this.world.toLocal(p);
    return { sceneId: this.sceneId, at: { x: Math.round(x), y: Math.round(y) } };
  }

  private shownScene(): Scene | undefined {
    return this.sceneId ? this.state?.scenes[this.sceneId] : undefined;
  }

  /** Zauberfläche aus dem Bogen an die gewählte Stelle setzen (null = Richtung fehlt noch). */
  private placeArea(spot: AreaSpot | null): void {
    const { areaDraft, setMapTool } = useGame.getState();
    if (!areaDraft || !spot) return;
    send({ ...areaDraft, ...spot });
    setMapTool('pan');
  }

  /** Fläche, die gerade versetzt wird, an der Stelle des Zeigers. */
  private movingArea(p: { x: number; y: number }): ReturnType<typeof movedArea> | null {
    const { areaMoveId, me } = useGame.getState();
    const scene = this.shownScene();
    const area = scene?.areas?.find((a) => a.id === areaMoveId);
    return scene && area ? movedArea(area, p, scene, me?.role === 'gm') : null;
  }

  private previewMovedArea(p: { x: number; y: number }): void {
    const moved = this.movingArea(p);
    const scene = this.shownScene();
    if (moved && scene)
      this.areas.showPreview(
        fixedCircle(moved.area, scene),
        moved.ok ? moved.area.color : AREA_BLOCKED_COLOR,
        moved.area.heat && heatCircle(moved.area, moved.area.heat, scene.gridSize),
      );
  }

  /** Klick beim Versetzen; außer Reichweite bleibt das Werkzeug an (Vorschau ist rot). */
  private dropMovedArea(p: { x: number; y: number }): void {
    const moved = this.movingArea(p);
    if (moved && !moved.ok) {
      this.previewMovedArea(p);
      return;
    }
    // Inzwischen beendet: nur noch das Werkzeug weglegen.
    if (moved) {
      const { id, x, y } = moved.area;
      send({ type: 'area.move', id, at: { x, y } });
    }
    useGame.getState().setMapTool('pan');
  }

  /** Kegel, Linie oder Würfel losgelassen: steht die Richtung, wird gewirkt. */
  private finishArea(): void {
    const { areaDraft } = useGame.getState();
    const scene = this.shownScene();
    if (areaDraft && scene) this.placeArea(this.placer.up(areaDraft, scene));
  }

  private previewArea(): void {
    const { areaDraft } = useGame.getState();
    const scene = this.shownScene();
    if (!areaDraft || !scene) return;
    const shape = this.placer.preview(areaDraft, scene);
    this.areas.showPreview(
      fixedCircle(shape, scene),
      areaDraft.color,
      areaDraft.heat && heatCircle(shape, areaDraft.heat, scene.gridSize),
    );
  }

  private showMeasure(ax: number, ay: number, bx: number, by: number, share = false): void {
    const scene = this.sceneId ? this.state?.scenes[this.sceneId] : undefined;
    if (!scene) return;
    this.measureLayer.show(scene, ax, ay, bx, by, this.world.scale.x);
    const now = performance.now();
    if (share && useGame.getState().shareRuler && now - this.rulerSent > RULER_SEND_MS) {
      this.rulerSent = now;
      const r = Math.round;
      send({
        type: 'map.ruler',
        sceneId: scene.id,
        line: { ax: r(ax), ay: r(ay), bx: r(bx), by: r(by) },
      });
    }
  }

  private stopSharedRuler(): void {
    if (!this.rulerSent || !this.sceneId) return;
    this.rulerSent = 0;
    send({ type: 'map.ruler', sceneId: this.sceneId, line: null });
  }

  /* --- Zaubereffekte --- */

  /** Nach `render` aufrufen: Figuren und Flächen des neuen Stands sind dann da. */
  playSpells(prev: GameState, next: GameState): void {
    const scene = this.sceneId ? next.scenes[this.sceneId] : undefined;
    if (!scene || !spellFxOn()) return;
    const now = performance.now();
    if (useDice3D.getState().on && newRoll(prev, next)) this.diceUntil = now + AFTER_DICE_MS;
    for (const cue of spellFxFor(prev, next)) {
      if (cue.type === 'token') {
        const spot = this.tokenSpot(next, scene, cue.tokenId);
        if (spot)
          this.spells.play(
            cue.kind,
            spot,
            cue.tokenId,
            cue.afterDice ? Math.max(now, this.diceUntil) : now,
          );
      } else this.playArea(next, scene, cue, now);
    }
  }

  private tokenSpot(s: GameState, scene: Scene, id: string): FxSpot | null {
    const tok = s.tokens[id];
    if (!tok || !this.tokens.has(id)) return null;
    const unit = (tok.size * scene.gridSize) / 2;
    const circle = { x: tok.x, y: tok.y, r: unit };
    return { circle, unit, follow: () => this.tokens.get(id)?.root };
  }

  private playArea(
    s: GameState,
    scene: Scene,
    cue: Extract<FxCue, { type: 'area' }>,
    now: number,
  ): void {
    const placed = placedAreas(scene, Object.values(s.tokens)).find(
      (p) => p.area.id === cue.areaId,
    );
    if (!placed || this.areasPlayed.has(cue.areaId)) return;
    this.areasPlayed.add(cue.areaId);
    const { carrierId } = placed;
    const color = cue.kind === 'plain' ? placed.area.color : undefined;
    const spot = {
      circle:
        placed.circle.clip || placed.circle.inner
          ? { ...placed.circle, poly: circleOutline(placed.circle) }
          : placed.circle,
      unit: scene.gridSize / 2,
      ...(carrierId ? { follow: () => this.tokens.get(carrierId)?.root } : {}),
    };
    this.spells.play(cue.kind, spot, cue.areaId, now, color);
  }

  /* --- Ping und geteilte Lineale --- */

  private syncSignals(s: GameState, scene: Scene): void {
    const p = s.ping;
    if (p && p.n !== this.lastPing) {
      this.lastPing = p.n;
      if (p.sceneId === scene.id) {
        const { color, mine, name } = signalSender(s, p.from);
        this.pings.setReduced(useMotion.getState().reduced);
        this.pings.add(p.x, p.y, color, name);
        // Der Tisch-Bildschirm folgt nur seinem eigenen Ausschnitt.
        if (p.focus && !this.tabled) {
          if (p.zoom !== null && !mine) this.world.scale.set(clampScale(p.zoom));
          this.centerOn(p.x, p.y);
        }
      }
    }
    this.speech.sync(useSpeechShown.getState().on ? s.speech.bubbles : {}, textScale());
    this.pointers.sync(
      Object.entries(s.pointers)
        .filter(([, p]) => p.sceneId === scene.id)
        .map(([from, p]) => ({ from, at: p.at, seen: p.seen, ...signalSender(s, from) })),
    );
    const seen = new Set<string>();
    for (const [from, r] of Object.entries(s.rulers)) {
      if (r.sceneId !== scene.id) continue;
      seen.add(from);
      let layer = this.remoteRulers.get(from);
      if (!layer) {
        layer = new MeasureLayer();
        this.remoteRulers.set(from, layer);
        this.world.addChild(layer.root);
      }
      const { ax, ay, bx, by } = r.line;
      layer.show(scene, ax, ay, bx, by, this.world.scale.x);
    }
    for (const [from, layer] of this.remoteRulers)
      if (!seen.has(from)) {
        layer.destroy();
        this.remoteRulers.delete(from);
      }
  }

  /** Ganze Karte zu klein für den Finger? Dann heran an die eigene Figur. */
  private enterScene(s: GameState, scene: Scene): void {
    const [own] = ownTokens(s, scene.id);
    if (!own) return;
    this.entering = false;
    const scale = jumpScale(this.world.scale.x, scene.gridSize);
    if (scale === this.world.scale.x) return;
    this.world.scale.set(scale);
    this.centerOn(own.x, own.y);
  }

  /** Karte auf die eigene Figur schieben und sie kurz markieren (nur hier zu sehen). */
  jumpToOwn(cycle: boolean): void {
    const s = this.state;
    const scene = s && this.sceneId ? s.scenes[this.sceneId] : undefined;
    if (!s || !scene) return;
    const all = ownTokens(s, scene.id);
    const own = cycle ? jumpTarget(all, this.center(), scene.gridSize) : all[0];
    if (!own) return;
    this.world.scale.set(jumpScale(this.world.scale.x, scene.gridSize));
    this.centerOn(own.x, own.y);
    this.pings.setReduced(useMotion.getState().reduced);
    this.pings.add(own.x, own.y, signalSender(s, s.me?.playerId ?? '').color);
  }

  private centerOn(x: number, y: number): void {
    this.entering = false;
    const { width, height } = this.app.screen;
    const sc = this.world.scale.x;
    this.world.position.set(width / 2 - x * sc, height / 2 - y * sc);
  }

  private sendPing(globalX: number, globalY: number, focus: boolean): void {
    this.pingAt(this.world.toLocal({ x: globalX, y: globalY }), focus);
  }

  /** Signal an einer Kartenstelle. */
  pingAt(p: { x: number; y: number }, focus = false): void {
    if (!this.sceneId || !allowed(useGame.getState(), 'ping')) return;
    const isGm = useGame.getState().me?.role === 'gm';
    send({
      type: 'map.ping',
      sceneId: this.sceneId,
      x: Math.round(p.x),
      y: Math.round(p.y),
      focus: isGm && focus,
    });
  }

  private onDoubleClick = (e: MouseEvent): void => {
    const tool = useGame.getState().mapTool;
    if (isFogTool(tool)) {
      this.fogEditor.finish();
      return;
    }
    if (tool === 'wall') {
      this.walls.finish();
      return;
    }
    if (tool !== 'pan') return;
    const rect = this.app.canvas.getBoundingClientRect();
    this.sendPing(e.clientX - rect.left, e.clientY - rect.top, e.shiftKey);
  };

  private onUp(): void {
    this.menuHold = null;
    this.stick.hold('press', false);
    this.pan = null;
    this.ruler = null;
    this.measureLayer.hide();
    this.reach.hide();
    this.stopSharedRuler();
    this.draw.up();
    this.fogEditor.up();
    this.cellTool.up();
    if (useGame.getState().mapTool === 'door') this.walls.doorUp();
    this.finishLasso();
    this.tableFrame.up();
    this.prefab.up(this.world.scale.x);
    this.propTool.up();
    this.plateLink.up(this.shownScene() ?? null);
    this.lightTool.up();
    this.finishPropTap();
    this.doorTap?.click();
    this.doorTap = null;
    this.picks.up();
    this.finishAlign();
    this.scan.up(this.world.scale.x);
    this.finishArea();
    const d = this.drag;
    this.drag = null;
    if (!d) return;
    if (d.moved) return this.dropGroup(d);
    // Nur geklickt: aus einer Gruppe dieses eine wählen.
    const grouped = d.group.length + countThings(this.picks.things) > 1;
    this.picks.release();
    if (!grouped || d.additive) return;
    const { selectToken, selectTokens } = useGame.getState();
    if (d.thing && this.sceneId) selectTokens([], { sceneId: this.sceneId, ...onlyThing(d.thing) });
    else selectToken(d.id);
  }

  private alignMove(p: { x: number; y: number }): boolean {
    const scene = this.sceneId ? this.state?.scenes[this.sceneId] : undefined;
    const { alignCells } = useGame.getState();
    return !!scene && this.align.move(p, alignCells, scene.gridType, this.world.scale.x);
  }

  /** Raster aus dem aufgezogenen Rahmen übernehmen (blendet es ein, sonst rastet nichts ein). */
  private finishAlign(): void {
    const scene = this.sceneId ? this.state?.scenes[this.sceneId] : undefined;
    const frame = this.align.up(this.world.scale.x);
    if (!scene || !frame) return;
    const placed = gridFromFrame(frame, scene.gridType);
    if (placed) send({ type: 'scene.update', id: scene.id, ...placed, gridVisible: true });
    else
      useGame
        .getState()
        .pushError(t('gridAlignRange', { min: String(GRID_SIZE_MIN), max: String(GRID_SIZE_MAX) }));
  }

  /** Figuren im gezogenen Rahmen auswählen, für die SL auch Objekte und Lichter. */
  private finishLasso(): void {
    const zoom = this.world.scale.x;
    const closed = this.lasso.close(zoom);
    const scene = this.shownScene();
    if (!closed || !scene) return;
    const isGm = this.state?.me?.role === 'gm';
    const { selectedTokenIds, selectTokens } = useGame.getState();
    const [tokens, things] = closed.add ? [selectedTokenIds, this.picks.things] : [[], NO_THINGS];
    const ref = isGm && closed.tap ? thingAt(scene, closed.at, THING_HIT_PX / zoom) : null;
    if (ref) return selectTokens(tokens, { sceneId: scene.id, ...toggleThing(things, ref) });
    const hits = closed.hits(
      Object.values(this.state?.tokens ?? {}).filter(
        (tok) => tok.sceneId === scene.id && !tok.locked && this.tokens.has(tok.id),
      ),
    );
    const found = {
      props: closed.hits(scene.props.filter((p) => !p.locked)),
      lights: closed.hits(scene.lights),
    };
    selectTokens(
      [...new Set([...tokens, ...hits])],
      isGm ? { sceneId: scene.id, ...mergeThings(things, found) } : null,
    );
  }

  /** Gezogene Figuren auf die neue Stelle der gegriffenen Figur (samt Abstand) setzen. */
  private placeGroup(group: readonly GroupMember[], at: { x: number; y: number }): void {
    for (const m of group) this.tokens.get(m.id)?.root.position.set(at.x + m.ox, at.y + m.oy);
  }

  /** Loslassen: gegriffene Figur rastet ein, die Formation bleibt. */
  private dropGroup(d: NonNullable<MapRenderer['drag']>): void {
    const tok = this.state?.tokens[d.id];
    const scene = this.sceneId ? this.state?.scenes[this.sceneId] : undefined;
    // Während des Ziehens gelöschte Figuren fallen weg.
    const group = d.group.filter((m) => this.tokens.has(m.id) && this.state?.tokens[m.id]);
    if (!tok || !scene || !group.length) return this.picks.release();
    const blockers = this.blockers();
    // Einrasten hinter eine Wand: dann ohne Einrasten stehen bleiben.
    const snapped = snapToGrid(d.ok, tok.size, scene);
    const end = groupCrossesWall(group, d.ok, snapped, blockers) ? d.ok : snapped;
    const anchor = d.waypoints.at(-1) ?? d.from;
    if (groupCrossesWall(group, anchor, end, blockers)) d.waypoints.push(d.ok);
    const path = dedupePath([d.from, ...d.waypoints, end]).slice(1, -1);
    this.placeGroup([...group, ...d.carried], end);
    const view = this.tokens.get(d.id);
    if (view) view.root.cursor = 'grab';
    this.dropped = {
      ids: new Set([...group, ...d.carried].map((m) => m.id)),
      until: performance.now() + DROP_SETTLE_MS,
    };
    const shift = (p: { x: number; y: number }, m: GroupMember) => ({
      x: p.x + m.ox,
      y: p.y + m.oy,
    });
    const things = this.picks.take({ x: end.x - d.from.x, y: end.y - d.from.y });
    // Mit Objekten nimmt nur der gemeinsame Schritt der SL alles zurück.
    if (!things) rememberMove(group.map((m) => m.id));
    const moves = group.map((m) => ({
      id: m.id,
      ...shift(end, m),
      ...(path.length ? { path: path.map((p) => shift(p, m)) } : {}),
    }));
    for (const m of moves) useGame.getState().moveTokenLocal(m.id, m.x, m.y);
    for (const m of d.carried) useGame.getState().moveTokenLocal(m.id, end.x + m.ox, end.y + m.oy);
    if (things) {
      useGame.getState().moveThingsLocal(scene.id, things);
      send({ type: 'mapGroup.move', sceneId: scene.id, tokens: moves, ...things });
    } else if (moves.length === 1) send({ type: 'token.move', ...moves[0]! });
    else send({ type: 'token.moveMany', moves });
  }

  /** Wegpunkt an der jetzigen Stelle der gezogenen Figur (eingerastet, wenn keine Wand stört). */
  private addWaypoint(): void {
    const d = this.drag;
    const scene = this.sceneId ? this.state?.scenes[this.sceneId] : undefined;
    const tok = d ? this.state?.tokens[d.id] : undefined;
    if (!d || !scene || !tok || d.waypoints.length >= MOVE_WAYPOINTS_MAX) return;
    const blockers = this.blockers();
    const anchor = d.waypoints.at(-1) ?? d.from;
    const snapped = snapToGrid(d.ok, tok.size, scene);
    const clear =
      !groupCrossesWall(d.group, anchor, snapped, blockers) &&
      !groupCrossesWall(d.group, snapped, d.ok, blockers);
    const p = clear ? snapped : d.ok;
    if (p.x === anchor.x && p.y === anchor.y) return;
    d.waypoints.push(p);
    d.moved = true;
    this.showDragPath();
  }

  /** Letzten Wegpunkt entfernen (nur, wenn der Weg ohne ihn frei ist). */
  private removeWaypoint(): void {
    const d = this.drag;
    if (!d || d.waypoints.length === 0) return;
    const rest = d.waypoints.slice(0, -1);
    const anchor = rest.at(-1) ?? d.from;
    if (groupCrossesWall(d.group, anchor, d.ok, this.blockers())) return;
    d.waypoints = rest;
    this.showDragPath();
  }

  /** Zieh-Vorgang abbrechen: Figur zurück an ihre Stelle. */
  private cancelDrag(): void {
    const d = this.drag;
    if (!d) return;
    this.longPress.cancel();
    this.drag = null;
    this.measureLayer.hide();
    this.reach.hide();
    this.picks.release();
    this.placeGroup([...d.group, ...d.carried], d.from);
    const view = this.tokens.get(d.id);
    if (view) view.root.cursor = 'grab';
  }

  /** Pfad der gezogenen Figur mit Kosten; im Kampf (Figur am Zug) mit Restbewegung. */
  private showDragPath(): void {
    const d = this.drag;
    const s = this.state;
    const scene = this.sceneId ? s?.scenes[this.sceneId] : undefined;
    if (!d || !s || !scene) return;
    const points = dedupePath([d.from, ...d.waypoints, d.ok]);
    this.measureLayer.showPath(
      scene,
      points,
      this.world.scale.x,
      this.groupBudget(d.group, points),
    );
    this.reach.show(reachZones(s, scene, d.id, d.from, d.ok), scene.gridSize, this.world.scale.x);
  }

  /** Restbewegung der Figur am Zug, falls sie mitgezogen wird. */
  private groupBudget(
    group: readonly GroupMember[],
    points: { x: number; y: number }[],
  ): PathBudget | null {
    for (const m of group) {
      const budget = this.pathBudget(m.id, points);
      if (budget) return budget;
    }
    return null;
  }

  private pathBudget(id: string, points: { x: number; y: number }[]): PathBudget | null {
    const s = this.state;
    const scene = this.sceneId ? s?.scenes[this.sceneId] : undefined;
    if (!s || !scene || !s.combat.active) return null;
    const tok = s.tokens[id];
    if (!tok) return null;
    const turnOf = (y: Token) =>
      turnMembers(s.combat).find((x) =>
        x.tokenId ? x.tokenId === y.id : !!x.characterId && x.characterId === y.characterId,
      );
    const own = turnOf(tok);
    const riders = own ? [] : ridersOf(Object.values(s.tokens), tok);
    const c = own ?? riders.map(turnOf).find((x) => !!x);
    if (!c) return null;
    const b = moveBudget(s, c);
    const [limit, used] = own ? [b.limit, b.moved] : [b.rideLimit, b.rode];
    if (limit === null) return null;
    return {
      cost: pathMeters(points, scene.gridSize, metersPerCell(scene)),
      left: Math.max(0, limit - used),
      format: meters,
    };
  }

  /**
   * Letzte Bewegung der ausgewählten Figur samt Gruppe zurücknehmen (Strg+Z). Bei Mehrfachauswahl
   * der SL greift der allgemeine Rückgängig-Schritt (Gruppenbewegung = ein Schritt).
   */
  private undoSelected(): boolean {
    const s = useGame.getState();
    const id = s.selectedTokenId;
    if (!id || !this.canDrag(id)) return false;
    const count = s.selectedTokenIds.length + countThings(this.picks.things);
    if (s.me?.role === 'gm' && count > 1) return false;
    return undoMove(id);
  }

  /** Strg+C / Strg+V: Auswahl kopieren und am Zeiger einfügen (nur SL). */
  private clipboardKey(e: KeyboardEvent): boolean {
    const key = e.key.toLowerCase();
    if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || e.repeat) return false;
    if ((key !== 'c' && key !== 'v') || this.state?.me?.role !== 'gm') return false;
    if (document.querySelector('[aria-modal="true"]')) return false;
    // Markierter Text (z. B. im Protokoll) geht vor.
    if (key === 'c') return !window.getSelection()?.toString() && copyToClipboard(mapSelection());
    return this.pasteAt(this.pointer ? this.world.toLocal(this.pointer) : this.center());
  }

  /** Wände und geschlossene Türen, die Spieler aufhalten (jetziger Stand); leer für die SL. */
  private blockers(): Wall[] {
    const s = this.state;
    const scene = this.sceneId ? s?.scenes[this.sceneId] : undefined;
    if (!scene || s?.me?.role === 'gm') return [];
    return movementWalls(scene.walls, scene.doors);
  }

  private onKey = (e: KeyboardEvent): void => {
    const tool = useGame.getState().mapTool;
    const el = e.target as HTMLElement | null;
    if (el?.closest('input, textarea, select, [contenteditable]')) return;
    if (this.drag) {
      // Beim Ziehen: Leertaste setzt Wegpunkt, Rücktaste nimmt ihn weg, Esc bricht ab.
      if (e.key === ' ') this.addWaypoint();
      else if (e.key === 'Backspace') this.removeWaypoint();
      else if (e.key === 'Escape') this.cancelDrag();
      else return;
      e.preventDefault();
      return;
    }
    if (e.key.toLowerCase() === POINT_KEY && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey) {
      if (!e.repeat && !document.querySelector('[aria-modal="true"]')) this.stick.hold('key', true);
      return;
    }
    if (this.picks.dragging && e.key === 'Escape') {
      this.picks.release();
      e.preventDefault();
      return;
    }
    if (this.lasso.active && e.key === 'Escape') {
      this.lasso.cancel();
      e.preventDefault();
      return;
    }
    const picking = tool === 'pan' || tool === 'select';
    if (picking && this.clipboardKey(e)) {
      e.preventDefault();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z' && picking) {
      if (this.undoSelected()) e.preventDefault();
      return;
    }
    if (tool === 'pan') {
      // Offene Beute oder Kartennotiz schließen (immer nur eine von beiden offen).
      // Gilt Esc einem Dialog darüber, bleibt das Fenster samt Eingaben stehen.
      const { lootOpen, pinOpen, openLoot } = useGame.getState();
      const dialog = document.querySelector('[aria-modal="true"]');
      if (e.key === 'Escape' && !dialog && (lootOpen || pinOpen)) openLoot(null);
      return;
    }
    if (tool === 'select' || tool === 'ruler' || tool === 'pointer' || isDrawTool(tool)) {
      if (e.key === 'Escape') useGame.getState().setMapTool('pan');
      return;
    }
    if (
      tool === 'pin' ||
      tool === 'loot' ||
      tool === 'plate-link' ||
      tool === 'area-place' ||
      tool === 'grid-align' ||
      tool === 'map-scan' ||
      tool === 'table-screen' ||
      isPrefabTool(tool)
    ) {
      const plain = !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey;
      if (plain && e.key.toLowerCase() === TURN_KEY) this.prefab.turn();
      if (e.key === 'Escape') useGame.getState().setMapTool('pan');
      return;
    }
    if (tool === 'prop' || tool === 'light') {
      if ((tool === 'prop' ? this.propTool : this.lightTool).key(e.key)) e.preventDefault();
      else if (e.key === 'Escape') useGame.getState().setMapTool('pan');
      return;
    }
    if (tool === 'wall') {
      if (e.key === 'Enter') this.walls.finish();
      else if (e.key === 'Escape') {
        if (this.walls.active) this.walls.cancel();
        else useGame.getState().setMapTool('pan');
      }
      return;
    }
    if (e.key === 'Enter' && !this.fogEditor.brushing) this.fogEditor.finish();
    else if (e.key === 'Escape') {
      this.cellTool.cancel();
      if (this.fogEditor.active) this.fogEditor.cancel();
      else useGame.getState().setMapTool('pan');
    }
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    // macOS verschluckt das Loslassen anderer Tasten, solange Cmd gedrückt ist.
    if (e.key.toLowerCase() === POINT_KEY || e.key === 'Meta') this.stick.hold('key', false);
  };

  /** Fenster verlassen: Loslassen käme hier nicht mehr an. */
  private onBlur = (): void => this.stick.stop();

  /* --- Touch: zwei Finger = zoomen + verschieben --- */

  private localPoint(e: PointerEvent): { x: number; y: number } {
    const rect = this.app.canvas.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }

  private onTouchDown = (e: PointerEvent): void => {
    if (e.pointerType !== 'touch') return;
    this.entering = false;
    this.touches.set(e.pointerId, this.localPoint(e));
    if (this.touches.size > 1) this.longPress.cancel();
    if (this.touches.size !== 2) return;
    const [a, b] = [...this.touches.values()] as [
      { x: number; y: number },
      { x: number; y: number },
    ];
    const mid = midpoint(a, b);
    const scale = this.world.scale.x;
    this.pinch = {
      dist: distance(a, b),
      scale,
      anchor: { x: (mid.x - this.world.x) / scale, y: (mid.y - this.world.y) / scale },
    };
    this.fogEditor.dropBrush();
    this.cellTool.cancel();
    this.lasso.cancel();
    this.tableFrame.cancel();
    this.prefab.cancel();
    this.propTool.cancel();
    this.plateLink.cancel();
    this.lightTool.cancel();
    this.propTap = null;
    this.scan.cancel();
    this.align.cancel();
    this.placer.reset();
    this.doorTap = null;
    // kein Klick: Auswahl behalten
    if (!this.drag?.moved) {
      this.drag = null;
      this.picks.release();
    }
    this.onUp(); // laufendes Ziehen sauber beenden
  };

  private onTouchMove = (e: PointerEvent): void => {
    if (!this.touches.has(e.pointerId)) return;
    this.touches.set(e.pointerId, this.localPoint(e));
    if (!this.pinch || this.touches.size < 2) return;
    const [a, b] = [...this.touches.values()] as [
      { x: number; y: number },
      { x: number; y: number },
    ];
    const r = pinchTransform(this.pinch, midpoint(a, b), distance(a, b));
    this.world.scale.set(r.scale);
    this.world.position.set(r.x, r.y);
  };

  private onTouchEnd = (e: PointerEvent): void => {
    if (e.type === 'pointercancel') {
      this.longPress.cancel();
      this.doorTap = null;
      this.cancelDrag();
      this.picks.release();
      this.plateLink.cancel();
      this.menuHold = null;
      this.stick.hold('press', false);
    }
    this.touches.delete(e.pointerId);
    if (this.touches.size < 2) this.pinch = null;
  };

  /**
   * Antippen wählt schon beim Aufsetzen; liegt danach das Feld der Figur unter dem Finger, träfe
   * der nachgereichte Klick einen seiner Knöpfe (z. B. „Laterne“ anzünden). Auf der Karte selbst
   * bleibt er: Doppeltippen setzt ein Signal.
   */
  private onTapEnd = (e: TouchEvent): void => {
    const touch = e.changedTouches[0];
    if (!touch || !e.cancelable) return;
    if (document.elementFromPoint(touch.clientX, touch.clientY) !== this.app.canvas)
      e.preventDefault();
  };

  private onWheel = (e: WheelEvent): void => {
    e.preventDefault();
    const rect = this.app.canvas.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    this.entering = false;
    const old = this.world.scale.x;
    const next = clampScale(old * Math.exp(-e.deltaY * 0.0015));
    const wx = (mx - this.world.x) / old;
    const wy = (my - this.world.y) / old;
    this.world.scale.set(next);
    this.world.position.set(mx - wx * next, my - wy * next);
    this.stick.moved();
  };

  /** Seitenkoordinaten eines Kartenpunkts (für Tests). */
  worldToPage(x: number, y: number): { x: number; y: number } {
    const p = this.world.toGlobal({ x, y });
    const rect = this.app.canvas.getBoundingClientRect();
    return { x: rect.left + p.x, y: rect.top + p.y };
  }

  /** Seitenkoordinaten (z. B. Mauszeiger beim Ablegen) in Kartenkoordinaten. */
  pageToWorld(px: number, py: number): { x: number; y: number } {
    const rect = this.app.canvas.getBoundingClientRect();
    return this.world.toLocal({ x: px - rect.left, y: py - rect.top });
  }

  /** Oberste sichtbare Figur unter einem Seitenpunkt (z. B. Ablegen aus dem Kompendium). */
  tokenAtPage(px: number, py: number): string | null {
    const rect = this.app.canvas.getBoundingClientRect();
    if (px < rect.left || px > rect.right || py < rect.top || py > rect.bottom) return null;
    return this.tokenAt(this.pageToWorld(px, py));
  }

  /** Nähme hier eine Figur den Klick an? Mit Notiz- oder Beute-Werkzeug sind Figuren gesperrt. */
  private tokenTakes(x: number, y: number): boolean {
    return this.tokenLayer.eventMode !== 'none' && this.tokenAt({ x, y }) !== null;
  }

  /** Oberste sichtbare Figur an einer Kartenstelle. */
  private tokenAt(p: { x: number; y: number }): string | null {
    const sceneId = this.state ? shownSceneId(this.state) : null;
    const grid = (sceneId && this.state?.scenes[sceneId]?.gridSize) || 0;
    let hit: string | null = null;
    for (const [id, view] of this.tokens) {
      const tok = this.state?.tokens[id];
      if (!tok || !view.root.visible) continue;
      const r = (tok.size * grid) / 2;
      if (Math.abs(p.x - view.root.x) <= r && Math.abs(p.y - view.root.y) <= r) hit = id;
    }
    return hit;
  }

  /** SL: alle Ansichten auf den eigenen Ausschnitt samt Zoom ziehen. */
  shareView(): void {
    if (!this.sceneId) return;
    const c = this.center();
    send({
      type: 'map.ping',
      sceneId: this.sceneId,
      x: Math.round(c.x),
      y: Math.round(c.y),
      focus: true,
      zoom: Math.round(this.world.scale.x * 1000) / 1000,
    });
  }

  /** SL: Bild als neues Objekt in die Mitte des sichtbaren Ausschnitts legen. */
  addProp(assetId: string): void {
    const { x, y } = this.center();
    if (this.sceneId) send({ type: 'prop.add', sceneId: this.sceneId, assetId, x, y });
  }

  /** Sichtbarer Ausschnitt: Mitte und Größe in Kartenpixeln. */
  area(): MapArea {
    const { width, height } = this.app.screen;
    const zoom = this.world.scale.x;
    return { ...this.center(), width: width / zoom, height: height / zoom };
  }

  center(): { x: number; y: number } {
    const { width, height } = this.app.screen;
    return this.world.toLocal({ x: width / 2, y: height / 2 });
  }

  /** Dezente Daueranimation (Funken in Schablonen): reicht mit niedriger Bildrate. */
  get ambient(): boolean {
    return (
      this.draw.layer.animated ||
      this.lighting.animated ||
      this.weather.animated ||
      this.motes.animated ||
      this.animations.animated ||
      [...this.tokens.values()].some((v) => v.pulsing)
    );
  }

  /** Läuft eine Animation, die jedes Bild neu gezeichnet werden muss? */
  get animating(): boolean {
    return this.pings.busy || this.tokenFx;
  }

  destroy(): void {
    this.destroyed = true;
    clearTimeout(this.urlTimer);
    this.dropPropSwap();
    this.app.ticker.remove(this.tickTokens);
    this.app.canvas.removeEventListener('dblclick', this.onDoubleClick);
    window.removeEventListener('keydown', this.onKey);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    this.stick.stop();
    this.pointers.destroy();
    this.speech.destroy();
    this.fog.destroy();
    this.lighting.destroy();
    this.floorGhost.destroy();
    this.below.destroy();
    this.walls.destroy();
    this.doors.destroy();
    this.areas.destroy();
    this.darkZones.destroy();
    this.regions.destroy();
    this.pins.destroy();
    this.loot.destroy();
    this.props.destroy();
    this.propTool.destroy();
    this.picks.destroy();
    this.uses.destroy();
    this.lightTool.destroy();
    this.travel.destroy();
    this.weather.destroy();
    this.motes.destroy();
    const c = this.app.canvas;
    c.removeEventListener('wheel', this.onWheel);
    c.removeEventListener('pointerdown', this.onTouchDown);
    c.removeEventListener('pointermove', this.onTouchMove);
    c.removeEventListener('pointerup', this.onTouchEnd);
    c.removeEventListener('pointercancel', this.onTouchEnd);
    c.removeEventListener('touchend', this.onTapEnd);
    this.longPress.cancel();
    useMapMenu.getState().close();
    this.lasso.destroy();
    this.tableFrame.destroy();
    this.prefab.destroy();
    this.align.destroy();
    this.scan.destroy();
    this.measureLayer.destroy();
    this.reach.destroy();
    this.draw.destroy();
    this.pings.destroy();
    this.trail.destroy();
    this.spells.destroy();
    for (const r of this.remoteRulers.values()) r.destroy();
    for (const v of this.tokens.values()) v.destroy();
    this.tokens.clear();
    this.animations.destroy();
  }
}

/** Farbe und Name hinter einem Signal oder Zeigestock (eigene ohne Namen). */
function signalSender(
  s: GameState,
  from: string,
): { color: string; mine: boolean; name: string | undefined } {
  const isGm = from === 'gm';
  const mine = isGm ? s.me?.role === 'gm' : s.me?.playerId === from;
  const name = isGm ? t('gm') : s.players[from]?.name;
  const color = isGm ? '#ebcf86' : (s.players[from]?.color ?? '#ffffff');
  return { color, mine, name: mine ? undefined : name };
}

let current: MapRenderer | null = null;

/** Spieler: Karte auf die eigene Figur schieben; `cycle`: bei mehreren reihum weiter. */
export function jumpToOwnToken(cycle = true): void {
  current?.jumpToOwn(cycle);
}

/** Figur unter einem Seitenpunkt (null = keine Karte oder keine Figur). */
export function tokenAtPage(px: number, py: number): string | null {
  return current?.tokenAtPage(px, py) ?? null;
}

/** Seitenpunkt in Kartenkoordinaten (null = keine Karte). */
export function pageToMap(px: number, py: number): { x: number; y: number } | null {
  return current?.pageToWorld(px, py) ?? null;
}

/** SL: Ansicht aller auf den eigenen Ausschnitt ziehen. */
export function shareMapView(): void {
  current?.shareView();
}

const addMapProp = (assetId: string): void => current?.addProp(assetId);

const mapArea = (): MapArea | null => current?.area() ?? null;

/** Einträge des Kontextmenüs, die auf die Karte wirken. */
const MENU_HANDLERS: MapMenuHandlers = {
  paste: (menu: Menu) => current?.pasteAt(menu.at),
  ping: (menu: Menu) => current?.pingAt(menu.at),
};

/** Mitte des sichtbaren Kartenausschnitts in Kartenkoordinaten. */
export function mapCenter(): { x: number; y: number } | null {
  return current?.center() ?? null;
}

/** Pixeldichte der Karte: höchstens die des Geräts, gedeckelt je Grafikqualität. */
function mapResolution(): number {
  return Math.min(qualityParams().maxResolution, window.devicePixelRatio || 1);
}

function isCoarsePointer(): boolean {
  return typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches === true;
}

/** Hinweis beim Versetzen einer Fläche; null = es wird keine versetzt. */
function movingHint(s: GameState): string | null {
  if (!s.areaMoveId) return null;
  const scene = s.scenes[shownSceneId(s) ?? ''];
  const max = scene?.areas?.find((a) => a.id === s.areaMoveId)?.motion?.cells;
  return s.me?.role === 'gm' || !max ? t('areaMoving') : t('areaMovingMax', { n: max });
}

const isTravelTool = (tool: MapTool) => tool.startsWith('travel-');

/** Bedienhinweis unten links, passend zum Werkzeug. */
/** Unterkante der Zugleiste im Kartenfeld, aus Sicht des Lesers (0 = keine): Blasen bleiben darunter. */
function barBottom(canvas: HTMLCanvasElement): number {
  const bar = canvas.closest('.map')?.querySelector<HTMLElement>('.initiative-bar');
  const top = bar?.offsetParent;
  return bar && top instanceof HTMLElement ? top.offsetTop + bar.offsetTop + bar.offsetHeight : 0;
}

function hintFor(
  tool: MapTool,
  isGm: boolean,
  mayPing: boolean,
  readOnly: boolean,
  aiming: 'areaAiming' | 'areaTurning' | 'areaPlacing',
  moving: string | null,
): string {
  if (tool === 'ruler') return t('rulerHint');
  if (tool === 'pointer') return t('pointerHint');
  if (tool === 'select') return t(isGm ? 'selectHintGm' : 'selectHint');
  if (tool === 'draw-erase') return t('eraseHint');
  if (tool === 'draw-text') return t('drawTextHint');
  if (isDrawTool(tool)) return t('drawHint');
  if (tool.endsWith('-rect') && isFogTool(tool)) return t('fogHintRect');
  if (isBrushTool(tool)) return t('fogHintBrush');
  if (tool.endsWith('-cell')) return t('fogHintCell');
  if (isFogTool(tool)) return t('fogHintPoly');
  if (tool === 'travel-go') return t('travelHintGo');
  if (tool === 'travel-terrain') return t('travelHintPaint');
  if (tool === 'wall') return t('wallHint');
  if (tool === 'door') return t('doorHint');
  if (tool === 'pin') return t('pinHint');
  if (tool === 'loot') return t('lootHint');
  if (tool === 'prop') return t('propHint');
  if (tool === 'light') return t('lightHint');
  if (tool === 'grid-align') return t('gridAlignHint');
  if (tool === 'map-scan') return t('mapScanHint');
  if (tool === 'table-screen') return t('tableToolHint');
  if (tool === 'prefab-frame') return t('prefabFrameHint');
  if (tool === 'prefab-place') return t('prefabPlaceHint');
  if (moving) return moving;
  if (tool === 'area-place') return t(aiming);
  if (isCoarsePointer())
    return readOnly
      ? t('mapHintTouch')
      : `${t('mapHintTouch')} · ${t(mayPing ? 'mapMenuHintPoint' : 'mapMenuHint')}`;
  if (!mayPing) return t('mapHint');
  return `${t('mapHint')} · ${t(isGm ? 'pingHint' : 'pingHintPlayer')}`;
}

export function MapView() {
  const spectator = useSpectator();
  const hostRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const host = hostRef.current!;
    let cancelled = false;
    let renderer: MapRenderer | null = null;
    let unsub: (() => void) | null = null;
    let loop: ReturnType<typeof renderOnDemand> | null = null;
    const app = new Application();
    void app
      .init({
        resizeTo: host,
        background: '#120f0b',
        antialias: true,
        autoDensity: true,
        resolution: mapResolution(),
      })
      .then(() => {
        if (cancelled) {
          app.destroy(true);
          return;
        }
        host.appendChild(app.canvas);
        renderer = new MapRenderer(app);
        current = renderer;
        (window as unknown as { __vttMap: MapRenderer }).__vttMap = renderer;
        const r = renderer;
        loop = renderOnDemand(
          app,
          host,
          () => r.animating,
          () => r.ambient,
        );
        renderer.render(useGame.getState());
        // Pixi hört nur auf die Fenstergröße; „Nur Karte“ ändert allein das Kartenfeld.
        const sized = new ResizeObserver(() => {
          app.resize();
          // Bildschirm am Tisch: Karte wieder ganz ins Bild rücken.
          const st = useGame.getState();
          const shown = st.scenes[shownSceneId(st) ?? ''];
          if (st.me?.spectator && shown) {
            r.fit(shown);
            r.syncTableScreen(st, shown);
          }
          loop?.wake();
        });
        sized.observe(host);
        const unsubGame = useGame.subscribe((s, prev) => {
          loop?.wake();
          renderer?.render(s);
          renderer?.playSpells(prev, s);
        });
        const unsubDoors = useDoorTool.subscribe(() => {
          loop?.wake();
          renderer?.render(useGame.getState());
        });
        const unsubScan = useMapScan.subscribe(() => {
          loop?.wake();
          renderer?.render(useGame.getState());
        });
        const unsubTable = useTableDevice.subscribe(() => {
          loop?.wake();
          renderer?.render(useGame.getState());
        });
        const unsubSpeech = useSpeechShown.subscribe(() => {
          loop?.wake();
          renderer?.render(useGame.getState());
        });
        const unsubTravel = useTravelTool.subscribe(() => {
          loop?.wake();
          renderer?.render(useGame.getState());
        });
        const unsubReadability = onReadabilityChange(() => {
          loop?.wake();
          renderer?.render(useGame.getState());
        });
        // Schwächere Grafikstufe: weniger Pixel (Handys haben oft 3× Pixeldichte).
        const unsubQuality = useQuality.subscribe(() => {
          const res = mapResolution();
          if (res === app.renderer.resolution) return;
          app.renderer.resize(app.screen.width, app.screen.height, res);
          loop?.wake();
        });
        unsub = () => {
          sized.disconnect();
          unsubGame();
          unsubDoors();
          unsubScan();
          unsubTable();
          unsubSpeech();
          unsubTravel();
          unsubReadability();
          unsubQuality();
        };
      });
    return () => {
      cancelled = true;
      unsub?.();
      loop?.destroy();
      if (renderer) {
        renderer.destroy();
        if (current === renderer) current = null;
        app.destroy(true, { children: true });
      }
    };
  }, []);

  const scene = useGame((s) => {
    const id = shownSceneId(s);
    return id ? s.scenes[id] : undefined;
  });
  const isGm = useGame((s) => s.me?.role === 'gm');
  const mayPing = useAllowed('ping');
  const tool = useGame((s) => s.mapTool);
  const aiming = useGame((s) => {
    const shape = s.areaDraft?.shape;
    if (shape === 'cube') return 'areaTurning';
    return isDirected(shape) ? 'areaAiming' : 'areaPlacing';
  });
  const moving = useGame((s) => movingHint(s));
  const hint = hintFor(tool, isGm, mayPing, spectator, aiming, moving);
  // Am Handy liegt die Karte über dem Reiter: Fläche aus dem Bogen setzen heißt erst hinscrollen.
  const placingArea = tool === 'area-place';
  useEffect(() => {
    if (!placingArea) return;
    // Erst wenn der Bogen zu ist.
    const frame = requestAnimationFrame(() =>
      hostRef.current?.scrollIntoView({ block: 'nearest' }),
    );
    return () => cancelAnimationFrame(frame);
  }, [placingArea]);

  return (
    <div className="map">
      <div ref={hostRef} className="map-canvas" data-testid="map" />
      {!scene && <div className="map-empty">{isGm ? t('noScene') : t('waitingForScene')}</div>}
      {scene && (
        <MapToolbar
          scene={scene}
          isGm={isGm}
          onShareView={shareMapView}
          onAddProp={addMapProp}
          onOwnToken={() => jumpToOwnToken()}
          viewArea={mapArea}
        />
      )}
      {/* Oben mittig: Zugleiste, darunter (je nach Höhe der Leiste) der Monsterzug. */}
      <Facing>
        <div className="map-top">
          <PauseBanner />
          <InitiativeBar />
          <CrawlBar />
          <MonsterTurn />
        </div>
      </Facing>
      {scene && isGm && <FloorBar scene={scene} />}
      <LegendaryBar />
      <SelectedTokenChip />
      {scene && isGm && <PinBulkBar scene={scene} />}
      {scene && isGm && <PrefabTurnBar scene={scene} />}
      {scene && <PinPanel scene={scene} isGm={isGm} />}
      {scene && <LootPanel scene={scene} isGm={isGm} />}
      {scene && <DoorPanel scene={scene} />}
      <Facing>
        <TalkPanel />
      </Facing>
      <Dice3DOverlay />
      <CritFlash />
      <SceneCurtain />
      <MapMenu handlers={MENU_HANDLERS} />
      <div className="map-hint">{hint}</div>
      {!spectator && <MacroBar />}
    </div>
  );
}
