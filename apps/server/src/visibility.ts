import {
  DEFAULT_EDITION,
  type Edition,
  boostedSpeed,
  publicEffects,
  type AttackAdvantage,
} from '@vtt/shared';
import type {
  PlayingLoop,
  Character,
  HealResult,
  HealTarget,
  HpLog,
  CheckResult,
  CheckTarget,
  Adventure,
  Combat,
  Combatant,
  EntityKind,
  EntityMap,
  Fog,
  Handout,
  Me,
  Message,
  PartyStash,
  Player,
  Scene,
  Snapshot,
  Token,
  AttackDuel,
  MbAttack,
  AttackResult,
} from '@vtt/shared';
import {
  EMPTY_FOG,
  playerZones,
  ownerLooks,
  isSkillLineKey,
  EMPTY_MOOD,
  GROUP_EYES,
  seesThrough,
  playerAudio,
  gameTimeForPlayer,
  calendarForPlayer,
  clearReady,
  combineAdvantage,
  fixedCircle,
  circleRevealed,
  publicAreas,
  publicDarkZone,
  playerRegions,
  playerLoot,
  offersFor,
  playerShops,
  publicGoods,
  publicItem,
  playerQuests,
  type ItemOffer,
  liveProps,
  playerProps,
  playerLights,
  playerPins,
  playerDoors,
  playerWalls,
  stripMonsterState,
  nameUnknown,
  crawlCurrent,
  pruneCrawl,
  type Crawl,
  type CrawlState,
  LORE_GM_AUTHOR,
  type HouseRule,
  type LoreEntry,
  type RollResult,
  type PlayerNote,
  UNKNOWN_NAME,
  templatesOf,
  armorSpeedPenalty,
  ridersOf,
  speedFromValues,
  turnSpeed,
  APP_VERSION,
} from '@vtt/shared';
import { hideUnknown, knownToken } from './knowledge';
import type { AdventureData } from './repo';
import type { Db } from './db';
import { toAdventure, toToken } from './repo';
import { calendarRefs, questRefs, NO_REFS, refFilter, refNames, type RefFilter } from './refs';
import { playerSight, tokenUnderFogVisible, type PlayerSight } from './sight';
import { actingEyes, asOwn, owns } from './standIn';

/**
 * Figuren der SL: besondere Sinne bleiben ihr Wissen. Die der Spielerfiguren kennen alle am Tisch
 * (ihre Bögen auch): Wer mit den Augen der Gruppe sieht, braucht sie für sein Dunkelbild.
 */
const NO_SENSES = { darkvision: 0, blindsight: 0, tremorsense: 0, truesight: 0 } as const;

/**
 * Wer schaut zu? Der Spielleiter sieht alles, Spieler nur das Freigegebene.
 * Alles, was hier `null` liefert, verlässt den Server nicht in Richtung dieses Betrachters.
 */
export type Viewer =
  | {
      role: 'gm';
      gmId: string;
      name: string;
      /** Zweite Spielleitung (coGm.ts): sieht und darf alles am Tisch, lädt aber niemanden ein. */
      coGmId?: string;
    }
  | {
      role: 'player';
      playerId: string;
      name: string;
      /** Zuschauer: sieht durch alle Spielerfiguren, darf nichts ändern. */
      spectator?: boolean;
      /** Vertretung: für diese Spieler spielt er mit (standIn.ts); Rechte nur über `owns` prüfen. */
      standsFor?: readonly string[];
      /** Spielleitung schaut durch die Augen dieses Spielers: gleicher Filter, nur lesen. */
      preview?: boolean;
      /** Spieleransicht einer zweiten Spielleitung: endet mit deren Zugang. */
      coGmId?: string;
    };

type PlayerViewer = Extract<Viewer, { role: 'player' }>;

/** Wessen Figuren entscheiden, was dieser Betrachter sieht (Zuschauer: alle Spielerfiguren). */
export const eyesOf = (v: PlayerViewer): string => (v.spectator ? GROUP_EYES : actingEyes(v));

const defaultEdition = () => DEFAULT_EDITION;

export interface VisibilityContext {
  /** Regelstand des Abenteuers: bestimmt angezeigte Höchst-TP und Bewegung. */
  edition: () => Edition;
  /** Szene, die dieser Spieler gerade sieht (aktive Szene oder eigene bei aufgeteilter Gruppe). */
  sceneOf: (playerId: string) => string | null;
  /** Nebel dieser Szene (null = keine Szene). */
  fogOf: (playerId: string) => Fog | null;
  /**
   * Sicht eines Spielers auf seiner Szene (Dunkelheit, Wände); null = nur Nebel prüfen.
   * Pflichtfeld, damit kein Aufrufer die Dunkelheit versehentlich übergeht.
   * `eyes`: wessen Figuren zählen (`eyesOf`; ohne Angabe die eigenen).
   */
  sight: (playerId: string, eyes?: string) => PlayerSight | null;
  /** Figur auf der Szene dieses Spielers (wer trägt wen); null = nicht dort. */
  token: (playerId: string, id: string) => Token | null;
  /** Wer auf der Szene dieses Spielers auf der Figur sitzt, auch mittelbar. */
  riders: (playerId: string, t: Token) => Token[];
  /** Handout zur Prüfung verknüpfter Kartennotizen (null = unbekannt, Verknüpfung entfällt). */
  handout: (id: string) => Handout | null;
  /** Bogen einer Figur für freigegebene RK und Abwehr (null = nichts verraten). */
  sheet: (id: string) => Character | null;
  /** Texte der SL ohne Verweise auf Verborgenes. */
  refs: RefFilter;
  /** Was Einträge unter „Personen und Orte“ über sich hinaus nennen dürfen. */
  lore: LoreLinks;
}

interface LoreLinks {
  /** Kennt dieser Spieler den Ort? */
  placeShown: (viewer: PlayerViewer, id: string) => boolean;
  /** Sehen Spieler die Spielzeit? */
  daysShown: () => boolean;
}

type LoadHandout = VisibilityContext['handout'];
type LoadSheet = VisibilityContext['sheet'];

/** Ohne Lader gilt jedes Handout als unbekannt: im Zweifel nichts verraten. */
const NO_HANDOUTS: LoadHandout = () => null;
const NO_SHEETS: LoadSheet = () => null;
const NO_LORE_LINKS: LoreLinks = { placeShown: () => false, daysShown: () => false };

/**
 * Sichtbarkeit für eine Szene samt Dunkelheit (alle Spieler auf dieser Szene). Figuren werden
 * erst bei Bedarf geladen, die Sicht je Spieler einmal berechnet (Kontext lebt nur für eine
 * Verteilung).
 */
export function visibilityContext(
  activeSceneId: string | null,
  scene: Scene | null,
  loadTokens: () => readonly Token[],
  handout: LoadHandout = NO_HANDOUTS,
  sheet: LoadSheet = NO_SHEETS,
  refs: RefFilter = NO_REFS,
): VisibilityContext {
  const sights = new Map<string, PlayerSight>();
  let tokens: readonly Token[] | null = null;
  return {
    sceneOf: () => activeSceneId,
    fogOf: () => scene?.fog ?? null,
    handout,
    sheet,
    refs,
    lore: NO_LORE_LINKS,
    edition: defaultEdition,
    token: (_playerId, id) => (tokens ??= loadTokens()).find((t) => t.id === id) ?? null,
    riders: (_playerId, t) => ridersOf((tokens ??= loadTokens()), t),
    sight: (playerId, eyes = playerId) => {
      if (!scene) return null;
      let s = sights.get(eyes);
      if (!s) {
        tokens ??= loadTokens();
        s = playerSight(scene, tokens, eyes);
        sights.set(eyes, s);
      }
      return s;
    },
  };
}

/**
 * Aufgeteilte Gruppe: jeder Spieler sieht seine eigene Szene. Szenen und Figuren werden je Szene
 * einmal geladen.
 */
export function splitVisibilityContext(
  sceneOf: (playerId: string) => string | null,
  loadScene: (sceneId: string) => Scene | null,
  loadTokens: (scene: Scene) => readonly Token[],
  handout: LoadHandout = NO_HANDOUTS,
  sheet: LoadSheet = NO_SHEETS,
  refs: RefFilter = NO_REFS,
  edition: () => Edition = defaultEdition,
  lore: LoreLinks = NO_LORE_LINKS,
): VisibilityContext {
  const perScene = new Map<string | null, VisibilityContext>();
  const forPlayer = (playerId: string): VisibilityContext => {
    const id = sceneOf(playerId);
    let ctx = perScene.get(id);
    if (!ctx) {
      const scene = id ? loadScene(id) : null;
      ctx = visibilityContext(id, scene, () => (scene ? loadTokens(scene) : []));
      perScene.set(id, ctx);
    }
    return ctx;
  };
  return {
    sceneOf,
    handout,
    sheet,
    refs,
    lore,
    edition,
    fogOf: (playerId) => forPlayer(playerId).fogOf(playerId),
    token: (playerId, id) => forPlayer(playerId).token(playerId, id),
    riders: (playerId, t) => forPlayer(playerId).riders(playerId, t),
    sight: (playerId, eyes) => forPlayer(playerId).sight(playerId, eyes),
  };
}

/** Szene eines Spielers: eigene (Gruppe aufgeteilt) oder die aktive. */
export function playerSceneOf(
  players: readonly Pick<Player, 'id' | 'sceneId'>[],
  activeSceneId: string | null,
): (playerId: string) => string | null {
  const own = new Map(players.map((p) => [p.id, p.sceneId ?? null]));
  return (playerId) => own.get(playerId) ?? activeSceneId;
}

/** Figuren einer Szene (leer ohne Szene). */
export function sceneTokens(db: Db, adventureId: string, scene: Scene | null): Token[] {
  if (!scene) return [];
  return (
    db
      .prepare('SELECT * FROM tokens WHERE scene_id = ? AND adventure_id = ?')
      .all(scene.id, adventureId) as Record<string, unknown>[]
  ).map(toToken);
}

/** Ist das Handout für diesen Betrachter freigegeben? */
export const seesHandout = (
  viewer: Viewer,
  h: Pick<Handout, 'visibility' | 'playerIds'>,
): boolean =>
  viewer.role === 'gm' ||
  h.visibility === 'all' ||
  (h.visibility === 'some' && h.playerIds.includes(viewer.playerId));

/** Kennt dieser Betrachter den Eintrag unter „Personen und Orte“? */
export const seesLore = (viewer: Viewer, e: Pick<LoreEntry, 'shown' | 'playerIds'>): boolean =>
  viewer.role === 'gm' || e.shown || e.playerIds.includes(viewer.playerId);

/** Sieht dieser Spieler die Figur (Nebel, Dunkelheit, verborgen)? Eigene bleiben sichtbar. */
function seesToken(viewer: PlayerViewer, t: Token, ctx: VisibilityContext): boolean {
  const sight = ctx.sight(viewer.playerId, eyesOf(viewer));
  const eyes = sight?.eyes ?? eyesOf(viewer);
  const sceneId = ctx.sceneOf(viewer.playerId);
  if (!tokenUnderFogVisible(t, eyes, sceneId, ctx.fogOf(viewer.playerId))) return false;
  if (seesThrough(t.ownerPlayerId, eyes)) return true;
  return sight?.seesToken(t) !== false;
}

/** Ungesehene Träger verraten sich nicht über den, den sie tragen. */
function publicCarrier(viewer: PlayerViewer, t: Token, ctx: VisibilityContext): Token {
  if (!t.carrier) return t;
  const carrier = ctx.token(viewer.playerId, t.carrier);
  if (carrier && seesToken(viewer, carrier, ctx)) return t;
  const { carrier: _hidden, ...rest } = t;
  return rest;
}

/** Bewegungsrate eines Reittiers nur für den, dessen Figur darauf sitzt. */
function rideSpeed(
  viewer: PlayerViewer,
  t: Token,
  ctx: VisibilityContext,
): Pick<Token, 'rideSpeed'> {
  if (!t.characterId) return {};
  const mine = (r: Token) => owns(viewer, r.ownerPlayerId) && !r.hidden;
  if (!ctx.riders(viewer.playerId, t).some(mine)) return {};
  const sheet = ctx.sheet(t.characterId);
  const base = speedFromValues(
    ctx.edition(),
    sheet?.values,
    t.conditions,
    armorSpeedPenalty(sheet),
  );
  if (base === null) return {};
  return {
    rideSpeed: turnSpeed(
      ctx.edition(),
      boostedSpeed(base, { ...t, effects: t.effects?.filter((e) => !e.hidden) ?? [] }),
      t.conditions,
      false,
    ),
  };
}

/** Verdeckte Effekte als Grund für Vorteil oder Nachteil bleiben SL-Wissen. */
function withoutSecret(adv: AttackAdvantage | undefined): AttackAdvantage | undefined {
  if (!adv) return undefined;
  const sources = adv.sources.filter((x) => 'side' in x || !x.secret);
  return sources.length ? { ...adv, sources } : undefined;
}

/** Eigene Notiz: der Verfasser selbst, geteilt auch die Spielleitung. */
const seesPlayerNote = (viewer: Viewer, n: PlayerNote): boolean =>
  viewer.role === 'gm' ? n.shared : n.playerId === viewer.playerId && !viewer.preview;

/** Hausregel für alle, Verweise nach Sicht; die vom SL-Schirm fehlen ganz. */
const publicHouseRule = (
  viewer: PlayerViewer,
  r: HouseRule,
  ctx: VisibilityContext,
): HouseRule | null => (r.shown ? { ...r, body: ctx.refs(viewer, r.body) } : null);

/**
 * Aufgedeckter Eintrag ohne den Teil der SL (`shown: false` = nicht allen bekannt; wem noch, bleibt
 * offen). Ort und Tag nur, soweit Spieler sie kennen dürfen.
 * Anmerkungen der Spieler bleiben wörtlich (alle lesen, was getippt wurde), die der SL gefiltert.
 */
function publicLore(viewer: PlayerViewer, e: LoreEntry, ctx: VisibilityContext): LoreEntry | null {
  if (!seesLore(viewer, e)) return null;
  return {
    ...e,
    playerIds: [],
    folder: '',
    line: ctx.refs(viewer, e.line),
    placeId: e.placeId && ctx.lore.placeShown(viewer, e.placeId) ? e.placeId : null,
    day: ctx.lore.daysShown() ? e.day : null,
    gmText: '',
    remarks: e.remarks.map((r) =>
      r.authorId === LORE_GM_AUTHOR ? { ...r, text: ctx.refs(viewer, r.text) } : r,
    ),
  };
}

export function visibleEntity<K extends EntityKind>(
  viewer: Viewer,
  kind: K,
  item: EntityMap[K],
  ctx: VisibilityContext,
): EntityMap[K] | null {
  // Private Notizen: Auch die SL (samt Spieleransicht) und Vertreter bekommen nichts davon mit.
  if (kind === 'playerNote') return seesPlayerNote(viewer, item as PlayerNote) ? item : null;
  if (viewer.role === 'gm') {
    if (!viewer.coGmId || kind !== 'adventure') return item;
    const { inviteToken: _owner, ...rest } = item as Adventure;
    return rest as EntityMap[K];
  }
  switch (kind) {
    case 'adventure': {
      // Aktive Szene je Spieler: bei aufgeteilter Gruppe die eigene.
      const { inviteToken: _hidden, foeKnowledge: _foes, ...rest } = item as Adventure;
      return { ...rest, activeSceneId: ctx.sceneOf(viewer.playerId) } as EntityMap[K];
    }
    case 'player': {
      // Wohin die SL andere Spieler geschickt hat und was sie ihnen sperrt, bleibt ihr Wissen.
      const p = item as Player;
      if (p.id === viewer.playerId) return item;
      const { sceneId: _elsewhere, rights: _exceptions, ...rest } = p;
      return rest as EntityMap[K];
    }
    case 'scene': {
      // Dass es weitere Stockwerke gibt (Keller!), bleibt SL-Wissen.
      // Ebenso, ob das Licht der (womöglich verdeckten) Spielzeit folgt.
      // Gelände, Reisetempo und Begegnungstabellen der Überlandkarte ebenso.
      // Dauer und Begegnungen der Erkundungsrunden ebenso.
      // Der Ordner ebenso (Name kann die Handlung verraten).
      const {
        level: _level,
        daylight: _daylight,
        folder: _folder,
        travel: _travel,
        crawl: _crawl,
        ...sc
      } = item as EntityMap['scene'];
      if (sc.id !== ctx.sceneOf(viewer.playerId)) return null;
      // Ohne Karte: Verborgene Gruppen fehlen, auch der Nebel, der sie bei der Sichtprüfung vertritt.
      if (sc.zones)
        return {
          ...sc,
          mood: EMPTY_MOOD,
          fog: EMPTY_FOG,
          zones: playerZones(sc.zones),
        } as EntityMap[K];
      // Wände/Türen verraten den Grundriss: nur, was der Spieler sieht oder ertastet.
      // Magische Dunkelheit sieht jeder; an wessen Konzentration sie hängt, nur die SL.
      const darkZones = (sc.darkZones ?? []).map(publicDarkZone);
      // Regionen: verborgene (Fallen) und Fallenwerte/Teleportziele bleiben SL-Wissen.
      const regions = playerRegions(sc.regions ?? []);
      // Kartennotizen: verborgene bleiben SL-Notizen, verdeckte Handouts dahinter ebenso.
      const pins = playerPins(sc.pins ?? [], (id) => {
        const h = ctx.handout(id);
        return h !== null && seesHandout(viewer, h);
      }).map((p) => ({ ...p, text: ctx.refs(viewer, p.text) }));
      // Beute: verborgene fehlt, verschlossene kommt ohne Inhalt.
      const loot = playerLoot(sc.loot ?? []);
      // Szenen-Stimmung: kommende Titel bleiben SL-Wissen (wie Playlists).
      const mood = EMPTY_MOOD;
      // Zauberflächen: verdeckte, fremde im Nebel und Wirkungswerte bleiben SL-Wissen.
      const fog = ctx.fogOf(viewer.playerId);
      const areas = publicAreas(sc.areas)
        .filter(
          (a) =>
            (a.authorId !== 'gm' && seesThrough(a.authorId, eyesOf(viewer))) ||
            !fog ||
            circleRevealed(fog, fixedCircle(a, sc), sc.gridSize),
        )
        .map((a) => (owns(viewer, a.authorId) ? { ...a, authorId: viewer.playerId } : a));
      // Geheimtüren kommen als Wand an, Schlösser gar nicht.
      const walls = playerWalls(sc.walls, sc.doors);
      const doors = playerDoors(sc.doors);
      const sight = ctx.sight(viewer.playerId, eyesOf(viewer));
      // Objekte: verborgene fehlen, ebenso solche ganz im Nebel oder im Dunkeln.
      const props = playerProps(
        liveProps(item as EntityMap['scene'], sc.props ?? []),
        sight?.seesProp,
      );
      // Ohne Sicht (vorbereitete Szene) gibt es keine Lichter.
      const lights = sight ? playerLights(sc.lights ?? [], sight.seesLight) : [];
      if (!sight)
        return {
          ...sc,
          darkZones,
          regions,
          pins,
          loot,
          props,
          lights,
          areas,
          mood,
          walls,
          doors,
        } as EntityMap[K];
      return {
        ...sc,
        darkZones,
        regions,
        pins,
        loot,
        props,
        lights,
        mood,
        areas,
        walls: sight.walls(walls),
        doors: sight.doors(doors),
      } as EntityMap[K];
    }
    case 'token': {
      const t = item as EntityMap['token'];
      // Eigene Figuren bleiben sichtbar, fremde nur außerhalb des Nebels und nicht im Dunkeln.
      if (!seesToken(viewer, t, ctx)) return null;
      const own = seesThrough(t.ownerPlayerId, eyesOf(viewer));
      // Lebenspunkte nur für eigene oder freigegebene Figuren.
      // Bogen-Verknüpfung nur zum eigenen Bogen (sonst NSC-IDs), fremde Sinne nie (Monsterwerte).
      const sheetId =
        own &&
        !viewer.spectator &&
        t.characterId &&
        owns(viewer, ctx.sheet(t.characterId)?.ownerPlayerId)
          ? t.characterId
          : null;
      const shown = {
        ...publicCarrier(
          viewer,
          shownEffects(publicBreaks(publicBurn(publicAuras(publicSummon(publicBuffs(t)))))),
          ctx,
        ),
        characterId: sheetId,
        ...rideSpeed(viewer, t, ctx),
        ...looksFor(viewer, t),
        ...(t.ownerPlayerId ? {} : NO_SENSES),
      };
      const open =
        (own && !viewer.spectator) || t.hpVisible
          ? shown
          : { ...shown, hp: null, hpMax: null, hpTemp: null };
      // Name, Bild, Zustand, RK und Abwehr von Gegnern nur, soweit freigegeben.
      return asOwn(viewer, knownToken(t, open, ctx.sheet)) as EntityMap[K];
    }
    case 'handout': {
      const h = item as EntityMap['handout'];
      return seesHandout(viewer, h)
        ? ({
            ...h,
            body: ctx.refs(viewer, h.body),
            playerIds: [],
            folder: '',
          } as unknown as EntityMap[K])
        : null;
    }
    case 'note':
      return null;
    case 'character': {
      const { folder: _folder, sort: _sort, ...sheet } = item as EntityMap['character'];
      return sheet.ownerPlayerId
        ? (asOwn(viewer, { ...sheet, items: sheet.items.map(publicItem) }) as EntityMap[K])
        : null;
    }
    case 'asset':
      return null;
    case 'rollTable':
      return null;
    case 'clock':
      return (item as EntityMap['clock']).visible ? item : null;
    case 'deck':
      return (item as EntityMap['deck']).visible ? item : null;
    case 'lore':
      return publicLore(viewer, item as LoreEntry, ctx) as EntityMap[K] | null;
    case 'houseRule':
      return publicHouseRule(viewer, item as HouseRule, ctx) as EntityMap[K] | null;
    case 'journal':
      // Gemeinsames Tagebuch: alle am Tisch lesen mit (enthält keine SL-Geheimnisse).
      return item;
    case 'compendium': {
      // Monster bleiben SL-Sache; Gegenstände/Zauber sehen alle (für ihre Bögen).
      const e = item as EntityMap['compendium'];
      return e.kind === 'monster'
        ? null
        : ({ ...e, monster: null, creature: null, assetId: null } as EntityMap[K]);
    }
    case 'encounter':
    case 'prefab':
      // Vorbereitete Begegnungen und Bausteine verraten Monster und Aufstellung: nur SL.
      return null;
    case 'drawing': {
      // SL-Zeichnungen bleiben geheim; sonst nur auf der aktiven Szene.
      const d = item as EntityMap['drawing'];
      return !d.gmOnly && d.sceneId === ctx.sceneOf(viewer.playerId) ? item : null;
    }
    default:
      return null;
  }
}

/** Reaktionsangebote: Spieler sehen nur eigene, den Zaubergrad nur der Wirker, Bogen und Platz niemand. */
function visibleReactions(viewer: Extract<Viewer, { role: 'player' }>, m: Message): Message {
  const r = m.reactions;
  if (!r) return m;
  const { level, countered, saving } = r;
  const offers = r.offers.filter((o) => owns(viewer, o.owner));
  const mine = m.authorId === viewer.playerId;
  const own = !!saving && owns(viewer, saving.owner) && !viewer.spectator;
  // Auch dass ein Gegner reagieren könnte, bleibt SL-Wissen.
  if (!offers.length && !countered && !own) return { ...m, reactions: null };
  return {
    ...m,
    reactions: {
      offers,
      ...(countered ? { countered } : {}),
      ...(own ? { saving: { dc: saving.dc } } : {}),
      ...(mine && level ? { level } : {}),
    },
  };
}

/** TP-Änderung: Spieler lesen nur Figuren, deren TP sie sehen; zurücknehmen nur eigene Einträge. */
function visibleHp(
  viewer: Extract<Viewer, { role: 'player' }>,
  { targets, source, undo, ...log }: HpLog,
  mine: boolean,
): HpLog | null {
  const own = (owner: string | undefined) => owns(viewer, owner) && !viewer.spectator;
  const shown = targets
    // Aus einem Heilwurf (`source`) können auch Verbündete stammen: Deren TP bleiben verdeckt.
    .filter((x) => (mine && !source) || x.open || own(x.owner))
    .map(({ tokenId, name, delta }) => ({ tokenId, name, delta }));
  if (!shown.length) return null;
  return { ...log, targets: shown, ...(undo && mine ? { undo } : {}) };
}

/** Heilung: Spieler lesen nur Ziele, die sie sehen, und erfahren, wen sie selbst heilen dürfen. */
function visibleHeal(viewer: PlayerViewer, heal: HealResult, mine: boolean): HealResult {
  // Einen Vorrat verteilt nur, wer ihn gewirkt hat.
  const may = ({ ally, owner }: HealTarget) =>
    !viewer.spectator && ((mine && !!ally) || ((mine || !heal.pool) && owns(viewer, owner)));
  const targets = heal.targets
    .filter((x) => mine || !x.secret || owns(viewer, x.owner))
    .map((x) => {
      const { ally: _a, owner: _o, secret: _s, immune: _i, step: _t, given, far, ...open } = x;
      // Der Abstand verriete anderen, wo der Wirkende steht.
      return {
        ...open,
        ...(far && mine ? { far } : {}),
        ...(given && mine ? { given } : {}),
        ...(may(x) && !x.done ? { may: true as const } : {}),
      };
    });
  return { targets, ...(heal.pool ? { pool: heal.pool } : {}) };
}

/** `refs`: Verweise im Chat; ohne Angabe gelten alle Ziele als verborgen (Rechte prüfen, Statistik). */
export function visibleMessage(
  viewer: Viewer,
  stored: Message,
  refs: RefFilter = NO_REFS,
): Message | null {
  if (viewer.role === 'gm') return stored;
  const m = playerMessage(viewer, stored);
  return m && chatRefs(viewer, hideForeign(viewer, hideUnknown(m)), refs);
}

/** Gesprochenes nennt anderen nur Ziele, die sie sehen; das eigene steht da wie getippt. */
const chatRefs = (viewer: PlayerViewer, m: Message, refs: RefFilter): Message =>
  m.kind !== 'chat' || m.authorId === viewer.playerId
    ? m
    : { ...m, text: refs.chat(viewer, m.text, m.authorId === 'gm') };

/** Fremde Sprache: Wer sie nicht versteht, erfährt nur, welche gesprochen wurde. */
function hideForeign(viewer: PlayerViewer, m: Message): Message {
  if (!m.language) return m;
  const { name, readers } = m.language;
  // Wer mitliest, verriete fremde Bögen: Die Liste bleibt bei der SL.
  if (m.authorId === viewer.playerId || readers?.includes(viewer.playerId))
    return { ...m, language: { name } };
  return { ...m, text: '', language: { name, unknown: true } };
}

/** Wem das Ziel gehört, erfährt nur dieser Spieler selbst (sein Handy zeigt dann die eigene Abwehr). */
const ownTarget = (viewer: PlayerViewer, owner: string | undefined): { owner?: string } =>
  owns(viewer, owner) ? { owner: viewer.playerId } : {};

/** Prozentangriff für Spieler: Werte von SL-Figuren fehlen, ein verdecktes Ziel bleibt ganz geheim. */
function visibleDuel(viewer: PlayerViewer, stored: AttackDuel, hideTarget: boolean): AttackDuel {
  const { pending: _p, owner, defender, defense, reasons, need, ...duel } = stored;
  // Treffer, Gegenschlag und Entfernung verrieten das verdeckte Ziel.
  if (hideTarget) {
    const { system, level, gmAttacker } = duel;
    return {
      system,
      melee: false,
      ...(level !== undefined ? { level } : {}),
      ...(gmAttacker ? { gmAttacker } : {}),
    };
  }
  // Die Größe einer Salve ist ein Zehntel der Fertigkeit.
  const secretVolley = duel.gmAttacker && !!duel.fire?.mode.startsWith('auto');
  const shown = defense && duel.gmDefender ? { ...defense, roll: null, target: null } : defense;
  return {
    ...duel,
    ...(duel.fire && secretVolley ? { fire: { ...duel.fire, rounds: undefined } } : {}),
    ...(need ? { need } : {}),
    ...(reasons ? { reasons } : {}),
    ...(shown ? { defense: shown } : {}),
    ...(defender && !duel.gmDefender ? { defender } : {}),
    ...ownTarget(viewer, owner),
  };
}

/** Klassenmerkmale am Angriff: Möglichkeiten nur für den Angreifer, Abwehr des Ziels nie. */
function visibleFeatures(
  viewer: PlayerViewer,
  { features, extras }: { [K in 'features' | 'extras']: AttackResult[K] | undefined },
): Pick<AttackResult, 'features' | 'extras'> {
  const mine = owns(viewer, features?.owner);
  // Der Zug verriete, welche verdeckte Figur gerade handelt.
  const { turn: _t, seekNote: _n, ...open } = features ?? { as: '', owner: null };
  return {
    ...(mine ? { features: open } : {}),
    ...(extras ? { extras: extras.map(({ defense: _d, ...x }) => x) } : {}),
  };
}

/** Angriff in Mörk Borg für Spieler: Bögen und Rüstung der SL-Figuren fehlen. */
function visibleMb(viewer: PlayerViewer, stored: MbAttack): MbAttack {
  const { source: _s, owner, attacker, defender, armor, shield, worn, ...mb } = stored;
  return {
    ...mb,
    ...(attacker && !mb.gmAttacker ? { attacker } : {}),
    ...(mb.gmDefender
      ? {}
      : {
          ...(defender ? { defender } : {}),
          ...(armor ? { armor } : {}),
          ...(shield ? { shield } : {}),
          ...(worn ? { worn } : {}),
        }),
    ...ownTarget(viewer, owner),
  };
}

/** Merkmale von Gegnern am Wurf liest nur die SL. */
function openTraits<T extends RollResult | null>(roll: T): T {
  if (!roll?.traits) return roll;
  const { traits, ...rest } = roll;
  const open = traits.filter((x) => !x.secret);
  return (open.length ? { ...rest, traits: open } : rest) as T;
}

/** Nachricht für Spieler, noch mit den echten Namen. */
function playerMessage(viewer: PlayerViewer, stored: Message): Message | null {
  // Wer mitliest, verrät, wohin die SL andere geschickt hat: Feld bleibt beim SL.
  const { audience, ...raw } = stored;
  if (raw.authorId !== viewer.playerId) {
    if (raw.hidden) return null;
    // Aufgeteilte Gruppe: Ereignisse einer Szene nur für die Spieler dort.
    if (audience && !audience.includes(viewer.playerId)) return null;
    // Geflüstertes nur für Empfänger (und Spielleitung).
    if (raw.whisperTo && !raw.whisperTo.includes(viewer.playerId)) return null;
  }
  const m = visibleReactions(viewer, raw.roll ? { ...raw, roll: openTraits(raw.roll) } : raw);
  // Angriffe: RK und Abwehr (Resistenz …) bleiben SL-Wissen, unsichtbare Ziele fallen weg.
  // Eigene Würfe: Ziele, die nur der Werfer sieht (z. B. per Dunkelsicht), bleiben bei ihm.
  const mine = m.authorId === viewer.playerId;
  if (m.attack) {
    // Wer angegriffen wird, muss sich auch im Dunkeln wehren können.
    const attacked = owns(viewer, m.attack.duel?.owner) || owns(viewer, m.attack.mb?.owner);
    // Die Rüstung eines Spielercharakters ist kein Geheimnis.
    const openArmor = !!m.attack.mb && !m.attack.mb.gmDefender;
    // Sein Ziel kennt der Werfer selbst; wer ihn aus dem Dunkeln festhält, bleibt geheim.
    const chosen = mine && m.attack.duel?.maneuver !== 'escape';
    const targets = m.attack.targets
      .filter((x, i) => chosen || !x.secret || (attacked && i === 0))
      .map(({ defense: _d, armor, ...x }) => ({
        ...x,
        ac: null,
        ...(armor && openArmor ? { armor } : {}),
      }));
    // Schaden nur zeigen, wenn ein sichtbares Ziel getroffen wurde (verrät sonst verdeckte Treffer).
    const damage = targets.some((x) => x.outcome !== 'miss') ? m.attack.damage : null;
    // Zustände eines verdeckten Ziels bleiben SL-Wissen.
    const adv = withoutSecret(m.attack.advantage);
    const hideTarget = !chosen && !attacked && m.attack.targets.some((x) => x.secret);
    const shown =
      adv && hideTarget
        ? adv.sources.filter((x) =>
            'side' in x ? x.side === 'attacker' : x.reason === 'enemyClose',
          )
        : null;
    const advantage =
      adv && shown
        ? shown.length
          ? { mode: combineAdvantage('normal', shown), sources: shown }
          : undefined
        : adv;
    // Krit nur nach sichtbaren Zielen (Auto-Krit gegen ein verdecktes, gelähmtes Ziel bleibt geheim).
    const crit = hideTarget ? targets.some((x) => x.outcome === 'crit') : m.attack.crit;
    // Nah-/Fernkampf verrät den Abstand zu einem verdeckten Ziel.
    const {
      advantage: _hidden,
      kind,
      duel,
      mb,
      features,
      extras,
      graze,
      mob,
      ...attack
    } = m.attack;
    return {
      ...m,
      // Fertigkeitswerte der SL bleiben geheim, das Ergebnis steht am Vergleich.
      ...(duel?.gmAttacker ? { target: null } : {}),
      attack: {
        ...attack,
        targets,
        damage,
        crit,
        ...(advantage ? { advantage } : {}),
        ...(kind && !hideTarget ? { kind } : {}),
        ...(graze && targets.length ? { graze } : {}),
        // Wer nicht angriff, verriete verdeckte Gegner.
        ...(mob ? { mob: { id: mob.id, by: mob.by } } : {}),
        ...visibleFeatures(viewer, { features, extras: damage ? extras : undefined }),
        ...(duel ? { duel: visibleDuel(viewer, duel, hideTarget) } : {}),
        // Schon DR und Ausgang verrieten das verdeckte Ziel.
        ...(mb && !hideTarget ? { mb: visibleMb(viewer, mb) } : {}),
      },
    };
  }
  // Rettungswürfe: verdeckte Ziele fallen weg, Würfe der SL zeigen nur das Ergebnis.
  if (m.save) {
    const targets = m.save.targets
      .filter((x) => mine || !x.secret)
      // Entrinnen eines Gegners bleibt wie seine Abwehr bei der SL.
      .map(({ defense: _d, mode: _m, evasion, ...x }) => ({
        ...x,
        roll: x.byGm ? null : openTraits(x.roll),
        ...(evasion === 'open' ? { evasion } : {}),
      }));
    const { empower, until: _until, cause: _cause, ...save } = m.save;
    // Angebot nur für den Wirker; der Zug verriete, welche verdeckte Figur gerade handelt.
    const { turn: _t, ...offer } = empower ?? { as: '', owner: null };
    const own = owns(viewer, offer.owner);
    return { ...m, save: { ...save, ...(own ? { empower: offer } : {}), targets } };
  }
  if (m.heal) return { ...m, heal: visibleHeal(viewer, m.heal, mine) };
  // Textzeile nur bei NSC gefragt: Schon ihr Name ist Wissen der SL.
  if (m.check && isSkillLineKey(m.check.field) && m.check.targets.every((x) => x.secret))
    return null;
  if (m.check) return { ...m, check: visibleCheck(m.check) };
  if (m.hp) {
    const hp = visibleHp(viewer, m.hp, mine);
    return hp && { ...m, hp };
  }
  return m;
}

/**
 * Verdeckte Kampfteilnehmer (und wer von ihnen am Zug ist) bleiben beim Spielleiter, ebenso solche,
 * deren Figur der Spieler gerade nicht sieht (Nebel, Dunkelheit, andere Szene).
 * `seesToken`: sieht der Betrachter diese Figur? (unbekannte/gelöschte Figur: Eintrag bleibt).
 */
export function visibleCombat(
  viewer: Viewer,
  combat: Combat,
  seesToken: (tokenId: string) => boolean = () => true,
  isDown: (tokenId: string) => boolean = () => false,
  isUnknown: (c: Combatant) => boolean = () => false,
): Combat {
  if (viewer.role === 'gm') return combat;
  const combatants = combat.combatants
    .filter((c) => !c.hidden && (!c.tokenId || seesToken(c.tokenId)))
    // Namen, die Spieler nicht kennen.
    .map(({ unknown: _u, ...c }) =>
      isUnknown({ ...c, unknown: _u }) ? { ...c, name: UNKNOWN_NAME } : c,
    )
    // Aufladung und legendäre Vorräte bleiben SL-Wissen.
    .map(stripMonsterState)
    // Wer eine Marke gesetzt hat, könnte verdeckt sein: Spieler sehen nur die Art.
    .map((c) => (c.marks ? { ...c, marks: c.marks.map(({ kind }) => ({ kind })) } : c))
    .map((c) =>
      c.effects.some((e) => e.until || e.cause)
        ? { ...c, effects: c.effects.map(({ until: _u, cause: _c, ...e }) => e) }
        : c,
    )
    // Wem ein Eintrag folgt, verrät NSC-IDs: Reihenfolge reicht.
    .map(({ follows: _f, ...c }) => c)
    // Womit jemand kämpft, steht höchstens im Protokoll.
    .map(({ wields: _w, ...c }) => c)
    // Den SG eines Griffs nennt höchstens die SL.
    .map(({ holds: _h, ...c }) => c)
    // Bereithalten eines NSC bleibt SL-Wissen (ob und was).
    .map((c) => (c.readied?.secret ? clearReady(c) : c))
    // Gepackte Figuren, die der Spieler nicht sieht, bleiben beim SL.
    .map((c) => {
      if (!c.grapples) return c;
      const grapples = c.grapples.filter(seesToken);
      const { grapples: _g, ...rest } = c;
      return grapples.length ? { ...rest, grapples } : rest;
    })
    // Helfen gegen eine Figur, die der Spieler nicht sieht: Ziel bleibt beim SL.
    .map((c) => {
      if (!c.help || seesToken(c.help)) return c;
      const { help: _h, ...rest } = c;
      return rest;
    });
  const currentId = visibleTurn(combat, combatants, isDown);
  // Ausstehende Verstärkung bleibt SL-Wissen.
  const { reinforcements: _r, turnId: _i, ...open } = combat;
  if (currentId !== null) return { ...open, currentId, combatants };
  // Verdeckter Zug: Der Zeitstempel verriete, wie viele Verdeckte nacheinander handeln.
  const { turnStartedAt: _t, ...rest } = open;
  return { ...rest, currentId, combatants };
}

/**
 * Wer für den Spieler am Zug ist. Führt die SL gerade ein verdecktes Mitglied einer Gruppe, zeigt
 * der Zug auf ein sichtbares, aber nie auf ein gefallenes (das verriete das verdeckte).
 */
function visibleTurn(
  combat: Combat,
  visible: readonly Combatant[],
  isDown: (tokenId: string) => boolean,
): string | null {
  if (visible.some((c) => c.id === combat.currentId)) return combat.currentId;
  const group = combat.combatants.find((c) => c.id === combat.currentId)?.group;
  if (!group) return null;
  const mate = visible.find((c) => c.group === group && !(c.tokenId && isDown(c.tokenId)));
  return mate?.id ?? null;
}

/** Prüft für `visibleCombat`, ob eine Figur gefallen ist (0 LP). */
export function tokenDownCheck(tokens: readonly Token[]): (tokenId: string) => boolean {
  const down = new Set(tokens.filter((t) => t.hp === 0).map((t) => t.id));
  return (id) => down.has(id);
}

/** Prüft für `visibleCombat`, ob Spieler den Namen nicht kennen (gelöschte Figur: Vermerk). */
export function tokenUnknownCheck(tokens: readonly Token[]): (c: Combatant) => boolean {
  const byId = new Map(tokens.map((t) => [t.id, t]));
  return (c) => {
    const t = c.tokenId ? byId.get(c.tokenId) : undefined;
    return t ? nameUnknown(t) : c.unknown === true;
  };
}

/** Prüft für `visibleCombat`, ob der Betrachter eine Figur sieht (fehlende oder Spieler-Figur: ja). */
export function combatTokenCheck(
  viewer: Viewer,
  tokens: readonly Token[],
  ctx: VisibilityContext,
): (tokenId: string) => boolean {
  const byId = new Map(tokens.map((t) => [t.id, t]));
  return (id) => {
    const t = byId.get(id);
    // Figuren der Spieler sind kein Geheimnis (Gruppe sieht sich in der Leiste).
    return !t || t.ownerPlayerId !== null || visibleEntity(viewer, 'token', t, ctx) !== null;
  };
}

/**
 * Erkundungsrunden: Spieler sehen nur Figuren, die sie auch auf der Karte sehen dürfen; ist eine
 * verborgene dran, bleibt offen, wer es ist. Gelöschte Figuren fallen für alle weg.
 */
export function visibleCrawl(
  viewer: Viewer,
  state: CrawlState | null,
  tokens: readonly Token[],
  seesToken: (tokenId: string) => boolean,
): Crawl | null {
  if (!state) return null;
  const byId = new Map(tokens.map((t) => [t.id, t]));
  const live = pruneCrawl(state, (id) => byId.has(id));
  const isGm = viewer.role === 'gm';
  const members = live.order
    .map((id) => byId.get(id)!)
    .filter((t) => isGm || (!t.hidden && seesToken(t.id)))
    .map((t) => ({
      tokenId: t.id,
      name: !isGm && nameUnknown(t) ? UNKNOWN_NAME : t.name,
      done: live.done.includes(t.id),
    }));
  const current = crawlCurrent(live);
  const currentId = members.some((m) => m.tokenId === current) ? current : null;
  return { round: live.round, members, currentId };
}

function filterList<K extends EntityKind>(
  viewer: Viewer,
  kind: K,
  items: EntityMap[K][],
  ctx: VisibilityContext,
): EntityMap[K][] {
  const out: EntityMap[K][] = [];
  for (const item of items) {
    const v = visibleEntity(viewer, kind, item, ctx);
    if (v) out.push(v);
  }
  return out;
}

/** Wer bin ich? (Zuschauer sehen durch alle Spielerfiguren, Spieleransicht nennt ihren Spieler.) */
function meFor(viewer: Viewer): Me {
  if (viewer.role === 'gm')
    return {
      role: 'gm',
      playerId: null,
      name: viewer.name,
      ...(viewer.coGmId ? { coGm: true as const } : {}),
    };
  return {
    role: 'player',
    playerId: viewer.spectator ? GROUP_EYES : viewer.playerId,
    name: viewer.name,
    ...(viewer.spectator ? { spectator: true as const } : {}),
    ...(viewer.preview ? { preview: viewer.playerId } : {}),
  };
}

/** Schleifen des Klangbretts: SL alle, Spieler nur die ihrer Szene, ohne Kachel und Szene. */
export function loopsFor(
  viewer: Viewer,
  loops: readonly Required<PlayingLoop>[],
  activeSceneId: string | null,
  sceneOf: (playerId: string) => string | null,
): PlayingLoop[] {
  if (viewer.role === 'gm') return [...loops];
  const own = sceneOf(viewer.playerId);
  return loops
    .filter((l) => (l.sceneId ?? activeSceneId) === own)
    .map(({ id, assetId, volume }) => ({ id, assetId, volume }));
}

export function buildSnapshot(
  data: AdventureData,
  viewer: Viewer,
  online: string[],
  now: number,
): Snapshot {
  const ctx = splitVisibilityContext(
    playerSceneOf(data.players, data.adventure.activeSceneId),
    (id) => data.scenes.find((s) => s.id === id) ?? null,
    (scene) => data.tokens.filter((t) => t.sceneId === scene.id),
    (id) => data.handouts.find((h) => h.id === id) ?? null,
    (id) => data.characters.find((c) => c.id === id) ?? null,
    refFilter(() =>
      refNames({
        ...data,
        quests: data.adventure.quests,
        activeSceneId: data.adventure.activeSceneId,
      }),
    ),
    () => data.adventure.edition,
    {
      placeShown: (v, id) => data.lore.some((e) => e.id === id && seesLore(v, e)),
      daysShown: () => data.adventure.time.shown,
    },
  );
  const adventure = visibleEntity(viewer, 'adventure', toAdventure(data.adventure), ctx)!;
  return {
    adventure,
    me: meFor(viewer),
    players: filterList(viewer, 'player', data.players, ctx),
    scenes: filterList(viewer, 'scene', data.scenes, ctx),
    tokens: filterList(viewer, 'token', data.tokens, ctx),
    handouts: filterList(viewer, 'handout', data.handouts, ctx),
    notes: filterList(viewer, 'note', data.notes, ctx),
    characters: filterList(viewer, 'character', data.characters, ctx),
    assets: filterList(viewer, 'asset', data.assets, ctx),
    rollTables: filterList(viewer, 'rollTable', data.rollTables, ctx),
    drawings: filterList(viewer, 'drawing', data.drawings, ctx),
    clocks: filterList(viewer, 'clock', data.clocks, ctx),
    decks: filterList(viewer, 'deck', data.decks, ctx),
    journal: filterList(viewer, 'journal', data.journal, ctx),
    playerNotes: filterList(viewer, 'playerNote', data.playerNotes, ctx),
    lore: filterList(viewer, 'lore', data.lore, ctx),
    houseRules: filterList(viewer, 'houseRule', data.houseRules, ctx),
    compendium: filterList(viewer, 'compendium', data.compendium, ctx),
    encounters: filterList(viewer, 'encounter', data.encounters, ctx),
    prefabs: filterList(viewer, 'prefab', data.prefabs, ctx),
    messages: data.messages
      .map((m) => visibleMessage(viewer, m, ctx.refs))
      .filter((m): m is Message => m !== null),
    audio:
      viewer.role === 'gm'
        ? data.adventure.audio
        : playerAudio(
            data.adventure.audio,
            data.adventure.sceneAudio,
            ctx.sceneOf(viewer.playerId),
          ),
    // Eigene Spuren der Teilgruppen und Klangbrett: nur Spielleitung (verraten kommende Titel).
    ...(viewer.role === 'gm'
      ? { sceneAudio: data.adventure.sceneAudio, soundboard: data.adventure.soundboard }
      : {}),
    combat: visibleCombat(
      viewer,
      data.adventure.combat,
      combatTokenCheck(viewer, data.tokens, ctx),
      tokenDownCheck(data.tokens),
      tokenUnknownCheck(data.tokens),
    ),
    crawl: visibleCrawl(
      viewer,
      data.adventure.crawl,
      data.tokens,
      combatTokenCheck(viewer, data.tokens, ctx),
    ),
    time: viewer.role === 'gm' ? data.adventure.time : gameTimeForPlayer(data.adventure.time),
    calendar:
      viewer.role === 'gm'
        ? data.adventure.calendar
        : calendarRefs(
            calendarForPlayer(data.adventure.calendar, data.adventure.time.shown),
            viewer,
            ctx.refs,
          ),
    party: visibleParty(viewer, data.adventure.party),
    offers: visibleOffers(viewer, data.adventure.offers, data.characters),
    // Geschlossene Läden bereitet die SL vor: Spieler erfahren nichts davon.
    shops: viewer.role === 'gm' ? data.adventure.shops : playerShops(data.adventure.shops),
    // Verborgene Aufgaben und der Ablaufplan sind SL-Wissen.
    quests:
      viewer.role === 'gm'
        ? data.adventure.quests
        : questRefs(playerQuests(data.adventure.quests), viewer, ctx.refs),
    ...(viewer.role === 'gm'
      ? { plan: data.adventure.plan, effectTemplates: data.adventure.effectTemplates }
      : {}),
    // Ohne Verfasser gespeichert: alle sehen dieselbe Liste. Die X-Karte kommt nur an die SL (rooms.ts).
    boundaries: data.adventure.boundaries,
    // Nur der Aufbau: Spieler brauchen ihn für ihre Bögen und zum Anlegen.
    sheetTemplates: [...templatesOf(data.adventure.id)],
    // Termin und Antworten: alle am Tisch sehen dasselbe.
    schedule: data.adventure.schedule,
    sessionPoll: data.adventure.sessionPoll,
    online,
    version: APP_VERSION,
    serverTime: now,
  };
}

/** Gruppenkasse/-inventar gehört der ganzen Gruppe; nur Unerkanntes bleibt SL-Wissen. */
export const visibleParty = (viewer: Pick<Viewer, 'role'>, party: PartyStash): PartyStash =>
  viewer.role === 'gm' ? party : { ...party, items: party.items.map(publicGoods) };

/** Angebote gehen nur Geber und Empfänger etwas an; die SL gibt direkt und braucht keine. */
export function visibleOffers(
  viewer: Viewer,
  offers: readonly ItemOffer[],
  characters: readonly Pick<Character, 'id' | 'ownerPlayerId'>[],
): ItemOffer[] {
  if (viewer.role === 'gm') return [];
  const owners = new Map(characters.map((c) => [c.id, c.ownerPlayerId]));
  // Fehlt einer der beiden (gelöscht, jetzt NSC), gilt das Angebot nicht mehr.
  const open = offers.filter((o) => owners.get(o.fromId) && owners.get(o.toId));
  const ownerOf = (id: string) => {
    const owner = owners.get(id) ?? null;
    return owns(viewer, owner) ? viewer.playerId : owner;
  };
  return offersFor(open, viewer.playerId, ownerOf).map(publicGoods);
}

/** Beschwörung für Spieler: wer sie gewirkt hat und wogegen er damit resistent ist, bleibt SL-Wissen. */
export function publicSummon(t: Token): Token {
  if (!t.summon) return t;
  const { shares: _shares, ...open } = t.summon;
  return { ...t, summon: { ...open, caster: null } };
}

/** Restzeit einer Lichtquelle: bei Figuren der Gruppe offen, bei NSC SL-Wissen (Wirker immer). */
function publicBurn(t: Token): Token {
  const { burn, ...rest } = t;
  if (!burn || t.ownerPlayerId === null) return rest;
  const { caster: _caster, ...open } = burn;
  return { ...rest, burn: open };
}

/** Weitere Bilder: Der Besitzer schaltet um, alle anderen erfahren nicht einmal, dass es sie gibt. */
const looksFor = (viewer: PlayerViewer, t: Token): Pick<Token, 'looks'> => ({
  looks:
    t.looks && !viewer.spectator && owns(viewer, t.ownerPlayerId) ? ownerLooks(t.looks) : undefined,
});

/** Auren für Spieler: verdeckte fallen weg, Werte bleiben SL-Wissen. */
function publicAuras(t: Token): Token {
  return t.areas ? { ...t, areas: publicAreas(t.areas) } : t;
}

/** Dauerwirkungen für Spieler: verdeckte fallen weg, Wirker bleibt SL-Wissen. */
export function publicBuffs(t: Token): Token {
  const { buffs, ...rest } = t;
  const open = (buffs ?? [])
    .filter((b) => !b.hidden)
    .map((b) => ({ key: b.key, rounds: b.rounds, caster: null }));
  return open.length ? { ...rest, buffs: open } : rest;
}

/** Wovon der Zustand kommt, wissen nur Server und SL genau: Die Nachricht könnte verdeckt sein. */
function publicBreaks(t: Token): Token {
  return t.breaks ? { ...t, breaks: t.breaks.map(({ cause: _c, ...b }) => b) } : t;
}

/** Eigene Effekte für Spieler: verdeckte fallen weg, an NSC auch die Zahlen. */
function shownEffects(t: Token): Token {
  const { effects, ...rest } = t;
  const open = publicEffects(effects ?? [], t.ownerPlayerId !== null);
  return open.length ? { ...rest, effects: open } : rest;
}

/**
 * Angeforderte Probe für Spieler: NSC-Bögen fallen weg, verdeckter SG bleibt SL-Wissen,
 * verdeckte Probe zeigt nur, wer schon gewürfelt hat.
 */
function visibleCheck(check: CheckResult): CheckResult {
  const { dc, dcHidden, ...rest } = check;
  const targets = check.targets
    .filter((x) => !x.secret)
    .map((x): CheckTarget => {
      if (!check.blind) return x;
      const { target: _t, sanity: _s, ...open } = x;
      return { ...open, roll: null, outcome: x.outcome === 'pending' ? 'pending' : 'rolled' };
    });
  return {
    ...rest,
    ...(dc !== undefined && !dcHidden && !check.blind ? { dc } : {}),
    ...(dcHidden ? { dcHidden } : {}),
    targets,
  };
}
