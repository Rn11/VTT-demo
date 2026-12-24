import {
  TRAVEL_MAX_STOPS,
  cellAt,
  cellKey,
  cellSpec,
  MEALS_MAX_DAYS,
  canEat,
  marchProblem,
  marchedSince,
  planMarch,
  partyMembers,
  planTravel,
  ridersOf,
  serveMeals,
  timeParts,
  travelDays,
  travelOf,
  unpaidDays,
  type Character,
  type MarchPlan,
  type PartyStash,
  type Scene,
  type Terrain,
  type Token,
  type TravelLeg,
} from '@vtt/shared';
import { create } from 'zustand';
import type { GameState } from './store';
import { sheetSitsOut } from './standIn';

type Point = { x: number; y: number };

interface TravelTool {
  /** Reise-Feld der Werkzeugleiste offen: Gelände über der Karte zeigen. */
  open: boolean;
  /** Gelände, das der Pinsel malt; null = wieder das übliche der Karte. */
  paint: Terrain | null;
  /** Angeklickte Ziele in Reihenfolge; das letzte ist das Ende der Reise. */
  route: { sceneId: string; stops: Point[] } | null;
  set(patch: Partial<Pick<TravelTool, 'open' | 'paint' | 'route'>>): void;
}

/** Reise-Werkzeug der SL (nur im Browser). */
export const useTravelTool = create<TravelTool>((set) => ({
  open: false,
  paint: 'forest',
  route: null,
  set: (patch) => set(patch),
}));

/** Ziele dieser Szene. */
export const stopsOn = (route: TravelTool['route'], scene: Pick<Scene, 'id'>): Point[] =>
  route?.sceneId === scene.id ? route.stops : [];

/** Feld angeklickt: neues Ziel hinten anhängen; das letzte noch einmal angeklickt nimmt es weg. */
export function pickStop(scene: Scene, p: Point): void {
  const { route, set } = useTravelTool.getState();
  const stops = stopsOn(route, scene);
  const spec = cellSpec(scene);
  const last = stops.at(-1);
  if (last && cellKey(cellAt(last, spec)) === cellKey(cellAt(p, spec))) return dropStop(scene);
  if (stops.length >= TRAVEL_MAX_STOPS) return;
  set({ route: { sceneId: scene.id, stops: [...stops, { x: p.x, y: p.y }] } });
}

export function dropStop(scene: Pick<Scene, 'id'>): void {
  const { route, set } = useTravelTool.getState();
  const stops = stopsOn(route, scene).slice(0, -1);
  set({ route: stops.length ? { sceneId: scene.id, stops } : null });
}

/** Farben der Gelände auf der Karte und in der Auswahl. */
export const TERRAIN_COLORS: Record<Terrain, string> = {
  plain: '#b7c96a',
  road: '#d9b27c',
  forest: '#2f7d3b',
  hills: '#a9773a',
  mountains: '#8d8f99',
  swamp: '#5b5f2a',
  desert: '#ecd06f',
  water: '#3f7fc4',
};

type View = Pick<GameState, 'tokens' | 'characters' | 'selectedTokenIds'>;

/** Wer reist: die ausgewählten Figuren der Szene, sonst alle sichtbaren Figuren der Spieler. */
export function travelGroup(s: View, scene: Pick<Scene, 'id'>): Token[] {
  const here = Object.values(s.tokens).filter((t) => t.sceneId === scene.id);
  const picked = s.selectedTokenIds.flatMap((id) => here.filter((t) => t.id === id));
  if (picked.length) return picked;
  const ofPlayer = (t: Token) =>
    t.ownerPlayerId !== null ||
    (t.characterId !== null && !!s.characters[t.characterId]?.ownerPlayerId);
  return here.filter((t) => !t.hidden && ofPlayer(t));
}

/** Bogen einer Figur: der verknüpfte, sonst der einzige ihres Spielers (wie auf dem Server). */
function sheetFor(t: Token, characters: GameState['characters']): Character | null {
  if (t.characterId) return characters[t.characterId] ?? null;
  if (!t.ownerPlayerId) return null;
  const own = Object.values(characters).filter(
    (c) => c.ownerPlayerId === t.ownerPlayerId && !c.companionOf,
  );
  return own.length === 1 ? own[0]! : null;
}

export interface TravelPreview {
  legs: TravelLeg[];
  plan: MarchPlan;
  problem: ReturnType<typeof marchProblem>;
  /** Wer unterwegs hungert: Name und fehlende Tage. */
  hungry: { name: string; days: number }[];
}

/** Vorschau der Reise ohne Zwischenfälle. */
export function previewTravel(
  s: Pick<GameState, 'tokens' | 'characters' | 'scenes' | 'players'> & {
    stash: PartyStash['items'];
    /** Tageswechsel verbraucht Vorräte. */
    meals: boolean;
  },
  scene: Scene,
  group: readonly Token[],
  stops: readonly Point[],
  now: number,
): TravelPreview | null {
  const [lead] = group;
  if (!lead || stops.length === 0) return null;
  const travel = travelOf(scene);
  const legs = planTravel(scene, lead, stops);
  if (legs.length === 0) return null;
  const tokens = Object.values(s.tokens);
  const party = [...new Set(group.flatMap((t) => [t, ...ridersOf(tokens, t)]))];
  const ids = party.map((t) => sheetFor(t, s.characters)?.id ?? t.id);
  const maps = Object.values(s.scenes).map(travelOf);
  const plan = planMarch(travel, legs, marchedSince(maps, ids, now));
  const { from, to } = travelDays(now, plan.seconds);
  const eaters = new Map(
    party.flatMap((t) => {
      const c = travel.supplies || s.meals ? sheetFor(t, s.characters) : null;
      return c && canEat(c) ? [[c.id, c] as const] : [];
    }),
  );
  // Wer daheim bleibt, isst beim Tageswechsel aus demselben Gruppeninventar mit.
  const night = timeParts(now + plan.seconds).day - 1;
  const home =
    s.meals && night - from + 1 <= MEALS_MAX_DAYS
      ? partyMembers(Object.values(s.characters)).filter(
          (c) => !eaters.has(c.id) && canEat(c) && !sheetSitsOut(s, c),
        )
      : [];
  const diner = (c: Character, until: number) => ({
    id: c.id,
    items: c.items,
    days: unpaidDays(c.values, from, until),
  });
  const diners = [
    ...[...eaters.values()].map((c) => diner(c, to)),
    ...home.map((c) => diner(c, night)),
  ];
  // Jagdglück zählt hier nicht mit.
  const hungry = serveMeals(diners, s.stash, 0, () => '')
    .diners.map((d) => ({ name: s.characters[d.id]?.name ?? '', days: d.missing }))
    .filter((x) => x.days > 0);
  return { legs, plan, problem: marchProblem(travel, legs, plan), hungry };
}

/** Hungernde nach fehlenden Tagen, die längste Lücke zuerst. */
export function hungryByDays(hungry: TravelPreview['hungry']): { days: number; names: string[] }[] {
  const days = [...new Set(hungry.map((x) => x.days))].sort((a, b) => b - a);
  return days.map((n) => ({
    days: n,
    names: hungry.filter((x) => x.days === n).map((x) => x.name),
  }));
}
