import type { SceneZone } from './zones';
import type { TokenBreak } from './endings';
import type { Refresh } from './rest-kinds';
import type { OwnRule } from './own-rules';
import type { TokenLooks } from './looks';
import type { HealResult } from './heal';
import type { ItemCast } from './item-spells';
import type { CellSpec } from './cells';
import type { Travel } from './travel';
import type { Crawl, CrawlRules } from './crawl';
import type { HandMessage, HandPart } from './hand';
import type { OwnRights, PlayerRights } from './rights';
import type { TableFrame, TableView } from './tableScreen';
import type { Health, NameSlot, TokenKnowledge } from './knowledge';
import type { DamageDefenses } from './damage';
import type { ArmorStats } from './armor';
import type { MagicProps } from './magic';
import type { Door, Wall } from './walls';
import type { Region } from './regions';
import type { Pin } from './pins';
import type { LootPile } from './loot';
import type { SceneProp } from './props';
import type { SceneLight } from './lights';
import type { SceneMood } from './sceneMood';
import type { PartyStash } from './party';
import type { ItemOffer } from './offers';
import type { Shop } from './shops';
import type { PlanStep, Quest } from './sessionPlan';
import type { Boundary, SafetyCard } from './safety';
import type { SheetLogEntry } from './sheetLog';
import type { SheetTemplate } from './sheets';
import type { Session } from './schedule';
import type { SessionPoll } from './sessionPoll';
import type { MacroBar } from './macros';
import type { SceneAudioMap } from './sceneAudio';
import type { PlayingLoop, SoundTile } from './soundboard';
import type { Combat } from './combat';
import type { RollResult } from './dice';
import type { RollTable, TableProposal } from './tables';
import type { Clock } from './clocks';
import type { GameTime } from './gametime';
import type { CalendarData } from './calendar';
import type { TokenBurn } from './torches';
import type { Deck } from './decks';
import type { Encounter } from './encounters';
import type { Prefab } from './prefabs';
import type { JournalEntry } from './journal';
import type { HouseRule } from './houseRules';
import type { LoreEntry } from './lore';
import type { PlayerNote } from './playerNotes';
import type { CompendiumEntry } from './compendium';
import type { AttackResult, AttackRider } from './attack';
import type { OnHitEffect } from './hit-effect';
import type { SaveResult, SpellSave } from './save';
import type { CheckResult } from './check';
import type { MessageReactions } from './reactions';
import type { Lender } from './prep-flags';
import type { LostSpell } from './sd-magic';
import type { DamageType } from './damage';
import type { AttackRange } from './range';
import type { PercentAttack, PercentWeapon } from './percentWeapons';
import type { ActionCost } from './economy';
import type { TokenBuff } from './buffs';
import type { EffectTemplate, TokenEffect } from './effects';
import type { SpellArea } from './areas';
import type { TokenSummon } from './summons';
import type { CharacterForm } from './forms';
import type { ItemSecret } from './sheet-item';
import type { Explored } from './explored';
import type { Below } from './openings';
import type { SceneLevel } from './floors';
import type { Speech } from './speech';
import type { AutoHpMode } from './auto-hp';
import type { Edition } from './edition';

export type Role = 'gm' | 'player';

export interface Adventure {
  id: string;
  name: string;
  activeSceneId: string | null;
  /** Nur für den Spielleiter sichtbar. */
  inviteToken?: string;
  /** Was Spieler dürfen (Zeichnen, Lineal, Ping, Tagebuch, Würfeln). */
  rights: PlayerRights;
  /** Was Spieler über neue Gegner wissen (siehe knowledge.ts); nur SL. */
  foeKnowledge?: TokenKnowledge;
  /** Spiel angehalten: Figuren der Spieler stehen still (siehe `pause.ts`). */
  paused: boolean;
  /** Regelstand für D&D 5e (siehe `edition.ts`). */
  edition: Edition;
  /** Schaden und Heilung von selbst buchen (siehe `auto-hp.ts`). */
  autoHp: AutoHpMode;
}

export interface Player {
  id: string;
  name: string;
  color: string;
  /**
   * Gruppe aufgeteilt: Szene, in die die SL diesen Spieler geschickt hat (null/fehlt = folgt der
   * aktiven Szene). Andere Spieler erfahren davon nichts.
   */
  sceneId?: string | null;
  /** Zuschauer: sieht wie die Gruppe, darf nichts ändern. */
  spectator?: true;
  /** Heute nicht dabei bzw. vertreten (standIn.ts); fehlt = ist da. */
  absence?: string;
  /** Eigene Rechte abweichend von der Gruppe; kennen nur die SL und der Spieler selbst. */
  rights?: OwnRights;
}

export interface FogShape {
  op: 'reveal' | 'hide';
  /** Polygon-Ecken in Kartenpixeln: [x0, y0, x1, y1, …]; beim Pinsel die Strichpunkte. */
  points: number[];
  /** Pinselstrich: Radius in Kartenpixeln (dann ist `points` eine Linie, kein Polygon). */
  brush?: number;
  /** Einzelne Rasterfelder: `points` sind deren Mitten in diesem Raster (siehe cells.ts). */
  cell?: CellSpec;
}

/** Nebel des Krieges: ohne Bereich ist alles verdeckt; spätere Bereiche überdecken frühere. */
export interface Fog {
  enabled: boolean;
  shapes: FogShape[];
}

export interface Scene {
  id: string;
  name: string;
  mapAssetId: string | null;
  mapWidth: number;
  mapHeight: number;
  /** Pixel je Feld, auch krumm (z. B. 69,8). */
  gridSize: number;
  /** Versatz des Rasters in Kartenpixeln (Quadrat: Feldecke, Hex: Feldmitte), siehe grid.ts. */
  gridOffsetX: number;
  gridOffsetY: number;
  gridVisible: boolean;
  /** Quadrat- oder Hex-Raster (Spitze oben). */
  gridType: GridType;
  /** Strecke pro Rasterfeld, z. B. 1,5 (m) oder 5 (ft). */
  gridDistance: number;
  gridUnit: string;
  sort: number;
  /** Ordner in der Szenenliste (fehlt = keiner); Spieler sehen ihn nicht. */
  folder?: string;
  fog: Fog;
  /** Dunkelheit 0 (hell) bis 1 (stockfinster); Lichtquellen der Figuren hellen auf. */
  darkness: number;
  /** Außenszene: Dunkelheit folgt der Spielzeit (siehe daylight.ts). Spieler erfahren es nicht. */
  daylight?: true;
  /** Wetter-Effekt über der Karte (nur Darstellung). */
  weather: Weather;
  /** Schwebende Teilchen über der Karte (Glühwürmchen, Staub, Asche; nur Darstellung). */
  particles: SceneParticles;
  /** Wände: halten das Licht der Figuren auf (siehe walls.ts). */
  walls: Wall[];
  /** Türen in Wänden; geschlossene halten Licht auf. */
  doors: Door[];
  /** Magische Dunkelheit (siehe magicDarkness.ts). */
  darkZones: DarkZone[];
  /** Regionen mit Wirkung (siehe regions.ts); Spieler sehen nur sichtbare und Ton-Zonen. */
  regions: Region[];
  /** Kartennotizen (siehe pins.ts); Spieler sehen nur aufgedeckte. */
  pins: Pin[];
  /** Beute auf der Karte (siehe loot.ts); Spieler sehen nur freigegebene. */
  loot: LootPile[];
  /** Objekte unter den Figuren (siehe props.ts); Spieler sehen nur sichtbare. */
  props: SceneProp[];
  /** Feste Lichtquellen (siehe lights.ts); Spieler sehen nur brennende, deren Schein sie sehen. */
  lights: SceneLight[];
  /** Stockwerk eines Gebäudes (siehe floors.ts); fehlt = eigenständig. Spieler sehen es nicht. */
  level?: SceneLevel;
  /** Ton beim Aktivieren (siehe sceneMood.ts); Spieler sehen ihn nicht. */
  mood: SceneMood;
  /** Bleibende Zauberflächen (siehe areas.ts); Spieler sehen nur offene, ohne Werte. */
  areas?: SpellArea[];
  /** Überlandkarte: Gelände, Tempo, Begegnungen (siehe travel.ts); Spieler sehen es nicht. */
  travel?: Travel;
  /** Erkundungsrunden: Dauer und Begegnungen (siehe crawl.ts); Spieler sehen es nicht. */
  crawl?: CrawlRules;
  /** Szene ohne Karte: Gruppen, in denen die Figuren stehen (siehe zones.ts); fehlt = mit Karte. */
  zones?: SceneZone[];
}

/** Kreis magischer Dunkelheit in Kartenpixeln. */
export interface DarkZone {
  id: string;
  x: number;
  y: number;
  r: number;
  /** 'gm' oder Spieler-ID (Spieler entfernen nur eigene). */
  authorId: string;
  /** Bogen-/Figuren-ID des Wirkers, an dessen Konzentration die Zone hängt; Spieler sehen null. */
  concentration: string | null;
}

/** Haltung einer Figur zur Gruppe: färbt den Ring (Besitzerfarbe geht vor). `none` = eigene Farbe. */
export const STANCES = ['none', 'friend', 'neutral', 'foe'] as const;
export type Stance = (typeof STANCES)[number];

export interface Token {
  id: string;
  sceneId: string;
  name: string;
  assetId: string | null;
  color: string;
  /** Freund/Feind-Ring, für alle sichtbar. */
  stance: Stance;
  x: number;
  y: number;
  /** Größe in Rasterfeldern (1 = ein Feld). */
  size: number;
  /** Höhe über dem Boden in Rasterfeldern (siehe height.ts); fehlt = am Boden. */
  elevation?: number;
  hidden: boolean;
  ownerPlayerId: string | null;
  /** Nur beim Vertreter: Er bekommt sich als Besitzer gemeldet, hier steht der echte (standIn.ts). */
  standInFor?: string;
  /** Lebenspunkte; null = kein Balken. Bei Spielern null, solange nicht freigegeben. */
  hp: number | null;
  hpMax: number | null;
  /** Temporäre Lebenspunkte (fangen Schaden zuerst ab); null/0 = keine. */
  hpTemp: number | null;
  /** Lebenspunkte auch Spielern zeigen. */
  hpVisible: boolean;
  /** Was Spieler über die Figur wissen (siehe knowledge.ts); fehlt = Voreinstellung. Nur SL. */
  knowledge?: TokenKnowledge;
  /** Freigegebener Zustand statt LP-Zahlen (nur Spieleransicht). */
  health?: Health;
  /** Freigegebene Rüstungsklasse (nur Spieleransicht). */
  ac?: number;
  /** Freigegebene Resistenzen, Immunitäten, Verwundbarkeiten (nur Spieleransicht). */
  defenses?: DamageDefenses;
  conditions: Condition[];
  /** Weitere Bilder zum Umschalten (siehe looks.ts); fehlt = keine. Nur SL und Besitzer. */
  looks?: TokenLooks;
  /** Gesperrt: niemand zieht die Figur versehentlich (SL entsperrt). */
  locked: boolean;
  /** Dauerwirkungen von Zaubern (Segnen, Hast …); fehlt = keine. */
  buffs?: TokenBuff[];
  /** Zustände, die Schaden oder Wachrütteln beendet, ohne Eintrag im Kampf; fehlt = keine. */
  breaks?: TokenBreak[];
  /** Eigene Effekte der SL, die mitrechnen; fehlt = keine. */
  effects?: TokenEffect[];
  /** Auren, die mit der Figur wandern (siehe areas.ts); fehlt = keine. */
  areas?: SpellArea[];
  /** Beschworene Figur (Vertrauter, Tiere, Spirituelle Waffe); fehlt = keine. */
  summon?: TokenSummon;
  /** Figur, die diese trägt (Reittier, Boot, Helfer; siehe carry.ts); fehlt = steht selbst. */
  carrier?: string;
  /** Reittier oder Fahrzeug: Spieler dürfen aufsteigen und es dann lenken. */
  rideable?: boolean;
  /**
   * Nur an Spieler, deren Figur darauf sitzt: Bewegungsrate dieses Zugs in Metern samt Zuständen und
   * Zaubern, ohne Spurt und Last (der Bogen des Reittiers bleibt SL-Sache).
   */
  rideSpeed?: number;
  /** Verknüpfter Charakterbogen: Lebenspunkte laufen in beide Richtungen mit. Spieler sehen null. */
  characterId: string | null;
  /** Lichtradius in Rasterfeldern (helles Licht; dämmriges reicht doppelt so weit). 0 = kein Licht. */
  light: number;
  /** Abbrennende Lichtquelle (siehe torches.ts); fehlt = Licht ohne Ablauf. */
  burn?: TokenBurn;
  /** Dunkelsicht in Rasterfeldern: nur der Besitzer sieht so weit ins Dunkel (ohne Lichtschein). 0 = keine. */
  darkvision: number;
  /** Blindsicht in Rasterfeldern: nimmt ohne Augen wahr (Dunkelheit, unsichtbar, blind egal). 0 = keine. */
  blindsight: number;
  /** Erschütterungssinn in Rasterfeldern: spürt Figuren am Boden (nicht fliegende). 0 = keiner. */
  tremorsense: number;
  /** Wahre Sicht in Rasterfeldern: sieht Unsichtbares und in jeder Dunkelheit. 0 = keine. */
  truesight: number;
}

export const CONDITIONS = [
  'poisoned',
  'unconscious',
  'prone',
  'blinded',
  'stunned',
  'restrained',
  'frightened',
  'charmed',
  'invisible',
  'bleeding',
  'concentrating',
  'dead',
  'burning',
  'blessed',
  'paralyzed',
  'grappled',
  'hidden',
  'flying',
  'dying',
  'turned',
] as const;
export type Condition = (typeof CONDITIONS)[number];

export type GridType = 'square' | 'hex';

export const WEATHERS = ['none', 'rain', 'snow', 'mist'] as const;
export type Weather = (typeof WEATHERS)[number];

export const SCENE_PARTICLES = ['none', 'fireflies', 'dust', 'ash'] as const;
export type SceneParticles = (typeof SCENE_PARTICLES)[number];

/** Arten von Zeichnungen; `cone`/`burst` = Flächen-Schablonen für Zauber (Kegel, Explosion). */
export const DRAWING_KINDS = ['free', 'line', 'rect', 'circle', 'text', 'cone', 'burst'] as const;
export type DrawingKind = (typeof DRAWING_KINDS)[number];

/** Zeichnung auf der Karte; `gmOnly` = nur für den Spielleiter sichtbar. */
export interface Drawing {
  id: string;
  sceneId: string;
  /** 'gm' oder Spieler-ID. */
  authorId: string;
  kind: DrawingKind;
  /** Kartenpixel [x0, y0, x1, y1, …]; Linie/Rechteck/Kreis/Schablone: Start + Ende, Text: Ankerpunkt. */
  points: number[];
  color: string;
  width: number;
  text: string;
  gmOnly: boolean;
}

/** Geteiltes Lineal: Start- und Endpunkt in Kartenpixeln. */
export interface RulerLine {
  ax: number;
  ay: number;
  bx: number;
  by: number;
}

export type HandoutVisibility = 'none' | 'all' | 'some';

export interface Handout {
  id: string;
  title: string;
  body: string;
  assetId: string | null;
  visibility: HandoutVisibility;
  /** Nur für den Spielleiter sichtbar (bei Spielern leer). */
  playerIds: string[];
  /** Ordner der SL ('' = keiner; bei Spielern immer leer, der Name könnte etwas verraten). */
  folder: string;
  updatedAt: number;
}

/** Bild auf der Bühne: SL zeigt allen oder ausgewählten Spielern ein Bild/Handout (flüchtig). */
export interface Stage {
  /** Laufende Nummer je Zeigen (Client blendet bei neuer Nummer neu ein). */
  n: number;
  title: string;
  body: string;
  assetId: string | null;
  /** Gezeigte Seite, wenn `assetId` eine PDF ist (Spieler bekommen nur diese als Bild), sonst null. */
  page: number | null;
  /** Gezeigtes Handout (null = Bild aus der Bibliothek). */
  handoutId: string | null;
  /** Empfänger (null = alle). Spieler sehen immer null. */
  playerIds: string[] | null;
}

export interface Note {
  id: string;
  title: string;
  body: string;
  sceneId: string | null;
  /** Ordner ('' = keiner). */
  folder: string;
  updatedAt: number;
}

export interface CustomField {
  label: string;
  value: string;
}

/** Gespeicherter Wurf am Charakter, z. B. „Langschwert“ = d20+5. */
/** Eintrag im Bogen: Gegenstand (Inventar) oder Zauber/Fähigkeit, optional mit Wurf und Ladungen. */
export interface SheetItem {
  kind: 'item' | 'ability';
  name: string;
  /** Anzahl (Gegenstände). */
  qty: number;
  note: string;
  /** Würfelausdruck (z. B. "d8+3"), leer = kein Wurf. */
  roll: string;
  /** Verbleibende / maximale Nutzungen (Zauberplätze, Ladungen); null = unbegrenzt. */
  uses: number | null;
  usesMax: number | null;
  /** Merkmal aus eigenem Material: wann die Nutzungen zurückkommen; fehlt = aus Notiz und Name. */
  refresh?: Refresh;
  /** Merkmal aus eigenem Material mit eigenem Namen: zählt wie dieses des SRD (own-rules.ts). */
  rule?: OwnRule;
  /** Ladungen je Einsatz (Stab des Feuers: Feuerball kostet 3); fehlt = 1. */
  usesCost?: number;
  /** Waffe: Angriffsattribut (`finesse` = besseres von ST/GE); fehlt = keine Waffe. */
  weapon?: WeaponAbility;
  /** Waffe in Call of Cthulhu/Delta Green; fehlt = aus der Kurzinfo gelesen. */
  percent?: PercentWeapon;
  /** Zauber oder magischer Gegenstand mit Rettungswurf; ohne `dc` gilt der SG vom Bogen. */
  save?: SpellSave;
  /** Waffe: Zusatzwirkung bei Treffer (Gift, Lähmung …). */
  onHit?: AttackRider;
  /** Zauber: Grad (0 = Zaubertrick); ab 1 kostet Wirken einen Zauberplatz. */
  level?: number;
  /** Zauber eines Monsters, der nichts kostet („beliebig oft“). */
  atWill?: boolean;
  /** Zauber: Würfel je Grad über dem Zaubergrad bzw. (Zaubertrick) je Stufe 5/11/17, z. B. "1d6". */
  scale?: string;
  /** Zauber: Konzentration (neuer Konzentrationszauber beendet den alten, Schaden verlangt Rettung). */
  concentration?: boolean;
  /** Schadensart des Wurfs (Waffe, Zauber); fehlt = ohne Art. */
  damageType?: DamageType;
  /** Rüstung/Schild (D&D 5e); fehlt = SRD-Name oder keine Rüstung. */
  armor?: ArmorStats;
  /** Angelegt (Rüstung, Schild) – zählt für die Rüstungsklasse. */
  equipped?: boolean;
  /** Magischer Gegenstand (Einstimmung, Boni); fehlt = „+X“ am Waffennamen oder keine Magie. */
  magic?: MagicProps;
  /** Eingestimmt (höchstens drei je Bogen). */
  attuned?: boolean;
  /** Zauber (D&D 5e, vorbereitende Klassen): vorbereitet; fehlt = noch nie vorbereitet. */
  prepared?: boolean;
  /** Immer vorbereitet (Domänen-/Eidzauber); zählt nicht zur Grenze, setzt nur Server/SL. */
  alwaysPrepared?: boolean;
  /** Zauber auf Zeit: Zirkelzauber, Buch der Schatten, Magische Entdeckungen; setzt nur der Server. */
  lent?: { by: Lender; had?: boolean };
  /** Shadowdark: Zauberprobe misslungen, Zauber weg bis zur langen Rast bzw. Buße. */
  lost?: LostSpell;
  /** Schriftrolle zu hohen Grades: Probe gelungen, ein Stück lässt sich wirken (scrolls.ts). */
  read?: boolean;
  /** Unerkannt: Was hier steht, ist der Deckname (unidentified.ts). */
  secret?: ItemSecret;
  /** Zauber im Gegenstand (Stab, Schriftrolle), jeder mit eigenem Knopf (item-spells.ts). */
  spells?: ItemSpell[];
}

/** Zauber, den ein Gegenstand wirkt. */
export interface ItemSpell {
  /** Kompendium-Eintrag (für Text und Übersetzung); fehlt = nur die Werte hier. */
  id?: string;
  name: string;
  /** Kurzinfo des Zaubers (Wirkzeit, Reichweite). */
  note: string;
  /** Grad des Zaubers; 0 = Zaubertrick. */
  level: number;
  /** Ladungen je Einsatz; ohne Ladungen am Gegenstand bedeutungslos. */
  cost: number;
  /** Grad, auf dem der Gegenstand ihn wirkt (Stab der Macht: Feuerball auf 5); fehlt = `level`. */
  at?: number;
  /** Höchster wählbarer Grad, je Grad eine Ladung mehr (Stab der Heilung: Wunden heilen bis 4). */
  upTo?: number;
  /** Fester SG (Schriftrolle, Zauberstab); fehlt = Zauber-SG des Trägers. */
  dc?: number;
  /** Zauberangriff: mit dem Bonus des Trägers oder fest; fehlt = kein Angriffswurf. */
  attack?: 'own' | number;
  roll: string;
  scale?: string;
  save?: Omit<SpellSave, 'dc'>;
  damageType?: DamageType;
  concentration?: boolean;
}

/** Verbrauch eines Wurfs: Eintrag im Bogen des Sprechers, optional Zauberplatz-Grad. */
export interface ItemUse {
  item: string;
  /** Zauber: gewählter Grad bzw. (im Schnellwurf) Mindestgrad. */
  slot?: number;
  /** So oft auf einmal (Schüsse); setzt nur der Server. */
  times?: number;
  /** Zauber aus dem Gegenstand (`SheetItem.spells`): kostet Ladungen statt Zauberplätze. */
  spell?: string;
}

/** Attribut eines Waffenangriffs. */
export type WeaponAbility = 'str' | 'dex' | 'finesse';

export interface QuickRoll {
  label: string;
  expression: string;
  /** Schaden mit Rettungswurf (z. B. Odem eines Drachen). */
  save?: SpellSave;
  /** Angriffswurf: Zusatzwirkung bei Treffer (Rettungswurf, Zustand, Zusatzschaden). */
  onHit?: AttackRider;
  /** Angriffswurf: Folge bei Treffer ohne Rettungswurf (umgestoßen, gepackt, vergiftet). */
  hitEffect?: OnHitEffect;
  /** Aus dem Inventar: was der Wurf verbraucht; `usable` false = nichts mehr übrig. */
  use?: ItemUse;
  usable?: boolean;
  /** Zauber: Würfel je Grad über `use.slot` (höherer Zauberplatz). */
  scale?: string;
  /** Zauber aus einem Gegenstand: bezahlbare Grade statt Zauberplätzen. */
  casts?: ItemCast[];
  /** Heilt: Der Wurf merkt sich seine Ziele (heal.ts). */
  heal?: true;
  /** Heilung wird danach frei verteilt (Massen-Heilung). */
  healPool?: true;
  /** Schlaf nach TP (2014): Der Wurf ist ein Vorrat und braucht Ziele (endings.ts). */
  sleep?: true;
  /** Zauber mit Konzentration. */
  concentration?: boolean;
  /** Schadensart (am Schadenswurf bzw. Zauber). */
  damageType?: DamageType;
  /** Angriffswurf: Nah-/Fernkampf-Reichweite in Metern. */
  range?: AttackRange;
  /** Prozentangriff (Call of Cthulhu, Delta Green): Wert, Nah-/Fernkampf. */
  percent?: PercentAttack;
  /** Angriff in Mörk Borg (mb-attack.ts). */
  mb?: { melee: boolean };
  /** Mörk Borg: Kraft aus einer Schriftrolle (Knopf wie bei `spellDc`). */
  power?: true;
  /** Shadowdark: Der Knopf wirkt den Zauber per Zauberprobe gegen diesen SG. */
  spellDc?: number;
  /** Schriftrolle zu hohen Grades (Gegenstand): Der Knopf würfelt erst die Probe zum Lesen. */
  scroll?: { item: string; spell: string };
  /** Aktionsökonomie im Kampf (D&D 5e): Angriff, Aktion, Bonusaktion, Reaktion. */
  cost?: ActionCost;
}

export interface Character {
  id: string;
  name: string;
  templateId: string;
  values: Record<string, string | number | boolean>;
  custom: CustomField[];
  quickRolls: QuickRoll[];
  items: SheetItem[];
  /** Zustände; laufen mit verknüpften Figuren mit. */
  conditions: Condition[];
  /** null = Nichtspielercharakter, nur für den Spielleiter sichtbar. */
  ownerPlayerId: string | null;
  /** Nur beim Vertreter: Er bekommt sich als Besitzer gemeldet, hier steht der echte (standIn.ts). */
  standInFor?: string;
  /** Begleiter (Tiergefährte): Bogen, an dem er hängt; fehlt = eigenständig. */
  companionOf?: string;
  /** Angenommene Gestalt (Tiergestalt, Verwandlung), siehe forms.ts; fehlt = eigene Gestalt. */
  form?: CharacterForm;
  /** Eigenes Porträt (Bild-ID); fehlt = keins. */
  portrait?: string;
  /** Ordner in der Bogenliste (fehlt = keiner); Spieler sehen ihn nicht. */
  folder?: string;
  /** Platz im Ordner, von Hand sortiert (fehlt = nach Namen); Spieler sehen ihn nicht. */
  sort?: number;
}

/** Eigenes Porträt: Kantenlänge nach dem Umwandeln, Grenzen der hochgeladenen Datei. */
export const PORTRAIT_EDGE = 512;
export const PORTRAIT_MAX_BYTES = 2 * 1024 * 1024;
export const PORTRAIT_MAX_INPUT_EDGE = 4096;

export type AssetKind = 'image' | 'audio' | 'pdf';

export interface Asset {
  id: string;
  kind: AssetKind;
  name: string;
  mime: string;
  width: number | null;
  height: number | null;
  /** Schlagworte der SL. */
  tags: string[];
}

/** Eintrag der Bild-/Ton-Bibliothek: Datei aus einem anderen Abenteuer derselben Spielleitung. */
export interface LibraryAsset extends Asset {
  adventureId: string;
  adventureName: string;
}

/** `event` = übernommenes Tabellenergebnis als Ereigniskarte (ohne Würfel, ohne Werfenden). */
export type MessageKind = 'chat' | 'roll' | 'system' | 'event';

export interface Message {
  id: string;
  kind: MessageKind;
  authorId: string;
  authorName: string;
  /** Charakter, als der gesprochen/gewürfelt wurde. */
  characterName: string | null;
  text: string;
  roll: RollResult | null;
  /** Zielwert eines Prozentwurfs. */
  target: number | null;
  hidden: boolean;
  createdAt: number;
  /** Systemmeldung als Textschlüssel (Client übersetzt); `text` bleibt deutscher Rückfall. */
  i18n?: MessageI18n | null;
  /** Geflüstert an diese Spieler-IDs bzw. `gm`; null = alle. Die Spielleitung sieht alles. */
  whisperTo?: string[] | null;
  /** Aufgeteilte Gruppe: nur diese Spieler-IDs lesen mit (nur SL sieht das Feld); null = alle. */
  audience?: string[] | null;
  /** Bild an einer Ereigniskarte (Zufallstabelle). */
  image?: string | null;
  /** Angriffswurf mit Zielen, Treffern und Schaden. */
  attack?: AttackResult | null;
  /** Zauber mit Rettungswurf: SG, Ziele und ihre Rettungswürfe. */
  save?: SaveResult | null;
  /** Heilender Wurf: Ziele und wer die Punkte schon hat. */
  heal?: HealResult;
  /** Angeforderte Probe: Feld, SG und Würfe der Charaktere. */
  check?: CheckResult | null;
  /** Reaktionszauber: Angebote (Schild, Gegenzauber) und Ergebnis. */
  reactions?: MessageReactions | null;
  /** Bögen, die ihren W20 hier noch mit Inspiration, Glücksmarke oder Bardischer Inspiration ändern können. */
  reroll?: string[];
  /** Angewendeter Schaden bzw. Heilung, zurücknehmbar. */
  hp?: HpLog | null;
  /** In einer Sprache gesprochen (nur Chat). */
  language?: MessageLanguage | null;
  /** Stellen mit Namen, die Spieler beim Entstehen nicht kannten (nur Server und SL). */
  masked?: NameSlot[];
}

export interface MessageLanguage {
  name: string;
  /** Spieler, die sie beim Sprechen konnten (nur Server und SL). */
  readers?: string[];
  /** Der Betrachter versteht sie nicht: `text` ist leer. */
  unknown?: true;
}

/** Schaden (`delta` < 0, nach Abwehr) oder Heilung an einer Figur. */
export interface HpLogTarget {
  tokenId: string;
  name: string;
  delta: number;
  /** Spieler, dem die Figur gehört (nur Server und SL). */
  owner?: string;
  /** TP der Figur sind für alle sichtbar (nur Server und SL). */
  open?: boolean;
  /** Spieler kennen den Namen nicht (nur Server und SL). */
  unknown?: boolean;
}

export interface HpLog {
  targets: HpLogTarget[];
  /** Nachricht (Zauber), aus der die Änderung stammt. */
  source?: string;
  /** Vom Server von selbst gebucht (booking.ts). */
  auto?: true;
  /** Von Hand eingetippt (Figur oder Bogen). */
  typed?: boolean;
  /** Der Betrachter kann den Eintrag noch zurücknehmen. */
  undo?: boolean;
  undone?: boolean;
}

/** Empfänger-ID für die Spielleitung beim Flüstern. */
export const WHISPER_GM = 'gm';
export const WHISPER_MAX_RECIPIENTS = 20;

export interface MessageI18n {
  key: string;
  params: Record<string, string | number>;
}

export type AudioChannelName = 'music' | 'ambience';
export const AUDIO_CHANNELS: readonly AudioChannelName[] = ['music', 'ambience'];

/** Eine Tonspur (Musik oder Ambiente), läuft unabhängig von der anderen. */
export interface AudioChannel {
  assetId: string | null;
  playing: boolean;
  /** Einzeltitel: Titel wiederholen. Playlist: ganze Liste wiederholen. */
  loop: boolean;
  volume: number;
  /** Abspielposition in Sekunden zum Zeitpunkt `anchor`. */
  position: number;
  /** Serverzeit (ms) zu der `position` galt. */
  anchor: number;
  /** Titel der Playlist (leer = Einzeltitel). Spieler sehen nur den aktuellen. */
  playlist: string[];
  /** Position des aktuellen Titels in `playlist`. */
  index: number;
}

export type AudioState = Record<AudioChannelName, AudioChannel>;

/** Zweite Spielleitung oder offene Einladung dazu (nur für den Besitzer des Abenteuers). */
export interface CoGm {
  id: string;
  /** `null` = Einladung noch nicht angenommen. */
  name: string | null;
  /** Ende der offenen Einladung (ms). */
  expiresAt: number | null;
}

/** Anfrage „Zurück an den Tisch“ (nur für den Besitzer des Abenteuers). */
export interface SeatReturn {
  id: string;
  /** Eingegebener Name, ungeprüft. */
  name: string;
  /** Kurze Nummer, die auch beim Anfragenden steht: So lassen sich Anfragen am Tisch abgleichen. */
  code: string;
}

export interface Me {
  role: Role;
  /** Eigene Spieler-ID; bei Zuschauern `GROUP_EYES` (sehen durch alle Spielerfiguren, besitzen nichts). */
  playerId: string | null;
  name: string;
  spectator?: true;
  /** Zweite Spielleitung: ohne Löschen, Export, Einladen und Bibliothek. */
  coGm?: true;
  /** Spieleransicht der SL: ID des Spielers, dessen Sicht gezeigt wird (nur lesen). */
  preview?: string;
}

export interface Snapshot {
  adventure: Adventure;
  me: Me;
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
  /** Eigene Notizen (Spieler: nur ihre; SL: nur geteilte). */
  playerNotes: PlayerNote[];
  /** Personen und Orte. */
  lore: LoreEntry[];
  /** Hausregeln (Spieler: nur die für alle). */
  houseRules: HouseRule[];
  /** Eigene Kompendium-Einträge (Spieler: nur Gegenstände und Zauber). */
  compendium: CompendiumEntry[];
  /** Vorbereitete Begegnungen (nur Spielleitung). */
  encounters: Encounter[];
  /** Bausteine (nur Spielleitung), ohne Inhalt. */
  prefabs: Prefab[];
  messages: Message[];
  audio: AudioState;
  combat: Combat;
  /** Erkundungsrunden (null = keine), je Empfänger gefiltert. */
  crawl: Crawl | null;
  /** Spielzeit (Spieler: null, solange die SL sie nicht einblendet). */
  time: GameTime | null;
  /** Kalender der Spielwelt; Spieler nur mit eingeblendeter Spielzeit und freigegebenen Einträgen. */
  calendar: CalendarData | null;
  /** Gruppenkasse und Gruppeninventar (alle sehen sie). */
  party: PartyStash;
  /** Offene Angebote (nur eigene, als Geber oder Empfänger). */
  offers: ItemOffer[];
  /** Händler (Spieler: nur offene). */
  shops: Shop[];
  /** Aufgaben der Gruppe (Spieler: nur freigegebene). */
  quests: Quest[];
  /** Ablaufplan (nur SL). */
  plan?: PlanStep[];
  /** Vorlagen für eigene Effekte (nur SL). */
  effectTemplates?: EffectTemplate[];
  /** Linien und Schleier (alle sehen dieselbe Liste, ohne Verfasser). */
  boundaries: Boundary[];
  /** Eigene Bogen-Vorlagen: nur der Aufbau, keine Werte (alle sehen sie). */
  sheetTemplates: SheetTemplate[];
  /** Nächste Sitzung samt Zu-/Absagen (null = kein Termin; alle sehen sie). */
  schedule: Session | null;
  /** Laufende Terminabstimmung. */
  sessionPoll: SessionPoll | null;
  online: string[];
  /** Version des Servers: Weicht der offene Tab ab, bietet er das Neuladen an. */
  version?: string;
  serverTime: number;
  /** Erkundeter Nebel der aktiven Szene (nur Spieler, nur eigener). */
  explored?: Explored | null;
  /** Blick durch Öffnungen aufs Stockwerk darunter (nur Spieler; die SL rechnet selbst). */
  below?: Below | null;
  /** Eigene Makroleiste (nur die der empfangenden Person). */
  macros?: MacroBar;
  /** Eigene Spuren der Teilgruppen (nur Spielleitung). */
  sceneAudio?: SceneAudioMap;
  /** Klangbrett (nur Spielleitung). */
  soundboard?: SoundTile[];
  /** Laufende Schleifen, die der Empfänger hört (SL: alle, mit Kachel und Szene). */
  loops?: PlayingLoop[];
}

export interface EntityMap {
  adventure: Adventure;
  player: Player;
  scene: Scene;
  token: Token;
  handout: Handout;
  note: Note;
  character: Character;
  asset: Asset;
  rollTable: RollTable;
  drawing: Drawing;
  clock: Clock;
  deck: Deck;
  journal: JournalEntry;
  playerNote: PlayerNote;
  lore: LoreEntry;
  houseRule: HouseRule;
  compendium: CompendiumEntry;
  encounter: Encounter;
  prefab: Prefab;
}

export type EntityKind = keyof EntityMap;

export type ServerMessage =
  | { type: 'snapshot'; state: Snapshot }
  /** `quiet`: TP-Änderung zurückgenommen, also weder Treffer noch Heilung zeigen. */
  | {
      [K in EntityKind]: { type: 'upsert'; kind: K; item: EntityMap[K]; quiet?: boolean };
    }[EntityKind]
  | { type: 'remove'; kind: EntityKind; id: string }
  | { type: 'message'; item: Message }
  /** Spieler: Ton ihrer Szene. SL: Ton der Gruppe, dazu `scenes` = eigene Spuren der Teilgruppen. */
  | { type: 'audio'; state: AudioState; scenes?: SceneAudioMap; serverTime: number }
  | { type: 'sfx'; id: string; assetId: string; volume: number }
  /** Geräusch abbrechen (null = alle), nur an Empfänger, die es bekommen haben. */
  | { type: 'sfx.stop'; id: string | null }
  /** Laufende Schleifen, die der Empfänger hört (SL: alle, mit Kachel und Szene). */
  | { type: 'loops'; state: PlayingLoop[] }
  | {
      type: 'ping';
      from: string;
      sceneId: string;
      x: number;
      y: number;
      focus: boolean;
      /** Zoomstufe der SL (nur bei focus, sonst null). */
      zoom: number | null;
    }
  | { type: 'ruler'; from: string; sceneId: string; line: RulerLine | null }
  | { type: 'pointer'; from: string; sceneId: string; at: { x: number; y: number } | null }
  | { type: 'combat'; state: Combat }
  | { type: 'crawl'; state: Crawl | null }
  /** Abgeschlossene Bewegung: Figur gleitet die Punkte ab (Start bis Ziel; undo = Rücknahme). */
  | { type: 'tokenPath'; id: string; points: { x: number; y: number }[]; undo: boolean }
  | { type: 'time'; state: GameTime | null }
  | { type: 'calendar'; state: CalendarData | null }
  /** Bühne: gezeigtes Bild (null = geschlossen). */
  | { type: 'stage'; stage: Stage | null }
  /** Sprechblase bzw. Gesprächsbild zur gerade gesendeten Nachricht. */
  | { type: 'speech'; speech: Speech }
  /** Tisch-Bildschirm: SL alles, Zuschauer nur den Ausschnitt ihrer Szene, sonst niemand. */
  | { type: 'tableView'; state: TableView }
  /** Verbundene Tisch-Bildschirme, nur an die SL. */
  | { type: 'tableFrames'; state: TableFrame[] }
  | { type: 'party'; state: PartyStash }
  /** Offene Angebote des Empfängers. */
  | { type: 'offers'; state: ItemOffer[] }
  /** Händler; Spieler bekommen nur offene. */
  | { type: 'shops'; state: Shop[] }
  /** Aufgaben; Spieler bekommen nur freigegebene. */
  | { type: 'quests'; state: Quest[] }
  /** Ablaufplan, nur an die SL. */
  | { type: 'plan'; state: PlanStep[] }
  /** Vorlagen für eigene Effekte, nur an die SL. */
  | { type: 'effectTemplates'; state: EffectTemplate[] }
  | { type: 'boundaries'; state: Boundary[] }
  | { type: 'sheetTemplates'; state: SheetTemplate[] }
  /** Offene X-Karte, nur an die SL (auch in ihrer Spieleransicht). */
  | { type: 'safety.card'; card: SafetyCard | null }
  /** Quittung an den Spieler, der die X-Karte gezeigt hat. */
  | { type: 'safety.sent' }
  /** Anfragen „Zurück an den Tisch“, nur an den Besitzer (auch in seiner Spieleransicht). */
  | { type: 'returns'; state: SeatReturn[] }
  | { type: 'schedule'; state: Session | null }
  | { type: 'schedule.poll'; state: SessionPoll | null }
  /** Eigene Makroleiste, nur an die Person selbst (alle ihre Fenster). */
  | { type: 'macros'; state: MacroBar }
  /** Klangbrett, nur an die Spielleitung. */
  | { type: 'soundboard'; state: SoundTile[] }
  | { type: 'presence'; online: string[] }
  /** Rückgängig-/Wiederholen-Schritte, nur an die Spielleitung. */
  | { type: 'history'; undo: number; redo: number }
  /** Verlauf eines Bogens, nur an den, der danach gefragt hat (Besitzer oder SL). */
  | { type: 'sheetLog'; characterId: string; entries: SheetLogEntry[] }
  /** Erkundeter Nebel des Empfängers auf der aktiven Szene (null = zurückgesetzt). */
  | { type: 'explored'; sceneId: string; explored: Explored | null }
  /** Neuer Blick durch Öffnungen im Boden (null = nichts mehr zu sehen). */
  | { type: 'below'; below: Below | null }
  /** Echte Würfel: Augen zu diesem eigenen Wurf gesucht, nur an den Werfenden (hand.ts). */
  | { type: 'dice.ask'; msg: HandMessage; parts: HandPart[]; name?: string }
  /** Vorschlag aus einer Zufallstabelle, nur an die würfelnde Spielleitung. */
  | ({ type: 'tableResult' } & TableProposal)
  /** Begegnung aus diesem Würfelergebnis steht (nur an die SL, die sie gesetzt hat). */
  | { type: 'encounterPlaced'; resultId: string; sceneId: string }
  | { type: 'error'; message: string; code?: string; params?: Record<string, string | number> };
