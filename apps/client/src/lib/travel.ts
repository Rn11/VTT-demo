import type { Scene, Terrain, Token } from '@vtt/shared';
import { create } from 'zustand';
import type { GameState } from './store';

type Point = { x: number; y: number };

interface TravelTool {
  /** Reise-Feld der Werkzeugleiste offen: Gelände über der Karte zeigen. */
  open: boolean;
  /** Gelände, das der Pinsel malt; null = wieder das übliche der Karte. */
  paint: Terrain | null;
  /** Angeklicktes Reiseziel. */
  target: (Point & { sceneId: string }) | null;
  set(patch: Partial<Pick<TravelTool, 'open' | 'paint' | 'target'>>): void;
}

/** Reise-Werkzeug der SL (nur im Browser). */
export const useTravelTool = create<TravelTool>((set) => ({
  open: false,
  paint: 'forest',
  target: null,
  set: (patch) => set(patch),
}));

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
