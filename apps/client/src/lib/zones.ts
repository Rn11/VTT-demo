import {
  ZONE_GRID,
  gapBetween,
  isMapless,
  playerMoves,
  zoneOf,
  zoneSpot,
  type Scene,
  type SceneZone,
  type Token,
  type ZoneInput,
} from '@vtt/shared';
import { create } from 'zustand';
import { t } from '../i18n';
import { ownTokens } from './ownTokens';
import { actorId, watching } from './rights';
import { send } from './socket';
import { shownSceneId, useGame, type GameState } from './store';
import { rememberMove } from './undoMove';

/*
 * Szene ohne Karte im Browser: wer in welcher Gruppe steht, wer wohin darf. Der Server rückt jede
 * Figur auf die Stelle ihrer Gruppe; hier wird nur sortiert und gezeigt.
 */

type Point = { x: number; y: number };
type BoardState = Pick<
  GameState,
  'me' | 'adventure' | 'tokens' | 'characters' | 'combat' | 'selectedTokenId' | 'selectedTokenIds'
>;

/** Gezeigte Szene, wenn sie keine Karte hat. */
export function boardScene(s: GameState): Scene | null {
  const scene = s.scenes[shownSceneId(s) ?? ''];
  return scene && isMapless(scene) ? scene : null;
}

/** Hat die gezeigte Szene keine Karte? */
export const useMapless = (): boolean => useGame((s) => boardScene(s) !== null);

export interface BoardGroup {
  zone: SceneZone;
  tokens: Token[];
}

const byName = (a: Token, b: Token): number =>
  Number(!a.ownerPlayerId) - Number(!b.ownerPlayerId) ||
  a.name.localeCompare(b.name, undefined, { numeric: true }) ||
  a.id.localeCompare(b.id);

/** Figuren je Gruppe (Spielerfiguren zuerst); `apart`: eigene Figur in einer Gruppe, die man nicht kennt. */
export function boardGroups(
  scene: Pick<Scene, 'id' | 'zones'>,
  tokens: Readonly<Record<string, Token>>,
): { groups: BoardGroup[]; apart: Token[] } {
  const zones = scene.zones ?? [];
  const here = Object.values(tokens)
    .filter((x) => x.sceneId === scene.id)
    .sort(byName);
  const at = new Map(here.map((x) => [x.id, zoneOf(zones, x)?.id]));
  return {
    groups: zones.map((zone) => ({ zone, tokens: here.filter((x) => at.get(x.id) === zone.id) })),
    apart: here.filter((x) => at.get(x.id) === undefined),
  };
}

/** Darf der Betrachter die Figur verschieben? Wie auf der Karte; der Server prüft es selbst. */
export function mayMove(s: Pick<BoardState, 'me' | 'adventure' | 'tokens'>, tok: Token): boolean {
  if (tok.locked || !s.me || watching(s.me)) return false;
  if (s.me.role === 'gm') return true;
  const me = actorId(s.me);
  return (
    !s.adventure?.paused &&
    !!me &&
    playerMoves(tok, me, ZONE_GRID.gridSize, () => Object.values(s.tokens))
  );
}

/** Wen „Hierher“ verschiebt: die Auswahl, bei Spielern ohne eigene Auswahl ihre einzige Figur. */
export function movers(s: BoardState, sceneId: string): Token[] {
  const free = (list: readonly (Token | undefined)[]) =>
    list.filter((x): x is Token => x?.sceneId === sceneId && mayMove(s, x));
  const picked = free(s.selectedTokenIds.map((id) => s.tokens[id]));
  if (picked.length || s.me?.role === 'gm') return picked;
  const own = free(ownTokens(s, sceneId));
  return own.length === 1 ? own : [];
}

/** Von wo aus Abstände gelten: die gewählte eigene Figur, bei Spielern sonst ihre wichtigste. */
export function measuredFrom(s: BoardState, sceneId: string): Token | null {
  const picked = s.tokens[s.selectedTokenId ?? ''];
  if (s.me?.role === 'gm') return picked?.sceneId === sceneId ? picked : null;
  return ownTokens(s, sceneId)[0] ?? null;
}

const meters = (cells: number): string =>
  `${String(cells * ZONE_GRID.gridDistance).replace('.', t('decimalMark'))} ${ZONE_GRID.gridUnit}`;

/** Abstand zweier Stellen der Reihe, etwa „nah · 9 m“; dieselbe Stelle: „hier“. */
export function gapLabel(a: number, b: number): string {
  const cells = Math.abs(a - b);
  return cells < 1 ? t('zoneHere') : `${t(`zoneGap_${gapBetween(a, b)}`)} · ${meters(cells)}`;
}

/** Figuren in eine Gruppe schicken (wer dort schon steht, bleibt). */
export function moveToZone(tokens: readonly Token[], zone: SceneZone): boolean {
  const spot = zoneSpot(zone);
  const moves = tokens.filter((x) => x.x !== spot.x).map(({ id }) => ({ id, ...spot }));
  if (!moves.length) return false;
  rememberMove(moves.map((m) => m.id));
  return moves.length === 1
    ? send({ type: 'token.move', ...moves[0]! })
    : send({ type: 'token.moveMany', moves });
}

/** Gruppen speichern; der Server rechnet die Stellen neu. */
export const saveZones = (sceneId: string, zones: readonly ZoneInput[]): boolean =>
  send({ type: 'zones.save', sceneId, zones: [...zones] });

/** Gespeicherte Gruppen als Eingabe. */
export const zoneInputs = (zones: readonly SceneZone[]): ZoneInput[] =>
  zones.map(({ id, name, gap = 'near', hidden }) => ({
    id,
    name,
    gap,
    ...(hidden ? { hidden } : {}),
  }));

/** Drei Gruppen für den Anfang. */
export const starterZones = (): ZoneInput[] => [
  { name: t('zoneStart_1'), gap: 'near' },
  { name: t('zoneStart_2'), gap: 'near' },
  { name: t('zoneStart_3'), gap: 'near' },
];

/** Gruppe, in der neue Figuren ankommen (nur SL, nur dieses Fenster). */
export const useArrival = create<{ zoneId: string | null; set(zoneId: string): void }>((set) => ({
  zoneId: null,
  set: (zoneId) => set({ zoneId }),
}));

export const arrivalZone = (scene: Pick<Scene, 'zones'>, zoneId: string | null) =>
  scene.zones?.find((z) => z.id === zoneId) ?? scene.zones?.[0];

/** Stelle für neue Figuren; null = die gezeigte Szene hat eine Karte. */
export function boardCenter(): Point | null {
  const scene = boardScene(useGame.getState());
  const zone = scene && arrivalZone(scene, useArrival.getState().zoneId);
  return zone ? zoneSpot(zone) : null;
}

const under = (px: number, py: number, what: string): HTMLElement | null => {
  const el = document.elementFromPoint(px, py)?.closest<HTMLElement>(what);
  return el?.closest('.zone-board') ? el : null;
};

/** Gruppe unter einem Seitenpunkt, sonst die für neue Figuren; null = keine Szene ohne Karte. */
export function boardPointAt(px: number, py: number): Point | null {
  const scene = boardScene(useGame.getState());
  const id = scene && under(px, py, '[data-zone]')?.dataset.zone;
  const zone = scene?.zones?.find((z) => z.id === id);
  return zone ? zoneSpot(zone) : boardCenter();
}

/** Figur unter einem Seitenpunkt. */
export const boardTokenAt = (px: number, py: number): string | null =>
  under(px, py, '[data-token]')?.dataset.token ?? null;
