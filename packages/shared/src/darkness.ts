import type { Scene, Token } from './types';
import { pointInPolygon } from './fog';
import { heightGap, radiusAtHeight, sightHeight } from './height';
import { lightBodies } from './lights';
import { inDarkZone } from './magicDarkness';
import { GROUP_EYES, seesThrough } from './rights';
import {
  blockingWalls,
  distanceToSegment,
  visibilityPolygon,
  wallsAbove,
  type Wall,
} from './walls';

/**
 * Ab dieser Dunkelheit brennt der Server sie für Spieler ins Kartenbild ein: Unbeleuchtetes wird
 * schwarz, sonst ließe sich die Karte unter der nur im Browser gezeichneten Dunkelheit auslesen.
 * Darunter bleibt die Karte bewusst schemenhaft sichtbar (Dämmerung).
 */
export const DARK_BURN_MIN = 0.85;

/** Beleuchteter Kreis in Kartenpixeln (Rand des dämmrigen Lichts). */
export interface LitCircle {
  x: number;
  y: number;
  r: number;
  /** Höhe in Feldern, aus der es über niedrige Wände scheint (nur gesetzt, wenn es solche gibt). */
  up?: number;
}

export const isDarkBurned = (scene: Pick<Scene, 'darkness'>): boolean =>
  scene.darkness >= DARK_BURN_MIN;

/** Höhe der Quelle (oder des höheren Ziels), soweit sie über niedrige Wände reicht. */
function upOf(
  t: Pick<Token, 'elevation'>,
  height: number | undefined,
  low: boolean,
): { up?: number } {
  const up = low ? sightHeight(t, { elevation: height }) : 0;
  return up > 0 ? { up } : {};
}

/** Wände, die Licht oder Blick aus dieser Quelle aufhalten. */
export const wallsFor = (walls: readonly Wall[], source: { up?: number }): readonly Wall[] =>
  wallsAbove(walls, source.up ?? 0);

/** Radius einer Quelle in Zielhöhe (ohne Höhe: unverändert). */
const reachAt = (
  t: Pick<Token, 'elevation'>,
  r: number,
  height: number | undefined,
  gridSize: number,
): number =>
  height === undefined ? r : radiusAtHeight(r, heightGap(t, { elevation: height }), gridSize);

/**
 * Lichtkreise der übergebenen Figuren und der festen Lichter dieser Szene, wie sie die Karte zeichnet:
 * helles Licht = Radius in Feldern + halbe Figur, dämmriges reicht doppelt so weit.
 * Lichter in magischer Dunkelheit leuchten nicht. Die Karte zeigt Lichtkreise ohne Höhe; mit
 * `height` (Felder) gelten sie für ein Ziel in dieser Höhe (Kugel statt Kreis).
 */
export function litCircles(
  scene: Pick<Scene, 'id' | 'gridSize'> & Partial<Pick<Scene, 'darkZones' | 'lights'>>,
  tokens: readonly Pick<Token, 'sceneId' | 'x' | 'y' | 'size' | 'light' | 'elevation'>[],
  height?: number,
  low = false,
): LitCircle[] {
  const out: LitCircle[] = [];
  for (const t of [...tokens, ...lightBodies(scene)]) {
    if (t.sceneId !== scene.id || t.light <= 0 || inDarkZone(scene, t.x, t.y)) continue;
    const bright = t.light * scene.gridSize + (t.size * scene.gridSize) / 2;
    const r = reachAt(t, 2 * bright, height, scene.gridSize);
    if (r > 0)
      out.push({
        x: Math.round(t.x),
        y: Math.round(t.y),
        r: Math.round(r),
        ...upOf(t, height, low),
      });
  }
  return out.sort((a, b) => a.x - b.x || a.y - b.y || a.r - b.r);
}

/**
 * Alles, was das eingebrannte Dunkelbild eines Spielers bestimmt: Lichtkreise, Wände samt
 * geschlossener Türen und die Augen (eigene Figuren) für Sichtlinien – wie die Karte im Browser.
 */
export interface DarkView {
  lights: LitCircle[];
  walls: Wall[];
  /** Eigene Figuren; nur bei Wänden, sonst sieht der Spieler alles Beleuchtete. */
  eyes: { x: number; y: number; up?: number }[];
  /** Augen der Gruppe, aber keine ihrer Figuren ist da: Niemand sieht etwas. */
  blind?: true;
}

/**
 * Wessen Augen in eingebrannter Dunkelheit zählen: Wer keine (unversteckte) Figur auf der Szene
 * hat, sieht mit den Augen der Gruppe, sonst sähe er alles Beleuchtete auf der ganzen Karte.
 * Server und Client rechnen damit gleich; der Spieler bekommt eigene Figuren immer geschickt.
 */
export function sightEyes(
  scene: Pick<Scene, 'id' | 'darkness'>,
  tokens: readonly Pick<Token, 'sceneId' | 'ownerPlayerId' | 'hidden'>[],
  playerId: string,
): string {
  // Leere ID = „irgendein Spieler“ (Geheimhaltung im Protokoll): niemandes Augen, auch nicht die der Gruppe.
  if (!playerId || !isDarkBurned(scene)) return playerId;
  const present = tokens.some(
    (t) => t.sceneId === scene.id && !t.hidden && seesThrough(t.ownerPlayerId, playerId),
  );
  return present ? playerId : GROUP_EYES;
}

/** Figur mit Sinnen, die ins Dunkel reichen (neue Sinne optional für ältere Aufrufer). */
type SensingToken = Pick<Token, 'sceneId' | 'x' | 'y' | 'size' | 'darkvision' | 'ownerPlayerId'> &
  Partial<Pick<Token, 'blindsight' | 'truesight' | 'elevation'>>;

/** Weiteste Reichweite ins Dunkel (Felder): Dunkelsicht, Blindsicht oder Wahre Sicht. */
export const darkReach = (t: SensingToken): number =>
  Math.max(t.darkvision, t.blindsight ?? 0, t.truesight ?? 0);

/**
 * Dunkelsicht, Blindsicht und Wahre Sicht der eigenen Figuren: Kreis mit Radius in Feldern + halbe
 * Figur (ohne dämmrigen Saum). Nur der Besitzer (und Zuschauer, `GROUP_EYES`) sieht sie, andere Spieler nicht. Erschütterungssinn
 * zeigt keine Karte, nur Figuren (siehe Server `sight.ts`).
 */
export function darkvisionCircles(
  scene: Pick<Scene, 'id' | 'gridSize'>,
  tokens: readonly SensingToken[],
  playerId: string,
  height?: number,
  low = false,
): LitCircle[] {
  const out: LitCircle[] = [];
  for (const t of tokens) {
    const reach = darkReach(t);
    if (t.sceneId !== scene.id || !seesThrough(t.ownerPlayerId, playerId) || !(reach > 0)) continue;
    const full = reach * scene.gridSize + (t.size * scene.gridSize) / 2;
    const r = reachAt(t, full, height, scene.gridSize);
    if (r > 0)
      out.push({
        x: Math.round(t.x),
        y: Math.round(t.y),
        r: Math.round(r),
        ...upOf(t, height, low),
      });
  }
  return out;
}

export function darkView(
  scene: Pick<Scene, 'id' | 'gridSize' | 'walls' | 'doors'> &
    Partial<Pick<Scene, 'darkZones' | 'lights'>>,
  tokens: readonly (SensingToken & Pick<Token, 'light'>)[],
  playerId: string,
  height?: number,
): DarkView {
  const walls = blockingWalls(scene.walls, scene.doors);
  const low = walls.some((w) => w[4] !== undefined);
  const seers = tokens.filter(
    (t) => t.sceneId === scene.id && seesThrough(t.ownerPlayerId, playerId),
  );
  if (playerId === GROUP_EYES && !seers.length) return { lights: [], walls, eyes: [], blind: true };
  const eyes = walls.length
    ? seers
        .map((t) => ({ x: Math.round(t.x), y: Math.round(t.y), ...upOf(t, height, low) }))
        .sort((a, b) => a.x - b.x || a.y - b.y)
    : [];
  const lights = [
    ...litCircles(scene, tokens, height, low),
    ...darkvisionCircles(scene, tokens, playerId, height, low),
  ].sort((a, b) => a.x - b.x || a.y - b.y || a.r - b.r);
  return { lights, walls, eyes };
}

/** Kurzer Schlüssel für eingebrannte Dunkelheit (für Bild-URLs), leer wenn nichts eingebrannt wird. */
export function darkKey(scene: Pick<Scene, 'darkness'>, view: DarkView): string {
  if (!isDarkBurned(scene)) return '';
  const s = JSON.stringify(view);
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193);
    h2 = Math.imul(h2 ^ c, 0x5bd1e995) + i;
  }
  return `d${(h1 >>> 0).toString(36)}${(h2 >>> 0).toString(36)}`;
}

/** Sichtlinien reichen wie im Browser über die ganze Karte; nur Wände begrenzen sie. */
export const sightReach = (scene: Pick<Scene, 'mapWidth' | 'mapHeight'>): number =>
  Math.hypot(scene.mapWidth, scene.mapHeight) * 1.05;

/** Sichtbarer Bereich: Kreis, mit Wänden als Polygon darin (`poly` = [x, y, x, y, …]). */
interface SightArea {
  x: number;
  y: number;
  r: number;
  poly: number[] | null;
}

/** Was ein Spieler in eingebrannter Dunkelheit sieht – dieselbe Geometrie wie sein Kartenbild. */
export interface DarkSight {
  lit: SightArea[];
  /** Sichtlinien der eigenen Figuren; null = ohne Wände, alles Beleuchtete ist sichtbar; leer = nichts. */
  seen: SightArea[] | null;
}

export function darkSight(view: DarkView, reach: number): DarkSight {
  if (view.blind) return { lit: [], seen: [] };
  const walled = view.walls.length > 0;
  const lit = view.lights.map((c) => ({
    ...c,
    poly: walled ? visibilityPolygon(c.x, c.y, c.r, wallsFor(view.walls, c)) : null,
  }));
  const seen =
    walled && view.eyes.length
      ? view.eyes.map((e) => ({
          x: e.x,
          y: e.y,
          r: reach,
          poly: visibilityPolygon(e.x, e.y, reach, wallsFor(view.walls, e)),
        }))
      : null;
  return { lit, seen };
}

function polygonEdgeDistance(poly: readonly number[], x: number, y: number): number {
  let best = Infinity;
  const n = poly.length / 2;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const w: Wall = [poly[2 * j]!, poly[2 * j + 1]!, poly[2 * i]!, poly[2 * i + 1]!];
    best = Math.min(best, distanceToSegment(x, y, w));
  }
  return best;
}

function inArea(a: SightArea, x: number, y: number, pad: number): boolean {
  if (Math.hypot(x - a.x, y - a.y) > a.r + pad) return false;
  if (!a.poly) return true;
  return pointInPolygon(a.poly, x, y) || (pad > 0 && polygonEdgeDistance(a.poly, x, y) <= pad);
}

/** Liegt der Punkt in Sichtlinie eigener Figuren (ohne Wände: immer)? */
export function inSightLine(s: DarkSight, x: number, y: number, pad = 0): boolean {
  return !s.seen || s.seen.some((a) => inArea(a, x, y, pad));
}

/** Liegt der Punkt (mit Rand `pad`, z. B. Figurradius) im Licht und in Sichtlinie? */
export function seesInDark(s: DarkSight, x: number, y: number, pad = 0): boolean {
  return s.lit.some((a) => inArea(a, x, y, pad)) && inSightLine(s, x, y, pad);
}

/** Richtungen und Anteile des Wegs zum Rand, an denen der Schein eines Lichts geprüft wird. */
const SHINE_DIRS = 24;
const SHINE_STEPS = [0.3, 0.65, 0.95] as const;

/**
 * Sieht jemand das Licht an diesem Ort oder etwas von dem Boden, den es erhellt (Fackel um die
 * Ecke)? `pad`: Spielraum um die Quelle, falls sie genau auf einer Wand sitzt.
 */
export function seesShine(s: DarkSight, light: { x: number; y: number }, pad = 0): boolean {
  if (inSightLine(s, light.x, light.y, pad)) return true;
  const [x, y] = [Math.round(light.x), Math.round(light.y)];
  return s.lit.some((a) => {
    if (!a.poly || a.x !== x || a.y !== y) return false;
    const corners = a.poly.length / 2;
    const stride = Math.max(1, Math.floor(corners / SHINE_DIRS));
    for (let i = 0; i < corners; i += stride)
      for (const k of SHINE_STEPS)
        if (inSightLine(s, x + (a.poly[2 * i]! - x) * k, y + (a.poly[2 * i + 1]! - y) * k))
          return true;
    return false;
  });
}
