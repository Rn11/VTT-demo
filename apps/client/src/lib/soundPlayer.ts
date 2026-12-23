import { create } from 'zustand';
import type { PlayingLoop } from '@vtt/shared';
import { assetUrl } from './api';
import { useSound } from './audio';
import { fadeDone, fadeValue, type Fade } from './crossfade';
import { audibleLoops } from './sceneAudio';
import { useGame } from './store';

/*
 * Geräusche: einmalige und Schleifen des Klangbretts. Beides lässt sich abbrechen und blendet dann
 * kurz aus; Schleifen blenden auch ein.
 */

/** Dauer, in der ein abgebrochenes Geräusch verklingt. */
export const SOUND_FADE_MS = 1500;
const FADE_STEP_MS = 50;

/** Einmalige Geräusche, die auf diesem Gerät gerade laufen (die SL bricht sie darüber ab). */
export const useRunningSounds = create<{ plays: { id: string; assetId: string }[] }>(() => ({
  plays: [],
}));

/** Ein Audio-Element mit Lautstärke des Geräuschs, eigenem Regler und Blende. */
class Voice {
  readonly el: HTMLAudioElement;
  private fade: Fade;
  private timer: ReturnType<typeof setInterval> | undefined;

  constructor(
    readonly assetId: string,
    private volume: number,
    readonly loop: boolean,
  ) {
    this.el = new Audio(assetUrl(assetId));
    this.el.loop = loop;
    this.fade = { from: loop ? 0 : 1, to: 1, start: performance.now() };
    this.apply();
    if (loop) this.run();
  }

  /** Lautstärke des Geräuschs ändern und den eigenen Regler übernehmen. */
  setVolume(volume = this.volume): void {
    this.volume = volume;
    this.apply();
  }

  fadeOut(): void {
    const now = performance.now();
    this.fade = { from: fadeValue(this.fade, now, SOUND_FADE_MS), to: 0, start: now };
    this.run();
  }

  /** Sofort verstummen und die Datei freigeben. */
  dispose(): void {
    clearInterval(this.timer);
    this.timer = undefined;
    this.el.pause();
    this.el.removeAttribute('src');
  }

  private apply(): void {
    const { enabled, volume } = useSound.getState();
    this.el.muted = !enabled;
    const level = this.volume * volume * fadeValue(this.fade, performance.now(), SOUND_FADE_MS);
    this.el.volume = Math.min(1, level);
  }

  private run(): void {
    clearInterval(this.timer);
    this.timer = setInterval(() => {
      this.apply();
      if (!fadeDone(this.fade, performance.now(), SOUND_FADE_MS)) return;
      clearInterval(this.timer);
      this.timer = undefined;
      if (this.fade.to === 0) this.dispose();
    }, FADE_STEP_MS);
  }
}

const plays = new Map<string, Voice>();
const loops = new Map<string, Voice>();

const publish = (): void =>
  useRunningSounds.setState({ plays: [...plays].map(([id, { assetId }]) => ({ id, assetId })) });

function forget(id: string): void {
  if (plays.delete(id)) publish();
}

function playOnce(): void {
  const { sfx, me } = useGame.getState();
  if (!sfx) return;
  // Ohne „Ton an“ läuft es bei der SL stumm mit, damit sie es trotzdem abbrechen kann.
  if (!useSound.getState().enabled && me?.role !== 'gm') return;
  const { id } = sfx;
  const voice = new Voice(sfx.assetId, sfx.volume, false);
  plays.set(id, voice);
  publish();
  voice.el.addEventListener('ended', () => forget(id));
  voice.el.addEventListener('error', () => forget(id));
  void voice.el.play().catch(() => forget(id));
}

function stopOnce(): void {
  const { sfxStop } = useGame.getState();
  if (!sfxStop) return;
  const ids = sfxStop.id === null ? [...plays.keys()] : [sfxStop.id];
  for (const id of ids) {
    plays.get(id)?.fadeOut();
    forget(id);
  }
}

function syncLoops(): void {
  const wanted: PlayingLoop[] = useSound.getState().enabled ? audibleLoops(useGame.getState()) : [];
  for (const [id, voice] of loops) {
    if (wanted.some((l) => l.id === id && l.assetId === voice.assetId)) continue;
    loops.delete(id);
    voice.fadeOut();
  }
  for (const { id, assetId, volume } of wanted) {
    const voice = loops.get(id) ?? new Voice(assetId, volume, true);
    loops.set(id, voice);
    voice.setVolume(volume);
    if (!voice.el.paused) continue;
    voice.el.play().catch((e: unknown) => {
      // Abbruch durch schnelles Aus- und Einschalten ist keine Sperre des Browsers.
      if (e instanceof DOMException && e.name === 'AbortError') return;
      if (!useSound.getState().blocked) useSound.setState({ blocked: true });
    });
  }
}

/** Beim Betreten des Spieltischs starten; liefert die Aufräumfunktion. */
export function startSoundPlayer(): () => void {
  const unsubGame = useGame.subscribe((s, prev) => {
    if (s.sfx !== prev.sfx) playOnce();
    if (s.sfxStop !== prev.sfxStop) stopOnce();
    if (
      s.loops !== prev.loops ||
      s.viewSceneId !== prev.viewSceneId ||
      s.sceneAudio !== prev.sceneAudio ||
      s.me !== prev.me
    )
      syncLoops();
  });
  const unsubSound = useSound.subscribe(() => {
    for (const voice of plays.values()) voice.setVolume();
    syncLoops();
  });
  syncLoops();
  return () => {
    unsubGame();
    unsubSound();
    for (const voice of [...plays.values(), ...loops.values()]) voice.dispose();
    plays.clear();
    loops.clear();
    publish();
  };
}
