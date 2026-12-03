import type { Condition, Scene, Token } from './types';
import type { SituationSource } from './advantage';
import { DARK_BURN_MIN } from './darkness';
import { blockingWalls, crossesWall, type Wall } from './walls';
import { wallCover } from './cover';
import { FT_TO_M, metersPerCell } from './range';

/**
 * Lichtstufen nach D&D 5e, serverseitig je Punkt ausgewertet: hell, dämmrig (leicht verschleiert),
 * dunkel (stark verschleiert). Gleiche Lichtkreise wie die Karte: helles Licht = Radius in Feldern +
 * halbe Figur, dämmriges reicht doppelt so weit. Wände und geschlossene Türen halten Licht auf.
 */
export type LightLevel = 'bright' | 'dim' | 'dark';

/** Ab dieser Szenen-Dunkelheit ist Unbeleuchtetes dämmrig, ab DARK_BURN_MIN dunkel. */
export const AMBIENT_DIM_MIN = 0.35;

const LEVELS: readonly LightLevel[] = ['dark', 'dim', 'bright'];
const brighter = (a: LightLevel, b: LightLevel): LightLevel =>
  LEVELS.indexOf(a) >= LEVELS.indexOf(b) ? a : b;

export function ambientLight(darkness: number): LightLevel {
  if (darkness >= DARK_BURN_MIN) return 'dark';
  return darkness >= AMBIENT_DIM_MIN ? 'dim' : 'bright';
}

type LightScene = Pick<Scene, 'id' | 'gridSize' | 'darkness' | 'walls' | 'doors'>;
type LightToken = Pick<Token, 'sceneId' | 'x' | 'y' | 'size' | 'light'>;

/** Lichtstufe an einem Punkt (alle Lichter der Szene, auch verdeckte: Physik, keine Anzeige). */
export function lightAt(
  scene: LightScene,
  tokens: readonly LightToken[],
  x: number,
  y: number,
  walls: readonly Wall[] = blockingWalls(scene.walls, scene.doors),
): LightLevel {
  let level = ambientLight(scene.darkness);
  for (const t of tokens) {
    if (level === 'bright') break;
    if (t.sceneId !== scene.id || !(t.light > 0)) continue;
    const bright = t.light * scene.gridSize + (t.size * scene.gridSize) / 2;
    const d = Math.hypot(t.x - x, t.y - y);
    if (d > 2 * bright || crossesWall(t.x, t.y, x, y, walls)) continue;
    level = brighter(level, d <= bright ? 'bright' : 'dim');
  }
  return level;
}

/**
 * Wie gut ein Beobachter ein Ziel wahrnimmt: klar (hell, offen), verschleiert (dämmrig) oder gar
 * nicht (dunkel, Wand, blind, unsichtbar). Dunkelsicht macht in Reichweite Dunkel zu Dämmrig und
 * Dämmrig zu Hell. Drei Viertel Deckung aus Wänden zählt nicht als „klar“.
 */
export type ViewQuality = 'clear' | 'obscured' | 'none';

/** Zustände, mit denen man nichts sieht. */
const BLIND: readonly Condition[] = ['blinded', 'unconscious', 'paralyzed', 'stunned', 'dead'];

type ViewToken = LightToken & Pick<Token, 'darkvision' | 'conditions'>;

/** Dunkelsicht-Reichweite in Kartenpixeln (Mitte zu Mitte, Ränder zählen mit). */
function darkvisionReach(scene: Pick<Scene, 'gridSize'>, o: ViewToken, t: LightToken): number {
  return (o.darkvision + (o.size + t.size) / 2) * scene.gridSize;
}

export function viewOf(
  scene: LightScene,
  tokens: readonly LightToken[],
  observer: ViewToken,
  target: ViewToken,
  walls: readonly Wall[] = blockingWalls(scene.walls, scene.doors),
): ViewQuality {
  if (observer.conditions.some((c) => BLIND.includes(c))) return 'none';
  if (target.conditions.includes('invisible')) return 'none';
  if (crossesWall(observer.x, observer.y, target.x, target.y, walls)) return 'none';
  let level = lightAt(scene, tokens, target.x, target.y, walls);
  const dist = Math.hypot(observer.x - target.x, observer.y - target.y);
  if (observer.darkvision > 0 && dist <= darkvisionReach(scene, observer, target))
    level = level === 'dark' ? 'dim' : 'bright';
  if (level === 'dark') return 'none';
  if (level === 'dim') return 'obscured';
  const cover = wallCover(observer, target, scene.gridSize, walls);
  return cover === 'threeQuarters' || cover === 'total' ? 'obscured' : 'clear';
}

const QUALITY: readonly ViewQuality[] = ['none', 'obscured', 'clear'];

/** Beste Sicht mehrerer Beobachter (z. B. Figuren desselben Bogens) auf mehrere Ziel-Figuren. */
export function bestView(
  scene: LightScene,
  tokens: readonly LightToken[],
  observers: readonly ViewToken[],
  targets: readonly ViewToken[],
): ViewQuality {
  const walls = blockingWalls(scene.walls, scene.doors);
  let best: ViewQuality = 'none';
  for (const o of observers)
    for (const t of targets) {
      const q = viewOf(scene, tokens, o, t, walls);
      if (QUALITY.indexOf(q) > QUALITY.indexOf(best)) best = q;
      if (best === 'clear') return best;
    }
  return best;
}

/** Diese Zustände bringen schon selbst Vorteil/Nachteil – nicht doppelt aus der Sicht zählen. */
const UNSEEN_BY_CONDITION: readonly Condition[] = ['invisible', 'hidden'];

/**
 * Vorteil/Nachteil aus Sicht (D&D 5e): Ziel nicht zu sehen = Nachteil, Angreifer vom Ziel nicht zu
 * sehen = Vorteil. Blind/unsichtbar/versteckt regeln die Zustände bereits.
 */
export function sightAdvantage(
  attackerSees: ViewQuality,
  targetSees: ViewQuality,
  attacker: readonly Condition[],
  target: readonly Condition[],
): SituationSource[] {
  const out: SituationSource[] = [];
  const has = (list: readonly Condition[], of: readonly Condition[]) =>
    list.some((c) => of.includes(c));
  if (attackerSees === 'none' && !has(attacker, BLIND) && !has(target, UNSEEN_BY_CONDITION))
    out.push({ reason: 'unseenTarget', effect: 'disadvantage' });
  if (targetSees === 'none' && !has(target, BLIND) && !has(attacker, UNSEEN_BY_CONDITION))
    out.push({ reason: 'unseenAttacker', effect: 'advantage' });
  return out;
}

/** Dämmriges Licht (leicht verschleiert): Nachteil auf Wahrnehmung, passiv −5. */
export const DIM_PASSIVE_PENALTY = 5;

/**
 * Dunkelsicht in Metern aus einem Sinne-Text („Dunkelsicht 18 m“, „darkvision 60 ft“), sonst 0.
 */
export function darkvisionMeters(senses: string): number {
  const m = /(?:dunkelsicht|darkvision)\s*(\d+(?:[.,]\d+)?)\s*(m|ft\.?|feet|fu(?:ß|ss))?/i.exec(
    senses,
  );
  if (!m) return 0;
  const n = Number(m[1]!.replace(',', '.'));
  const unit = (m[2] ?? 'm').toLowerCase();
  return unit === 'm' ? n : Math.round(n * FT_TO_M * 10) / 10;
}

/** Meter in Felder der Szene (für Token.darkvision). */
export function metersToCells(
  scene: Pick<Scene, 'gridDistance' | 'gridUnit'>,
  meters: number,
): number {
  const per = metersPerCell(scene);
  return per > 0 ? Math.round((meters / per) * 10) / 10 : 0;
}
