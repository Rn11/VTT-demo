import type { Condition, Scene, Token } from './types';
import type { AdvantageSource, SituationSource } from './advantage';
import { DARK_BURN_MIN } from './darkness';
import { blockingWalls, crossesWall, type Wall } from './walls';
import { wallCover } from './cover';
import { distance3d, isAirborne, sightHeight } from './height';
import { FT_TO_M, metersPerCell } from './range';
import { lightBodies } from './lights';
import { darkZoneBetween, inDarkZone } from './magicDarkness';
import { obscuredBetween, obscurers } from './obscure';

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

type LightScene = Pick<Scene, 'id' | 'gridSize' | 'darkness' | 'walls' | 'doors'> &
  Partial<Pick<Scene, 'darkZones' | 'lights' | 'areas'>>;
type LightToken = Pick<Token, 'sceneId' | 'x' | 'y' | 'size' | 'light' | 'elevation'>;

/**
 * Lichtstufe an einem Punkt (alle Lichter der Szene, auch verdeckte: Physik, keine Anzeige).
 * In magischer Dunkelheit immer dunkel; Lichtquellen darin leuchten nicht. `elevation`: Höhe des
 * Punkts in Feldern (Licht reicht als Kugel).
 */
export function lightAt(
  scene: LightScene,
  tokens: readonly LightToken[],
  x: number,
  y: number,
  walls: readonly Wall[] = blockingWalls(scene.walls, scene.doors),
  elevation = 0,
): LightLevel {
  if (inDarkZone(scene, x, y)) return 'dark';
  let level = ambientLight(scene.darkness);
  for (const t of [...tokens, ...lightBodies(scene)]) {
    if (level === 'bright') break;
    if (t.sceneId !== scene.id || !(t.light > 0) || inDarkZone(scene, t.x, t.y)) continue;
    const bright = t.light * scene.gridSize + (t.size * scene.gridSize) / 2;
    const d = distance3d(t, { x, y, elevation }, scene.gridSize);
    if (d > 2 * bright) continue;
    if (crossesWall(t.x, t.y, x, y, walls, sightHeight(t, { elevation }))) continue;
    level = brighter(level, d <= bright ? 'bright' : 'dim');
  }
  return level;
}

/**
 * Wie gut ein Beobachter ein Ziel wahrnimmt: klar (hell, offen), verschleiert (dämmrig) oder gar
 * nicht (dunkel, Wand, blind, unsichtbar). Dunkelsicht macht in Reichweite Dunkel zu Dämmrig und
 * Dämmrig zu Hell. Drei Viertel Deckung aus Wänden zählt nicht als „klar“.
 *
 * Besondere Sinne (je Reichweite in Feldern, Ränder zählen mit; Wände halten alles auf):
 * - Blindsicht und Erschütterungssinn nehmen ohne Augen wahr: Licht, „blind“ und „unsichtbar“
 *   zählen nicht. Erschütterungssinn spürt nur Ziele am Boden (nicht „fliegend“).
 * - Wahre Sicht sieht Unsichtbares und in jeder Dunkelheit wie bei hellem Licht.
 * - Magische Dunkelheit (Ziel oder Beobachter darin, Linie hindurch): Augen und Dunkelsicht sehen
 *   nichts, nur die Sinne oben.
 * - Undurchsichtige Zauberflächen (Nebelwolke): ebenso, dort hilft auch Wahre Sicht nicht.
 */
export type ViewQuality = 'clear' | 'obscured' | 'none';

/** Zustände, mit denen man nichts sieht. */
const BLIND: readonly Condition[] = ['blinded', 'unconscious', 'paralyzed', 'stunned', 'dead'];
/** Ohne Bewusstsein nimmt man auch mit Blindsicht nichts wahr. */
const UNAWARE: readonly Condition[] = ['unconscious', 'paralyzed', 'stunned', 'dead'];

/** Besondere Sinne einer Figur (Rasterfelder). */
export type Sense = 'darkvision' | 'blindsight' | 'tremorsense' | 'truesight';
export const SENSES: readonly Sense[] = ['darkvision', 'blindsight', 'tremorsense', 'truesight'];

/** Neue Sinne optional: ältere Aufrufer kennen nur Dunkelsicht. */
type ViewToken = LightToken &
  Pick<Token, 'darkvision' | 'conditions'> &
  Partial<Pick<Token, 'blindsight' | 'tremorsense' | 'truesight'>>;

/** Fliegt die Figur? Dann spürt Erschütterungssinn sie nicht. */
export const isFlying = (t: { conditions: readonly Condition[]; elevation?: number }): boolean =>
  t.conditions.includes('flying') || isAirborne(t);

/** Reicht der Sinn des Beobachters bis zum Ziel? (Mitte zu Mitte samt Höhe, Ränder zählen mit.) */
function senseReaches(
  scene: Pick<Scene, 'gridSize'>,
  o: ViewToken,
  t: LightToken,
  sense: Sense,
): boolean {
  const cells = o[sense] ?? 0;
  if (!(cells > 0)) return false;
  return distance3d(o, t, scene.gridSize) <= (cells + (o.size + t.size) / 2) * scene.gridSize;
}

function coverQuality(
  scene: LightScene,
  o: ViewToken,
  t: ViewToken,
  walls: readonly Wall[],
): ViewQuality {
  const cover = wallCover(o, t, scene.gridSize, walls);
  return cover === 'threeQuarters' || cover === 'total' ? 'obscured' : 'clear';
}

export function viewOf(
  scene: LightScene,
  tokens: readonly LightToken[],
  observer: ViewToken,
  target: ViewToken,
  walls: readonly Wall[] = blockingWalls(scene.walls, scene.doors),
): ViewQuality {
  if (observer.conditions.some((c) => UNAWARE.includes(c))) return 'none';
  const height = sightHeight(observer, target);
  if (crossesWall(observer.x, observer.y, target.x, target.y, walls, height)) return 'none';
  const reaches = (s: Sense) => senseReaches(scene, observer, target, s);
  if (reaches('blindsight') || (reaches('tremorsense') && !isFlying(target)))
    return coverQuality(scene, observer, target, walls);
  if (observer.conditions.includes('blinded')) return 'none';
  const truesight = reaches('truesight');
  if (target.conditions.includes('invisible') && !truesight) return 'none';
  if (!truesight && darkZoneBetween(scene, observer.x, observer.y, target.x, target.y))
    return 'none';
  if (obscuredBetween(obscurers(scene), observer, target, scene.gridSize)) return 'none';
  let level: LightLevel = truesight
    ? 'bright'
    : lightAt(scene, tokens, target.x, target.y, walls, target.elevation);
  if (reaches('darkvision')) level = level === 'dark' ? 'dim' : 'bright';
  if (level === 'dark') return 'none';
  if (level === 'dim') return 'obscured';
  return coverQuality(scene, observer, target, walls);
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

/**
 * „Blind“ und „unsichtbar“ wirken nur, solange die Gegenseite wirklich nichts wahrnimmt: Blindsicht,
 * Erschütterungssinn bzw. Wahre Sicht in Reichweite heben ihren Vorteil/Nachteil auf.
 */
export function perceivedConditions(
  sources: readonly AdvantageSource[],
  attackerSees: ViewQuality,
  targetSees: ViewQuality,
): AdvantageSource[] {
  const lifted = (s: AdvantageSource): boolean => {
    if (!('condition' in s)) return false;
    const blindedSide = s.condition === 'blinded' ? s.side : null;
    const invisibleSide = s.condition === 'invisible' ? s.side : null;
    // Der Angreifer nimmt das Ziel wahr: eigene Blindheit und Unsichtbarkeit des Ziels zählen nicht.
    if (attackerSees !== 'none' && (blindedSide === 'attacker' || invisibleSide === 'target'))
      return true;
    // Das Ziel nimmt den Angreifer wahr: umgekehrt.
    return targetSees !== 'none' && (blindedSide === 'target' || invisibleSide === 'attacker');
  };
  return sources.filter((s) => !lifted(s));
}

/** Dämmriges Licht (leicht verschleiert): Nachteil auf Wahrnehmung, passiv −5. */
export const DIM_PASSIVE_PENALTY = 5;

/** Namen der Sinne in Bögen und Kompendium (deutsch und englisch). */
const SENSE_NAMES: Record<Sense, string> = {
  darkvision: 'dunkelsicht|darkvision',
  blindsight: 'blindsicht|blindsight',
  tremorsense: 'erschütterungssinn|erschuetterungssinn|tremorsense',
  truesight: 'wahre\\s*sicht|wahrer\\s*blick|wahrsicht|truesight',
};

/** Reichweite eines Sinns in Metern aus einem Sinne-Text („Blindsicht 9 m“, „truesight 120 ft“), sonst 0. */
export function senseMeters(senses: string, sense: Sense): number {
  const re = new RegExp(
    `(?:${SENSE_NAMES[sense]})\\s*(\\d+(?:[.,]\\d+)?)\\s*(m|ft\\.?|feet|fu(?:ß|ss))?`,
    'i',
  );
  const m = re.exec(senses);
  if (!m) return 0;
  const n = Number(m[1]!.replace(',', '.'));
  const unit = (m[2] ?? 'm').toLowerCase();
  return unit === 'm' ? n : Math.round(n * FT_TO_M * 10) / 10;
}

/** Dunkelsicht in Metern aus einem Sinne-Text („Dunkelsicht 18 m“, „darkvision 60 ft“), sonst 0. */
export const darkvisionMeters = (senses: string): number => senseMeters(senses, 'darkvision');

/** Meter in Felder der Szene (für Token.darkvision). */
export function metersToCells(
  scene: Pick<Scene, 'gridDistance' | 'gridUnit'>,
  meters: number,
): number {
  const per = metersPerCell(scene);
  return per > 0 ? Math.round((meters / per) * 10) / 10 : 0;
}
