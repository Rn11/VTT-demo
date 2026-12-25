import {
  withComputed,
  normalizeAutoHp,
  normalizeEdition,
  type AutoHpMode,
  type Edition,
  EFFECT_TEMPLATES_MAX,
  normalizeEffects,
  type EffectTemplate,
  type TokenEffect,
  ZONE_GRID,
  zoneFog,
  type SceneZone,
} from '@vtt/shared';
import type {
  Adventure,
  Asset,
  AudioState,
  Character,
  CharacterForm,
  Combat,
  Condition,
  TokenBreak,
  TokenBuff,
  TokenSummon,
  CustomField,
  Fog,
  Handout,
  HandoutVisibility,
  Message,
  Note,
  HouseRule,
  LoreEntry,
  LoreRemark,
  PlayerNote,
  Player,
  QuickRoll,
  SheetItem,
  RollResult,
  MessageI18n,
  MessageLanguage,
  AttackResult,
  SaveResult,
  CheckResult,
  HealResult,
  HpLog,
  MessageReactions,
  RollTable,
  Clock,
  Deck,
  Encounter,
  EncounterGroup,
  Prefab,
  JournalEntry,
  Drawing,
  DrawingKind,
  Scene,
  Token,
  Stance,
  SceneParticles,
  Weather,
  Wall,
  Door,
  DarkZone,
  SpellArea,
  Region,
  Pin,
  LootPile,
  SceneProp,
  SceneLight,
  CompendiumEntry,
  CompendiumData,
  GameTime,
  PartyStash,
  ItemOffer,
  Shop,
  PlanStep,
  Quest,
  Session,
  SessionPoll,
  OwnRights,
  PlayerRights,
  TableView,
  SceneAudioMap,
  SoundTile,
} from '@vtt/shared';
import {
  tokenLooksSchema,
  type TokenLooks,
  type Travel,
  fieldNumber,
  compendiumDataSchema,
  isBuildKind,
  EMPTY_COMBAT,
  crawlRulesSchema,
  normalizeCrawl,
  type CrawlRules,
  type CrawlState,
  EMPTY_FOG,
  SCENE_PARTICLES,
  STANCES,
  WEATHERS,
  normalizeGameTime,
  normalizeCalendar,
  type CalendarData,
  tokenBurnSchema,
  type TokenBurn,
  normalizeMood,
  normalizeOffers,
  normalizeShops,
  normalizePlan,
  normalizeQuests,
  normalizeBoundaries,
  normalizeSafetyCard,
  type Boundary,
  type SafetyCard,
  normalizeParty,
  normalizeSession,
  normalizeSessionPoll,
  upcomingSession,
  normalizeOwnRights,
  normalizeRights,
  normalizeTableView,
  normalizeKnowledge,
  isDefaultKnowledge,
  type NameSlot,
  type TokenKnowledge,
  upgradeAudio,
  normalizeSceneAudio,
  normalizeSoundboard,
} from '@vtt/shared';
import type { Db } from './db';

/* Zeilen aus SQLite haben einen null-Prototyp; wir lesen sie über diese Hilfstypen. */
type Row = Record<string, unknown>;

const str = (v: unknown) => String(v);
const strOrNull = (v: unknown) => (v === null || v === undefined ? null : String(v));
const numOrNull = (v: unknown) => (v === null || v === undefined ? null : Number(v));

export function parseJson<T>(v: unknown, fallback: T): T {
  try {
    return typeof v === 'string' ? (JSON.parse(v) as T) : fallback;
  } catch {
    return fallback;
  }
}

export interface AdventureRow {
  id: string;
  gmId: string;
  name: string;
  inviteToken: string;
  activeSceneId: string | null;
  audio: AudioState;
  sceneAudio: SceneAudioMap;
  soundboard: SoundTile[];
  combat: Combat;
  crawl: CrawlState | null;
  time: GameTime;
  calendar: CalendarData;
  party: PartyStash;
  offers: ItemOffer[];
  shops: Shop[];
  plan: PlanStep[];
  effectTemplates: EffectTemplate[];
  quests: Quest[];
  schedule: Session | null;
  sessionPoll: SessionPoll | null;
  rights: PlayerRights;
  foeKnowledge: TokenKnowledge;
  paused: boolean;
  edition: Edition;
  autoHp: AutoHp;
  tableView: TableView;
  boundaries: Boundary[];
  safetyCard: SafetyCard | null;
}

/** Schalter und seit wann er so steht: Ältere Würfe bleiben von Hand (booking.ts). */
export interface AutoHp {
  mode: AutoHpMode;
  since: number;
}

function toAutoHp(raw: unknown): AutoHp {
  const { mode, since } = parseJson<Partial<Record<keyof AutoHp, unknown>>>(raw, {});
  return { mode: normalizeAutoHp(mode), since: Number(since) || 0 };
}

export function toAdventureRow(r: Row): AdventureRow {
  return {
    id: str(r.id),
    gmId: str(r.gm_id),
    name: str(r.name),
    inviteToken: str(r.invite_token),
    activeSceneId: strOrNull(r.active_scene_id),
    audio: upgradeAudio(parseJson<unknown>(r.audio, {})),
    sceneAudio: normalizeSceneAudio(parseJson<unknown>(r.scene_audio, {})),
    soundboard: normalizeSoundboard(parseJson<unknown>(r.soundboard, [])),
    combat: { ...EMPTY_COMBAT, ...parseJson<Partial<Combat>>(r.combat, {}) },
    crawl: normalizeCrawl(parseJson<unknown>(r.crawl, null)),
    time: normalizeGameTime(parseJson<unknown>(r.game_time, {})),
    calendar: normalizeCalendar(parseJson<unknown>(r.calendar, null)),
    party: normalizeParty(parseJson<unknown>(r.party, {})),
    offers: normalizeOffers(parseJson<unknown>(r.item_offers, [])),
    shops: normalizeShops(parseJson<unknown>(r.shops, [])),
    plan: normalizePlan(parseJson<unknown>(r.plan, [])),
    effectTemplates: normalizeEffects(
      parseJson<unknown>(r.effect_templates, []),
      EFFECT_TEMPLATES_MAX,
    ),
    quests: normalizeQuests(parseJson<unknown>(r.quests, [])),
    schedule: upcomingSession(normalizeSession(parseJson<unknown>(r.schedule, null)), Date.now()),
    sessionPoll: normalizeSessionPoll(parseJson<unknown>(r.session_poll, null)),
    rights: normalizeRights(parseJson<unknown>(r.player_rights, {})),
    foeKnowledge: normalizeKnowledge(parseJson<unknown>(r.foe_knowledge, {})),
    paused: Boolean(r.paused),
    edition: normalizeEdition(r.edition),
    autoHp: toAutoHp(r.auto_hp),
    tableView: normalizeTableView(parseJson<unknown>(r.table_view, {})),
    boundaries: normalizeBoundaries(parseJson<unknown>(r.boundaries, [])),
    safetyCard: normalizeSafetyCard(parseJson<unknown>(r.safety_card, null)),
  };
}

export function toAdventure(a: AdventureRow): Adventure {
  return {
    id: a.id,
    name: a.name,
    activeSceneId: a.activeSceneId,
    inviteToken: a.inviteToken,
    rights: a.rights,
    foeKnowledge: a.foeKnowledge,
    paused: a.paused,
    edition: a.edition,
    autoHp: a.autoHp.mode,
  };
}

export const toPlayer = (r: Row): Player => ({
  id: str(r.id),
  name: str(r.name),
  color: str(r.color),
  sceneId: strOrNull(r.scene_id),
  ...(r.spectator ? { spectator: true as const } : {}),
  ...(r.absence ? { absence: str(r.absence) } : {}),
  ...ownRightsField(r.rights),
});

/** Ausnahmen von den Rechten der Gruppe nur mitschicken, wenn vorhanden. */
function ownRightsField(raw: unknown): { rights?: OwnRights } {
  const rights = normalizeOwnRights(parseJson<unknown>(raw, {}));
  return Object.keys(rights).length ? { rights } : {};
}

export const toScene = (r: Row): Scene => ({
  id: str(r.id),
  name: str(r.name),
  mapAssetId: strOrNull(r.map_asset_id),
  mapWidth: Number(r.map_width),
  mapHeight: Number(r.map_height),
  gridSize: Number(r.grid_size),
  gridOffsetX: Number(r.grid_offset_x ?? 0),
  gridOffsetY: Number(r.grid_offset_y ?? 0),
  gridVisible: Boolean(r.grid_visible),
  gridType: str(r.grid_type ?? 'square') === 'hex' ? 'hex' : 'square',
  gridDistance: Number(r.grid_distance ?? 1.5),
  gridUnit: str(r.grid_unit ?? 'm'),
  sort: Number(r.sort),
  ...(r.folder ? { folder: str(r.folder) } : {}),
  fog: parseJson<Fog>(r.fog, EMPTY_FOG),
  darkness: Number(r.darkness ?? 0),
  ...(r.daylight ? { daylight: true as const } : {}),
  weather: (WEATHERS as readonly string[]).includes(str(r.weather ?? 'none'))
    ? (str(r.weather) as Weather)
    : 'none',
  particles: (SCENE_PARTICLES as readonly string[]).includes(str(r.particles ?? 'none'))
    ? (str(r.particles) as SceneParticles)
    : 'none',
  walls: parseJson<Wall[]>(r.walls, []),
  doors: parseJson<Door[]>(r.doors, []),
  darkZones: parseJson<DarkZone[]>(r.dark_zones, []),
  regions: parseJson<Region[]>(r.regions, []),
  // Verknüpftes Handout fehlt bei älteren Pins.
  pins: parseJson<Pin[]>(r.pins, []).map((p) => ({ ...p, handoutId: p.handoutId ?? null })),
  loot: parseJson<LootPile[]>(r.loot, []),
  props: parseJson<SceneProp[]>(r.props, []),
  lights: parseJson<SceneLight[]>(r.lights, []),
  ...(r.building ? { level: { building: str(r.building), floor: Number(r.floor ?? 0) } } : {}),
  mood: normalizeMood(parseJson<unknown>(r.mood, {})),
  ...areasField(r.areas),
  ...travelField(r.travel),
  ...crawlField(r.crawl),
  ...zonesField(r.zones),
});

const toStance = (raw: unknown): Stance => STANCES.find((s) => s === raw) ?? 'none';

export const toToken = (r: Row): Token => ({
  id: str(r.id),
  sceneId: str(r.scene_id),
  name: str(r.name),
  assetId: strOrNull(r.asset_id),
  color: str(r.color),
  stance: toStance(r.stance),
  x: Number(r.x),
  y: Number(r.y),
  size: Number(r.size),
  ...(Number(r.elevation ?? 0) ? { elevation: Number(r.elevation) } : {}),
  hidden: Boolean(r.hidden),
  ownerPlayerId: strOrNull(r.owner_player_id),
  hp: numOrNull(r.hp),
  hpMax: numOrNull(r.hp_max),
  hpTemp: numOrNull(r.hp_temp),
  hpVisible: Boolean(r.hp_visible),
  ...knowledgeField(r.knowledge),
  conditions: parseJson<Condition[]>(r.conditions, []),
  locked: Boolean(r.locked),
  characterId: strOrNull(r.character_id),
  light: Number(r.light ?? 0),
  ...burnField(r.burn),
  darkvision: Number(r.darkvision ?? 0),
  blindsight: Number(r.blindsight ?? 0),
  tremorsense: Number(r.tremorsense ?? 0),
  truesight: Number(r.truesight ?? 0),
  ...buffsField(r.buffs),
  ...breaksField(r.breaks),
  ...effectsField(r.effects),
  ...areasField(r.areas),
  ...summonField(r.summon),
  ...(r.carrier ? { carrier: str(r.carrier) } : {}),
  ...(r.rideable ? { rideable: true } : {}),
  ...looksField(r.looks),
});

/** Abweichendes Wissen der Spieler nur mitschicken, wenn vorhanden. */
function knowledgeField(raw: unknown): { knowledge?: TokenKnowledge } {
  const knowledge = normalizeKnowledge(parseJson<unknown>(raw, {}));
  return isDefaultKnowledge(knowledge) ? {} : { knowledge };
}

/** Weitere Bilder nur mitschicken, wenn vorhanden. */
function looksField(raw: unknown): { looks?: TokenLooks } {
  const looks = tokenLooksSchema.safeParse(parseJson<unknown>(raw, null));
  return looks.success && looks.data.list.length ? { looks: looks.data } : {};
}

/** Reise-Einstellungen der Überlandkarte nur mitschicken, wenn vorhanden. */
function travelField(raw: unknown): { travel?: Travel } {
  const travel = parseJson<Travel | null>(raw, null);
  return travel ? { travel } : {};
}

/** Einstellungen der Erkundungsrunden nur mitschicken, wenn vorhanden. */
function crawlField(raw: unknown): { crawl?: CrawlRules } {
  const crawl = crawlRulesSchema.safeParse(parseJson<unknown>(raw, null));
  return crawl.success ? { crawl: crawl.data } : {};
}

/**
 * Szene ohne Karte: Alles, was eine Karte braucht, gilt als leer, egal was in den Spalten steht.
 * Verborgene Gruppen wirken als Nebel (`zoneFog`), damit jede Sichtprüfung sie kennt.
 */
function zonesField(raw: unknown): Partial<Scene> {
  if (!raw) return {};
  const zones = parseJson<SceneZone[]>(raw, []);
  if (!zones.length) return {};
  return {
    zones,
    ...ZONE_GRID,
    gridOffsetX: 0,
    gridOffsetY: 0,
    gridVisible: false,
    gridType: 'square',
    fog: zoneFog(zones),
    darkness: 0,
    daylight: undefined,
    walls: [],
    doors: [],
    darkZones: [],
    regions: [],
    pins: [],
    loot: [],
    props: [],
    lights: [],
    level: undefined,
    areas: undefined,
    travel: undefined,
  };
}

/** Zauberflächen (Szene) bzw. Auren (Figur) nur mitschicken, wenn vorhanden. */
function areasField(raw: unknown): { areas?: SpellArea[] } {
  const areas = parseJson<SpellArea[]>(raw, []);
  return Array.isArray(areas) && areas.length ? { areas } : {};
}

/** Brennende Lichtquelle nur mitschicken, wenn vorhanden. */
function burnField(raw: unknown): { burn?: TokenBurn } {
  const burn = tokenBurnSchema.safeParse(parseJson<unknown>(raw, null));
  return burn.success ? { burn: burn.data } : {};
}

/** Beschwörung nur mitschicken, wenn vorhanden. */
function summonField(raw: unknown): { summon?: TokenSummon } {
  const summon = parseJson<TokenSummon | null>(raw, null);
  return summon ? { summon } : {};
}

/** Dauerwirkungen nur mitschicken, wenn vorhanden. */
function buffsField(raw: unknown): { buffs?: TokenBuff[] } {
  const buffs = parseJson<TokenBuff[]>(raw, []);
  return Array.isArray(buffs) && buffs.length ? { buffs } : {};
}

/** Zustände, die Schaden oder Wachrütteln beendet, nur mitschicken, wenn vorhanden. */
function breaksField(raw: unknown): { breaks?: TokenBreak[] } {
  const breaks = parseJson<TokenBreak[]>(raw, []);
  return Array.isArray(breaks) && breaks.length ? { breaks } : {};
}

/** Eigene Effekte nur mitschicken, wenn vorhanden. */
function effectsField(raw: unknown): { effects?: TokenEffect[] } {
  const effects = normalizeEffects(parseJson<unknown>(raw, []));
  return effects.length ? { effects } : {};
}

export const toHandout = (r: Row): Handout => ({
  id: str(r.id),
  title: str(r.title),
  body: str(r.body),
  assetId: strOrNull(r.asset_id),
  visibility: str(r.visibility) as HandoutVisibility,
  playerIds: parseJson<string[]>(r.player_ids, []),
  folder: str(r.folder),
  updatedAt: Number(r.updated_at),
});

export const toNote = (r: Row): Note => ({
  id: str(r.id),
  title: str(r.title),
  body: str(r.body),
  sceneId: strOrNull(r.scene_id),
  folder: str(r.folder),
  updatedAt: Number(r.updated_at),
});

export const toCharacter = (r: Row): Character => ({
  id: str(r.id),
  name: str(r.name),
  templateId: str(r.template_id),
  values: withComputed(str(r.template_id), parseJson<Character['values']>(r.data, {})),
  custom: parseJson<CustomField[]>(r.custom, []),
  quickRolls: parseJson<QuickRoll[]>(r.quick_rolls, []),
  items: parseJson<SheetItem[]>(r.items, []),
  conditions: parseJson<Condition[]>(r.conditions, []),
  ownerPlayerId: strOrNull(r.owner_player_id),
  ...(r.companion_of ? { companionOf: str(r.companion_of) } : {}),
  ...(r.portrait ? { portrait: str(r.portrait) } : {}),
  ...(r.folder ? { folder: str(r.folder) } : {}),
  ...(typeof r.sort === 'number' ? { sort: r.sort } : {}),
  ...formField(r.form, str(r.id)),
});

/** Gestalt ohne den gemerkten eigenen Bogen (der bleibt auf dem Server). */
function formField(raw: unknown, sheetId: string): { form?: CharacterForm } {
  const f = parseJson<
    | (Omit<CharacterForm, 'hp' | 'hpMax'> & {
        saved: { values: Record<string, unknown> };
        caster?: string;
      })
    | null
  >(raw, null);
  if (!f) return {};
  const { hp, hpMax } = f.saved.values;
  const ownHp = !Object.hasOwn(f.saved.values, 'hp');
  return {
    form: {
      mode: f.mode,
      entryId: f.entryId,
      name: f.name,
      hp: fieldNumber(hp),
      hpMax: fieldNumber(hpMax),
      ...(ownHp ? { ownHp } : {}),
      ...(f.left === undefined ? {} : { left: f.left }),
      ...(f.caster && f.caster !== sheetId ? { foreign: true } : {}),
    },
  };
}

export const toClock = (r: Row): Clock => ({
  id: str(r.id),
  name: str(r.name),
  segments: Number(r.segments),
  filled: Number(r.filled),
  visible: Boolean(r.visible),
  playersCanEdit: Boolean(r.players_can_edit),
  createdAt: Number(r.created_at),
});

export const toJournal = (r: Row): JournalEntry => ({
  id: str(r.id),
  title: str(r.title),
  body: str(r.body),
  editedBy: str(r.edited_by),
  updatedAt: Number(r.updated_at),
});

export const toLore = (r: Row): LoreEntry => ({
  id: str(r.id),
  kind: r.kind === 'place' ? 'place' : 'person',
  name: str(r.name),
  line: str(r.line),
  assetId: r.asset_id ? str(r.asset_id) : null,
  placeId: r.place_id ? str(r.place_id) : null,
  day: r.day === null ? null : Number(r.day),
  gmText: str(r.gm_text),
  shown: Boolean(r.shown),
  playerIds: parseJson<string[]>(r.player_ids, []),
  folder: str(r.folder),
  remarks: parseJson<LoreRemark[]>(r.remarks, []),
});

export const toHouseRule = (r: Row): HouseRule => ({
  id: str(r.id),
  title: str(r.title),
  body: str(r.body),
  shown: Boolean(r.shown),
});

export const toPlayerNote = (r: Row): PlayerNote => ({
  id: str(r.id),
  playerId: str(r.player_id),
  title: str(r.title),
  body: str(r.body),
  shared: Boolean(r.shared),
  updatedAt: Number(r.updated_at),
});

export const toEncounter = (r: Row): Encounter => ({
  id: str(r.id),
  sceneId: str(r.scene_id),
  name: str(r.name),
  groups: parseJson<EncounterGroup[]>(r.groups, []),
  updatedAt: Number(r.updated_at),
});

/** Baustein für Clients: nur Anzahlen und Umriss, nie der Inhalt. */
export const toPrefab = (r: Row): Prefab => {
  const data = parseJson<Partial<Record<Exclude<keyof Prefab, 'id' | 'name' | 'box'>, unknown[]>>>(
    r.data,
    {},
  );
  const { box } = parseJson<Partial<Pick<Prefab, 'box'>>>(r.data, {});
  return {
    id: str(r.id),
    name: str(r.name),
    tokens: data.tokens?.length ?? 0,
    drawings: data.drawings?.length ?? 0,
    regions: data.regions?.length ?? 0,
    props: data.props?.length ?? 0,
    lights: data.lights?.length ?? 0,
    walls: data.walls?.length ?? 0,
    doors: data.doors?.length ?? 0,
    pins: data.pins?.length ?? 0,
    loot: data.loot?.length ?? 0,
    box: box ?? { x: 0, y: 0, w: 0, h: 0 },
  };
};

/** Stapel für Clients: nur Anzahlen, nie Karten oder Reihenfolge. */
export const toDeck = (r: Row): Deck => ({
  id: str(r.id),
  name: str(r.name),
  size: parseJson<string[]>(r.cards, []).length,
  remaining: parseJson<number[]>(r.pile, []).length,
  visible: Boolean(r.visible),
  playersCanDraw: Boolean(r.players_can_draw),
  createdAt: Number(r.created_at),
});

/** Gespeicherter Stapel mit Karten und verdeckter Reihenfolge (nur Server). */
export interface DeckRow {
  deck: Deck;
  cards: string[];
  /** Kartenindizes, oberste zuletzt. */
  pile: number[];
}

export const toDeckRow = (r: Row): DeckRow => ({
  deck: toDeck(r),
  cards: parseJson<string[]>(r.cards, []),
  pile: parseJson<number[]>(r.pile, []),
});

export const toRollTable = (r: Row): RollTable => {
  const rows = parseJson<string[]>(r.rows, []);
  const images = parseJson<(string | null)[]>(r.images, []);
  const used = parseJson<boolean[]>(r.used, []);
  return {
    id: str(r.id),
    name: str(r.name),
    rows,
    dice: str(r.dice),
    images: rows.map((_, i) => images[i] ?? null),
    once: Number(r.once) === 1,
    used: rows.map((_, i) => used[i] === true),
    updatedAt: Number(r.updated_at),
  };
};

/** Eigener Kompendium-Eintrag; kaputte Daten werden zu einem leeren Gegenstand. */
export const toCompendium = (r: Row): CompendiumEntry => {
  const parsed = compendiumDataSchema.safeParse(parseJson<unknown>(r.data, null));
  const data: CompendiumData = parsed.success
    ? parsed.data
    : {
        kind: 'item',
        name: '?',
        nameEn: '',
        meta: '',
        text: '',
        roll: '',
        level: null,
        uses: null,
        monster: null,
        system: 'dnd5e',
        creature: null,
        assetId: null,
      };
  // Nur Monster tragen Werte (auch bei importierten Daten); ohne Werte bzw. Bau wird es ein Gegenstand.
  const hasCreature = !!data.creature && data.system !== 'dnd5e';
  const { build, ...rest } = data;
  const built = isBuildKind(data.kind) ? build?.type === data.kind : undefined;
  const bare = built === false || (data.kind === 'monster' && !data.monster && !hasCreature);
  const kind = bare ? 'item' : data.kind;
  return {
    ...rest,
    ...(built ? { build } : {}),
    kind,
    monster: kind === 'monster' ? data.monster : null,
    creature: kind === 'monster' && !data.monster ? data.creature : null,
    system: kind === 'monster' && data.monster ? 'dnd5e' : data.system,
    id: str(r.id),
    source: 'custom',
  };
};

export const toDrawing = (r: Row): Drawing => ({
  id: str(r.id),
  sceneId: str(r.scene_id),
  authorId: str(r.author_id),
  kind: str(r.kind) as DrawingKind,
  points: parseJson<number[]>(r.points, []),
  color: str(r.color),
  width: Number(r.width),
  text: str(r.text),
  gmOnly: Boolean(r.gm_only),
});

export interface AssetRow extends Asset {
  adventureId: string;
  file: string;
  thumb: string | null;
}

export const toAssetRow = (r: Row): AssetRow => ({
  id: str(r.id),
  adventureId: str(r.adventure_id),
  kind: str(r.kind) as Asset['kind'],
  name: str(r.name),
  mime: str(r.mime),
  file: str(r.file),
  thumb: strOrNull(r.thumb),
  width: numOrNull(r.width),
  height: numOrNull(r.height),
  tags: parseJson<string[]>(r.tags, []),
});

export const toAsset = (a: AssetRow): Asset => ({
  id: a.id,
  kind: a.kind,
  name: a.name,
  mime: a.mime,
  width: a.width,
  height: a.height,
  tags: a.tags,
});

export const toMessage = (r: Row): Message => ({
  id: str(r.id),
  kind: str(r.kind) as Message['kind'],
  authorId: str(r.author_id),
  authorName: str(r.author_name),
  characterName: strOrNull(r.character_name),
  text: str(r.text),
  roll: parseJson<RollResult | null>(r.roll, null),
  target: numOrNull(r.target),
  hidden: Boolean(r.hidden),
  createdAt: Number(r.created_at),
  i18n: parseJson<MessageI18n | null>(r.i18n, null),
  whisperTo: parseJson<string[] | null>(r.whisper_to, null),
  audience: parseJson<string[] | null>(r.audience, null),
  attack: parseJson<AttackResult | null>(r.attack, null),
  save: parseJson<SaveResult | null>(r.save, null),
  reactions: parseJson<MessageReactions | null>(r.reactions, null),
  ...optionalCheck(r.check_req),
  ...optionalReroll(r.reroll),
  ...optionalHp(r),
  ...optionalHeal(r.heal),
  ...(r.image ? { image: str(r.image) } : {}),
  ...maskedField(r.masked),
  ...optionalLanguage(r.language),
});

/** Stellen, deren Namen Spieler beim Entstehen der Nachricht nicht kannten (knowledge.ts). */
function maskedField(raw: unknown): { masked?: NameSlot[] } {
  const masked = parseJson<NameSlot[]>(raw, []);
  return masked?.length ? { masked } : {};
}

function optionalLanguage(raw: unknown): { language?: MessageLanguage } {
  const language = parseJson<MessageLanguage | null>(raw, null);
  return language ? { language } : {};
}

/** Angeforderte Probe nur an Nachrichten, die eine haben. */
function optionalCheck(raw: unknown): { check?: CheckResult } {
  const check = parseJson<CheckResult | null>(raw, null);
  return check ? { check } : {};
}

/** Bögen, die hier noch neu würfeln können (Einzelheiten bleiben auf dem Server). */
function optionalReroll(raw: unknown): { reroll?: string[] } {
  const sheets = Object.keys(parseJson<Record<string, unknown> | null>(raw, null) ?? {});
  return sheets.length ? { reroll: sheets } : {};
}

function optionalHeal(raw: unknown): { heal?: HealResult } {
  const heal = parseJson<HealResult | null>(raw, null);
  return heal ? { heal } : {};
}

/** TP-Änderung; `undo` nur, solange der Server sie zurücknehmen kann. */
function optionalHp(r: Row): { hp?: HpLog } {
  const hp = parseJson<HpLog | null>(r.hp, null);
  return hp ? { hp: { ...hp, ...(r.hp_undo ? { undo: true } : {}) } } : {};
}

/** Kompletter Rohzustand eines Abenteuers (ungefiltert). */
export interface AdventureData {
  adventure: AdventureRow;
  players: Player[];
  scenes: Scene[];
  tokens: Token[];
  handouts: Handout[];
  notes: Note[];
  characters: Character[];
  assets: Asset[];
  rollTables: RollTable[];
  drawings: Drawing[];
  clocks: Clock[];
  decks: Deck[];
  journal: JournalEntry[];
  /** Private Texte der Spieler: nur über `visibleEntity` weitergeben, nie exportieren. */
  playerNotes: PlayerNote[];
  lore: LoreEntry[];
  houseRules: HouseRule[];
  compendium: CompendiumEntry[];
  encounters: Encounter[];
  prefabs: Prefab[];
  messages: Message[];
}

export const MESSAGE_HISTORY = 200;

export function getAdventure(db: Db, id: string): AdventureRow | null {
  const r = db.prepare('SELECT * FROM adventures WHERE id = ?').get(id) as Row | undefined;
  return r ? toAdventureRow(r) : null;
}

/** Regelstand des Abenteuers (D&D 5e) für Rechenwege, die nur `db` und `advId` kennen. */
export function editionOf({ db, advId }: { db: Db; advId: string }): Edition {
  const r = db.prepare('SELECT edition FROM adventures WHERE id = ?').get(advId) as Row | undefined;
  return normalizeEdition(r?.edition);
}

/** Kennung des laufenden Zugs, frisch gelesen; ohne Kampf null. */
export function turnIdOf({ db, advId }: { db: Db; advId: string }): string | null {
  const r = db.prepare('SELECT combat FROM adventures WHERE id = ?').get(advId) as Row | undefined;
  const combat = parseJson<Partial<Combat>>(r?.combat, {});
  return (combat.active && combat.turnId) || null;
}

export function loadAdventureData(db: Db, id: string): AdventureData | null {
  const adventure = getAdventure(db, id);
  if (!adventure) return null;
  const all = (sql: string) => db.prepare(sql).all(id) as Row[];
  return {
    adventure,
    players: all('SELECT * FROM players WHERE adventure_id = ? ORDER BY created_at').map(toPlayer),
    scenes: all('SELECT * FROM scenes WHERE adventure_id = ? ORDER BY sort, rowid').map(toScene),
    tokens: all('SELECT * FROM tokens WHERE adventure_id = ? ORDER BY rowid').map(toToken),
    handouts: all('SELECT * FROM handouts WHERE adventure_id = ? ORDER BY updated_at DESC').map(
      toHandout,
    ),
    notes: all('SELECT * FROM notes WHERE adventure_id = ? ORDER BY updated_at DESC').map(toNote),
    characters: all('SELECT * FROM characters WHERE adventure_id = ? ORDER BY rowid').map(
      toCharacter,
    ),
    assets: all('SELECT * FROM assets WHERE adventure_id = ? ORDER BY created_at')
      .map(toAssetRow)
      .map(toAsset),
    rollTables: all('SELECT * FROM roll_tables WHERE adventure_id = ? ORDER BY name').map(
      toRollTable,
    ),
    drawings: all('SELECT * FROM drawings WHERE adventure_id = ? ORDER BY rowid').map(toDrawing),
    clocks: all('SELECT * FROM clocks WHERE adventure_id = ? ORDER BY created_at, rowid').map(
      toClock,
    ),
    decks: all('SELECT * FROM decks WHERE adventure_id = ? ORDER BY created_at, rowid').map(toDeck),
    journal: all('SELECT * FROM journal WHERE adventure_id = ? ORDER BY updated_at DESC').map(
      toJournal,
    ),
    playerNotes: all(
      'SELECT * FROM player_notes WHERE adventure_id = ? ORDER BY updated_at DESC',
    ).map(toPlayerNote),
    lore: all('SELECT * FROM lore WHERE adventure_id = ? ORDER BY rowid').map(toLore),
    houseRules: all('SELECT * FROM house_rules WHERE adventure_id = ? ORDER BY rowid').map(
      toHouseRule,
    ),
    compendium: all('SELECT * FROM compendium WHERE adventure_id = ? ORDER BY rowid').map(
      toCompendium,
    ),
    encounters: all('SELECT * FROM encounters WHERE adventure_id = ? ORDER BY rowid').map(
      toEncounter,
    ),
    prefabs: all('SELECT * FROM prefabs WHERE adventure_id = ? ORDER BY rowid').map(toPrefab),
    messages: (
      db
        .prepare(
          'SELECT * FROM messages WHERE adventure_id = ? ORDER BY created_at DESC, rowid DESC LIMIT ?',
        )
        .all(id, MESSAGE_HISTORY) as Row[]
    )
      .map(toMessage)
      .reverse(),
  };
}

export function getOne<T>(
  db: Db,
  table: string,
  map: (r: Row) => T,
  id: string,
  adventureId: string,
): T | null {
  const r = db
    .prepare(`SELECT * FROM ${table} WHERE id = ? AND adventure_id = ?`)
    .get(id, adventureId) as Row | undefined;
  return r ? map(r) : null;
}

export function allScenes(db: Db, adventureId: string): Scene[] {
  return (
    db
      .prepare('SELECT * FROM scenes WHERE adventure_id = ? ORDER BY sort, rowid')
      .all(adventureId) as Row[]
  ).map(toScene);
}

export function getAssetRow(db: Db, id: string): AssetRow | null {
  const r = db.prepare('SELECT * FROM assets WHERE id = ?').get(id) as Row | undefined;
  return r ? toAssetRow(r) : null;
}

/** Längster erlaubter Spielername (wie im Beitritts-Schema). */
const MAX_PLAYER_NAME = 40;

/**
 * Macht einen Spielernamen im Abenteuer eindeutig („Alex“ → „Alex 2“), damit SL und Mitspieler
 * Flüster-Empfänger, Besitzer und Teilnehmer auseinanderhalten können. Groß-/Kleinschreibung zählt nicht.
 */
export function uniquePlayerName(
  db: Db,
  adventureId: string,
  name: string,
  exceptPlayerId: string | null = null,
): string {
  const rows = db
    .prepare('SELECT name FROM players WHERE adventure_id = ? AND id IS NOT ?')
    .all(adventureId, exceptPlayerId) as Row[];
  const taken = new Set(rows.map((r) => str(r.name).toLowerCase()));
  if (!taken.has(name.toLowerCase())) return name;
  for (let n = 2; ; n++) {
    const suffix = ` ${n}`;
    const candidate = name.slice(0, MAX_PLAYER_NAME - suffix.length).trimEnd() + suffix;
    if (!taken.has(candidate.toLowerCase())) return candidate;
  }
}
