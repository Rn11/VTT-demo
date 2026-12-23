import type {
  Condition,
  DarkSight,
  DarkView,
  Door,
  Scene,
  SceneLight,
  SceneProp,
  Sense,
  Token,
  Wall,
} from '@vtt/shared';
import {
  blockingWalls,
  canTouch,
  nearestOnProp,
  crossesWall,
  darkSight,
  darkView,
  distance3d,
  heightOf,
  inDarkZone,
  inObscurer,
  inSightLine,
  isFlying,
  isDarkBurned,
  obscuredBetween,
  obscurers,
  sightEyes,
  sightHeight,
  withTop,
  isRevealed,
  propSeen,
  seesInDark,
  seesShine,
  seesThrough,
  sightReach,
} from '@vtt/shared';

/*
 * Was ein Spieler auf der aktiven Szene wahrnimmt – serverseitig, damit nichts aus der Dunkelheit
 * oder unter dem Nebel im WebSocket-Verkehr landet. `playerId` darf `GROUP_EYES` sein (Zuschauer);
 * wer im Dunkeln keine Figur hat, sieht ebenso (`sightEyes`). Gleiche Geometrie wie das eingebrannte Kartenbild.
 */

/** Spieler ertasten Wände und Türen bis zu so vielen Feldern um eigene Figuren (auch im Dunkeln). */
export const FEEL_CELLS = 3;
/** Spielraum (Kartenpixel) für Lichter, die genau auf einer Wand sitzen. */
const LIGHT_PAD = 2;
/** Höchstens so viele Prüfpunkte je Wandstück. */
const MAX_WALL_SAMPLES = 1000;

/** Sieht ein Spieler diese fremde Figur trotz Nebel? (Eigene: immer, versteckte: nie.) */
export function tokenUnderFogVisible(
  t: Pick<Token, 'hidden' | 'sceneId' | 'ownerPlayerId' | 'x' | 'y'>,
  playerId: string,
  activeSceneId: string | null,
  fog: Scene['fog'] | null,
): boolean {
  if (t.hidden || t.sceneId !== activeSceneId) return false;
  if (seesThrough(t.ownerPlayerId, playerId)) return true;
  return !fog || isRevealed(fog, t.x, t.y);
}

/** Sinne, die Unsichtbares wahrnehmen. */
const SEE_INVISIBLE: readonly Sense[] = ['blindsight', 'tremorsense', 'truesight'];
/** Ohne Bewusstsein nimmt eine eigene Figur nichts wahr (wie `viewOf`). */
const UNAWARE: readonly Condition[] = ['unconscious', 'paralyzed', 'stunned', 'dead'];

type SeenToken = Pick<
  Token,
  'x' | 'y' | 'size' | 'light' | 'conditions' | 'ownerPlayerId' | 'elevation'
>;
type SenseCheck = (t: SeenToken, list: readonly Sense[]) => boolean;

/** Eigene, nicht verdeckte Figuren des Spielers auf der Szene. */
function ownTokens(scene: Scene, tokens: readonly Token[], playerId: string): Token[] {
  return tokens.filter(
    (t) => t.sceneId === scene.id && seesThrough(t.ownerPlayerId, playerId) && !t.hidden,
  );
}

/** Sinne, die in magische Dunkelheit reichen (Erschütterungssinn nur bei Zielen am Boden). */
const SEE_IN_MAGIC_DARK: readonly Sense[] = ['blindsight', 'tremorsense', 'truesight'];

/**
 * Nimmt eine wache eigene Figur das Ziel mit einem dieser Sinne wahr (Reichweite, keine Wand)?
 * Erschütterungssinn spürt keine fliegenden Ziele.
 */
function senseCheck(scene: Scene, own: readonly Token[]): SenseCheck {
  const grid = scene.gridSize;
  const blockers = blockingWalls(scene.walls, scene.doors);
  const awake = own.filter((o) => !o.conditions.some((c) => UNAWARE.includes(c)));
  return (t, list) =>
    awake.some((o) =>
      list.some((s) => {
        if (s === 'tremorsense' && isFlying(t)) return false;
        const cells = o[s];
        return (
          cells > 0 &&
          distance3d(o, t, grid) <= (cells + (o.size + t.size) / 2) * grid &&
          !crossesWall(o.x, o.y, t.x, t.y, blockers, sightHeight(o, t))
        );
      }),
    );
}

/** Sinne, die in und durch Nebelwolken reichen (Wahre Sicht nicht). */
const SEE_IN_FOG: readonly Sense[] = ['blindsight', 'tremorsense'];

/**
 * Verbirgt eine undurchsichtige Zauberfläche (Nebelwolke, Feuerwand) die Figur vor allen eigenen
 * Figuren? Ohne eigene Figur auf der Karte nur, wenn sie darin steht.
 */
function fogCheck(
  scene: Scene,
  own: readonly Token[],
  senses: SenseCheck,
): (t: SeenToken) => boolean {
  const list = obscurers(scene);
  if (!list.length) return () => false;
  const grid = scene.gridSize;
  const walls = blockingWalls(scene.walls, scene.doors);
  return (t) => {
    if (senses(t, SEE_IN_FOG)) return false;
    if (inObscurer(list, t, grid)) return true;
    // Wer hinter einer Mauer steht, sieht das Ziel nicht und hebt die Sperre der anderen nicht auf.
    const facing = own.filter((o) => !crossesWall(o.x, o.y, t.x, t.y, walls, sightHeight(o, t)));
    const eyes = facing.length ? facing : own;
    return eyes.length > 0 && eyes.every((o) => obscuredBetween(list, o, t, grid));
  };
}

/** Unsichtbare SL-Figur, die der Spieler mit keinem Sinn wahrnimmt (auch ihr Licht bleibt weg)? */
const unperceived = (t: SeenToken, senses: SenseCheck): boolean =>
  t.conditions.includes('invisible') && !t.ownerPlayerId && !senses(t, SEE_INVISIBLE);

/** Szene mit den festen Lichtern, die nicht unter Nebel liegen (sonst verriete sie ihr Schein). */
export const withRevealedLights = (scene: Scene): Scene => ({
  ...scene,
  lights: scene.lights.filter((l) => isRevealed(scene.fog, l.x, l.y)),
});

/**
 * Licht, Wände und Augen für das Dunkelbild eines Spielers (feste Lichter und die aller Figuren, die er sieht).
 * `height`: was davon ein Ziel in dieser Höhe erreicht (fehlt = Kartenbild, ohne Höhe).
 */
export function playerDarkView(
  scene: Scene,
  tokens: readonly Token[],
  playerId: string,
  height?: number,
): DarkView {
  const eyes = sightEyes(scene, tokens, playerId);
  const own = ownTokens(scene, tokens, eyes);
  const senses = senseCheck(scene, own);
  const fogged = fogCheck(scene, own, senses);
  // Auch das Licht einer SL-Figur, die eine Nebelwolke verbirgt, bleibt weg: Es verriete sie.
  const seen = tokens.filter(
    (t) =>
      tokenUnderFogVisible(t, eyes, scene.id, scene.fog) &&
      !unperceived(t, senses) &&
      (t.ownerPlayerId !== null || !fogged(t)),
  );
  return darkView(withRevealedLights(scene), seen, eyes, height);
}

export interface PlayerSight {
  /** Wessen Figuren zählen: die eigenen oder die der ganzen Gruppe (`sightEyes`). */
  eyes: string;
  /**
   * Sieht der Spieler diese (fremde, nicht versteckte, nicht vernebelte) Figur? Dunkelheit und
   * Unsichtbarkeit (nur SL-Figuren; Gefährten bleiben sichtbar) zählen, besondere Sinne helfen.
   */
  seesToken(t: SeenToken): boolean;
  /** Wände/Türen, die der Spieler kennen darf (am Sichtbereich oder in Reichweite eigener Figuren). */
  walls(list: readonly Wall[]): Wall[];
  doors(list: readonly Door[]): Door[];
  /** Sieht der Spieler einen Teil des Objekts? Ertasten zählt nur bei Bedienbarem in Griffweite. */
  seesProp(p: SceneProp): boolean;
  /** Sieht der Spieler dieses Licht oder etwas von seinem Schein (gelöschte: ertastet er es)? */
  seesLight(l: SceneLight): boolean;
}

/** Sicht eines Spielers auf der Szene (Figuren: alle der Szene, auch für ihn unsichtbare). */
export function playerSight(scene: Scene, tokens: readonly Token[], playerId: string): PlayerSight {
  const eyes = sightEyes(scene, tokens, playerId);
  const burned = isDarkBurned(scene);
  const dark: DarkSight | null = burned
    ? darkSight(playerDarkView(scene, tokens, eyes), sightReach(scene))
    : null;
  // Figuren in der Luft: Licht und Dunkelsicht reichen als Kugel, je Zielhöhe einmal berechnet.
  const flat = tokens.every((t) => heightOf(t) === 0);
  const byHeight = new Map<number, DarkSight>();
  const darkAt = (ground: DarkSight, height: number): DarkSight => {
    if (flat && height === 0) return ground;
    let d = byHeight.get(height);
    if (!d) {
      d = darkSight(playerDarkView(scene, tokens, eyes, height), sightReach(scene));
      byHeight.set(height, d);
    }
    return d;
  };
  const own = ownTokens(scene, tokens, eyes);
  const grid = scene.gridSize;
  const pad = grid / 2;
  const senses = senseCheck(scene, own);
  const fogged = fogCheck(scene, own, senses);

  const revealed = (x: number, y: number): boolean => {
    const fog = scene.fog;
    if (!fog.enabled) return true;
    return [
      [0, 0],
      [pad, 0],
      [-pad, 0],
      [0, pad],
      [0, -pad],
    ].some(([dx, dy]) => isRevealed(fog, x + dx!, y + dy!));
  };
  const felt = (x: number, y: number): boolean =>
    own.some((t) => Math.hypot(t.x - x, t.y - y) <= FEEL_CELLS * grid + (t.size * grid) / 2);
  const blockers = blockingWalls(scene.walls, scene.doors);
  /** Kann eine eigene Figur die Stelle anfassen (auch im Dunkeln, aber nicht unter Nebel)? */
  const inHand = (spotFor: (t: Token) => { x: number; y: number }): boolean =>
    own.some((t) => {
      const p = spotFor(t);
      return isRevealed(scene.fog, p.x, p.y) && canTouch(t, p, grid, blockers);
    });
  const knows = (x: number, y: number): boolean =>
    revealed(x, y) && (!dark || felt(x, y) || seesInDark(dark, x, y, pad));

  /** Bekannte Teilstücke einer Wand (lange Wände verraten so nicht ihren Verlauf im Dunkeln). */
  const knownPieces = (wall: Wall): Wall[] => {
    const [x1, y1, x2, y2, top] = wall;
    const len = Math.hypot(x2 - x1, y2 - y1);
    const n = Math.min(MAX_WALL_SAMPLES, Math.max(1, Math.ceil(len / pad)));
    const at = (i: number): [number, number] => {
      const k = Math.max(0, Math.min(n, i)) / n;
      return [x1 + (x2 - x1) * k, y1 + (y2 - y1) * k];
    };
    const pieces: Wall[] = [];
    let start = -1;
    for (let i = 0; i <= n + 1; i++) {
      const known = i <= n && knows(...at(i));
      if (known && start < 0) start = i;
      if (!known && start >= 0) {
        // Ein Prüfabstand Rand: so schließen die Stücke den Sichtbereich sicher ab.
        const whole = start === 0 && i === n + 1;
        pieces.push(whole ? wall : withTop([...at(start - 1), ...at(i)], top));
        start = -1;
      }
    }
    return pieces;
  };
  const knowsSegment = (w: Wall): boolean => knownPieces(w).length > 0;
  const everything = !dark && !scene.fog.enabled;

  return {
    eyes,
    // Lichtquellen sieht man von weitem, aber nur in Sichtlinie (nicht durch Wände).
    seesToken: (t) => {
      if (unperceived(t, senses)) return false;
      // In magischer Dunkelheit (Mitte der Figur) nur mit Blindsicht, Erschütterungssinn, Wahrer Sicht.
      if (inDarkZone(scene, t.x, t.y)) return senses(t, SEE_IN_MAGIC_DARK) && !fogged(t);
      if (fogged(t)) return false;
      if (!dark) return true;
      // Erschütterungssinn zeigt Figuren, aber keine Karte (Blindsicht/Wahre Sicht: Lichtkreise).
      if (senses(t, ['tremorsense'])) return true;
      const r = (t.size * grid) / 2;
      return t.light > 0
        ? inSightLine(darkAt(dark, heightOf(t)), t.x, t.y, r)
        : seesInDark(darkAt(dark, heightOf(t)), t.x, t.y, r);
    },
    seesProp: (p) =>
      everything ||
      (p.usable === true && inHand((t) => nearestOnProp(t, p))) ||
      propSeen(
        p,
        pad,
        (x, y) =>
          (!scene.fog.enabled || isRevealed(scene.fog, x, y)) && (!dark || seesInDark(dark, x, y)),
      ),
    seesLight: (l) =>
      isRevealed(scene.fog, l.x, l.y) &&
      !inDarkZone(scene, l.x, l.y) &&
      (!dark ||
        (l.on ? seesShine(dark, l, LIGHT_PAD) : seesInDark(dark, l.x, l.y, LIGHT_PAD)) ||
        (l.usable === true && inHand(() => l))),
    walls: (list) => (everything ? [...list] : list.flatMap(knownPieces)),
    doors: (list) =>
      everything ? [...list] : list.filter((d) => knowsSegment([d.x1, d.y1, d.x2, d.y2])),
  };
}
