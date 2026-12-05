import { create } from 'zustand';
import { AUDIO_CHANNELS, type AudioChannel, type AudioChannelName } from '@vtt/shared';
import { assetUrl } from './api';
import { send } from './socket';
import { useGame } from './store';
import { startRegionSound } from './regionSound';

/*
 * Spielt die Musik synchron zum Server. Browser erlauben Ton erst nach einem Klick,
 * deshalb gibt es den Schalter "Ton an".
 */

const VOLUME_KEY = 'vtt.volume';

function loadVolume(): number {
  try {
    const v = Number(localStorage.getItem(VOLUME_KEY));
    return Number.isFinite(v) && localStorage.getItem(VOLUME_KEY) !== null
      ? Math.min(1, Math.max(0, v))
      : 0.8;
  } catch {
    return 0.8;
  }
}

interface SoundState {
  enabled: boolean;
  volume: number;
  blocked: boolean;
  enable(): void;
  setVolume(v: number): void;
}

export const useSound = create<SoundState>((set) => ({
  enabled: false,
  volume: loadVolume(),
  blocked: false,
  enable() {
    set({ enabled: true, blocked: false });
    // Ein leerer Abspielversuch im Klick-Ereignis schaltet Audio für die Seite frei.
    for (const p of Object.values(players)) {
      p.el.muted = true;
      void p.el
        .play()
        .catch(() => undefined)
        .finally(() => {
          p.el.muted = false;
          sync();
        });
    }
  },
  setVolume(volume) {
    try {
      localStorage.setItem(VOLUME_KEY, String(volume));
    } catch {
      /* egal */
    }
    set({ volume });
  },
}));

/** Ein Audio-Element pro Spur; Musik und Ambiente laufen gleichzeitig. */
class ChannelPlayer {
  readonly el = new Audio();
  private currentAsset: string | null = null;
  private ch: AudioChannel | null = null;

  constructor(private readonly name: AudioChannelName) {
    this.el.preload = 'auto';
    this.el.addEventListener('loadedmetadata', sync);
    this.el.addEventListener('ended', () => this.onEnded());
  }

  /** Playlist: Spielleitung meldet das Ende, Server schaltet weiter (für alle gleich). */
  private onEnded(): void {
    const ch = this.ch;
    if (!ch || ch.playlist.length === 0 || useGame.getState().me?.role !== 'gm') return;
    send({ type: 'audio.next', channel: this.name, from: ch.index });
  }

  private targetPosition(ch: AudioChannel, repeat: boolean): number {
    const now = Date.now() + useGame.getState().serverOffset;
    let pos = ch.playing ? ch.position + (now - ch.anchor) / 1000 : ch.position;
    const d = this.el.duration;
    if (Number.isFinite(d) && d > 0) pos = repeat ? pos % d : Math.min(pos, d);
    return Math.max(0, pos);
  }

  stop(): void {
    this.el.pause();
    this.currentAsset = null;
    this.el.removeAttribute('src');
  }

  sync(ch: AudioChannel | undefined, enabled: boolean, volume: number): void {
    this.ch = ch ?? null;
    if (!ch || !ch.assetId) {
      this.stop();
      return;
    }
    const el = this.el;
    if (this.currentAsset !== ch.assetId) {
      this.currentAsset = ch.assetId;
      el.src = assetUrl(ch.assetId);
    }
    const repeat = ch.loop && ch.playlist.length === 0;
    el.loop = repeat;
    el.volume = Math.min(1, ch.volume * volume);
    if (!ch.playing || !enabled) {
      el.pause();
      if (!ch.playing && el.readyState > 0) el.currentTime = this.targetPosition(ch, repeat);
      return;
    }
    const pos = this.targetPosition(ch, repeat);
    const d = el.duration;
    if (!repeat && Number.isFinite(d) && pos >= d) {
      el.pause();
      return;
    }
    if (el.readyState > 0 && Math.abs(el.currentTime - pos) > 0.75) el.currentTime = pos;
    if (el.paused) el.play().catch(() => useSound.setState({ blocked: true }));
  }
}

const players: Record<AudioChannelName, ChannelPlayer> = {
  music: new ChannelPlayer('music'),
  ambience: new ChannelPlayer('ambience'),
};

function sync(): void {
  const a = useGame.getState().audio;
  const { enabled, volume } = useSound.getState();
  for (const name of AUDIO_CHANNELS) players[name].sync(a?.[name], enabled, volume);
}

let lastSfx = 0;
function playSfx(): void {
  const s = useGame.getState().sfx;
  if (!s || s.n === lastSfx) return;
  lastSfx = s.n;
  const { enabled, volume } = useSound.getState();
  if (!enabled) return;
  const fx = new Audio(assetUrl(s.assetId));
  fx.volume = Math.min(1, s.volume * volume);
  void fx.play().catch(() => undefined);
}

let started = false;
/** Einmal beim Betreten des Spieltischs aufrufen. */
export function startAudio(): () => void {
  if (started) return () => undefined;
  started = true;
  const unsubGame = useGame.subscribe((s, prev) => {
    if (s.audio !== prev.audio) sync();
    if (s.sfx !== prev.sfx) playSfx();
  });
  const unsubSound = useSound.subscribe(sync);
  const stopZones = startRegionSound();
  sync();
  return () => {
    unsubGame();
    unsubSound();
    stopZones();
    for (const p of Object.values(players)) p.stop();
    started = false;
  };
}
