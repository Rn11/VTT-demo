import type { Door, Scene } from '@vtt/shared';
import { shakeable, shakerFor } from './endings';
import { rideOptions } from './carry';
import { menuActions, menuTargets, type MapMenu } from './mapMenu';
import { liveThings, type Picks, type ThingRef } from './mapThings';
import { allowed } from './rights';
import type { GameState } from './store';
import { hasCopied } from './tokenClipboard';

interface Pressed {
  tokenId: string | null;
  /** Auswahl vor dem Drücken. */
  selected: readonly string[];
  picks?: Picks | null;
  thing?: ThingRef | null;
  door?: Door | null;
}

/** Einträge des Kontextmenüs für das Gedrückte, auf der Karte wie bei Gruppen ohne Karte. */
export function menuFor(
  s: GameState,
  scene: Scene,
  { selected, picks = null, thing = null, door = null, ...pressed }: Pressed,
): Pick<MapMenu, 'tokenId' | 'before' | 'picked' | 'targets' | 'actions' | 'ride'> {
  const isGm = s.me?.role === 'gm';
  // Während des Drückens gelöschte Figuren fallen weg.
  const token = pressed.tokenId ? s.tokens[pressed.tokenId] : undefined;
  const tokenId = token?.id ?? null;
  const before = selected.filter((id) => s.tokens[id]);
  const picked = liveThings(picks, scene);
  const targets = menuTargets(tokenId, thing, before, picked);
  const props = scene.props.filter((p) => targets.props.includes(p.id));
  const lights = scene.lights.filter((l) => targets.lights.includes(l.id));
  const ride = rideOptions(s, tokenId, before);
  const actions = menuActions({
    tokenId,
    before,
    thing,
    door,
    picked,
    isGm,
    hasCopied: hasCopied(),
    mayPing: !scene.zones && allowed(s, 'ping'),
    // Spieler bekommen weitere Bilder nur bei eigenen Figuren mitgeschickt.
    hasLooks: !!token?.looks,
    hasConditions: !!token && token.conditions.length > 0,
    mayShake: shakeable(s, token) && !!shakerFor(token),
    mayIntroduce: !!token && !token.ownerPlayerId && token.name.trim() !== '',
    allHidden: targets.tokens.every((id) => s.tokens[id]!.hidden) && props.every((p) => !p.visible),
    allLocked: targets.tokens.every((id) => s.tokens[id]!.locked) && props.every((p) => p.locked),
    lit: lights.length ? lights.some((l) => l.on) : null,
    ride,
    hasClouds: !!scene.areas?.some((a) => a.air === 'cloud'),
  });
  return { tokenId, before, picked, targets, actions, ride };
}
