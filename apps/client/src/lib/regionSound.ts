import { inRegion, isActive, seesThrough, type Region, type Token } from '@vtt/shared';
import { assetUrl } from './api';
import { useSound } from './audio';
import { useGame, type GameState } from './store';

/**
 * Ton-Zonen: Steht eine eigene Figur (SL: eine ausgewählte) in einer Region mit Ton,
 * läuft deren Audio-Datei in Schleife, nur auf diesem Gerät. Weiches Ein- und Ausblenden.
 */

const FADE_MS = 600;
const FADE_STEP_MS = 50;

interface Zone {
  el: HTMLAudioElement;
  assetId: string;
  target: number;
  timer: ReturnType<typeof setInterval> | undefined;
}

const zones = new Map<string, Zone>();

/** Figuren, deren Standort für diesen Teilnehmer zählt. */
function listeners(s: GameState, sceneId: string): Token[] {
  const tokens = Object.values(s.tokens).filter((t) => t.sceneId === sceneId);
  if (s.me?.role === 'gm') return tokens.filter((t) => s.selectedTokenIds.includes(t.id));
  return tokens.filter((t) => seesThrough(t.ownerPlayerId, s.me?.playerId ?? ''));
}

/** Ton-Zonen, in denen gerade eine zählende Figur steht. */
export function audibleRegions(s: GameState): Region[] {
  const sceneId = s.me?.role === 'gm' ? s.viewSceneId : s.adventure?.activeSceneId;
  const scene = sceneId ? s.scenes[sceneId] : undefined;
  if (!scene) return [];
  const who = listeners(s, scene.id);
  return (scene.regions ?? []).filter(
    (r) =>
      r.effect === 'sound' && isActive(r) && r.soundId && who.some((t) => inRegion(r, t.x, t.y)),
  );
}

function fadeTo(z: Zone, target: number, then?: () => void): void {
  clearInterval(z.timer);
  z.target = target;
  const step = Math.max(0.01, FADE_STEP_MS / FADE_MS);
  z.timer = setInterval(() => {
    const v = z.el.volume;
    const next = v < target ? Math.min(target, v + step) : Math.max(target, v - step);
    z.el.volume = next;
    if (next === target) {
      clearInterval(z.timer);
      z.timer = undefined;
      then?.();
    }
  }, FADE_STEP_MS);
}

function stopZone(id: string, z: Zone): void {
  zones.delete(id);
  fadeTo(z, 0, () => {
    z.el.pause();
    z.el.removeAttribute('src');
  });
}

function sync(): void {
  const { enabled, volume } = useSound.getState();
  const wanted = enabled ? audibleRegions(useGame.getState()) : [];
  const ids = new Set(wanted.map((r) => r.id));
  for (const [id, z] of zones) {
    const r = wanted.find((x) => x.id === id);
    if (!ids.has(id) || r?.soundId !== z.assetId) stopZone(id, z);
  }
  for (const r of wanted) {
    const level = Math.min(1, r.volume * volume);
    const known = zones.get(r.id);
    if (known) {
      // Nach blockiertem Autoplay (erst „Ton an“) neu starten.
      if (known.el.paused) void known.el.play().catch(() => useSound.setState({ blocked: true }));
      if (known.target !== level) fadeTo(known, level);
      continue;
    }
    const el = new Audio(assetUrl(r.soundId!));
    el.loop = true;
    el.volume = 0;
    const z: Zone = { el, assetId: r.soundId!, target: 0, timer: undefined };
    zones.set(r.id, z);
    void el.play().catch(() => useSound.setState({ blocked: true }));
    fadeTo(z, level);
  }
}

/** Beim Betreten des Spieltischs starten; liefert die Aufräumfunktion. */
export function startRegionSound(): () => void {
  const unsubGame = useGame.subscribe((s, prev) => {
    if (
      s.tokens !== prev.tokens ||
      s.scenes !== prev.scenes ||
      s.selectedTokenIds !== prev.selectedTokenIds ||
      s.viewSceneId !== prev.viewSceneId ||
      s.adventure !== prev.adventure
    )
      sync();
  });
  const unsubSound = useSound.subscribe(sync);
  sync();
  return () => {
    unsubGame();
    unsubSound();
    for (const [id, z] of zones) {
      clearInterval(z.timer);
      z.el.pause();
      zones.delete(id);
    }
  };
}
