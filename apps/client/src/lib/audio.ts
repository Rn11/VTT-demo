import { create } from 'zustand';
import { AUDIO_CHANNELS, type AudioChannel, type AudioChannelName } from '@vtt/shared';
import { assetUrl } from './api';
import { audioScene, heardAudio } from './sceneAudio';
import { startPlaylistClock } from './playlistClock';
import { startSoundboardKeys } from './soundboard';
import { fadeDone, fadeValue, type Fade } from './crossfade';
import { send } from './socket';
import { useGame } from './store';
import { startRegionSound } from './regionSound';

/*
 * Spielt die Musik synchron zum Server. Browser erlauben Ton erst nach einem Klick,
 * deshalb gibt es den Schalter "Ton an".
 */

const VOLUME_KEY = 'vtt.volume';
/** Takt der Lautstärkeblende. */
const FADE_STEP_MS = 50;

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
    for (const { el } of Object.values(players).flatMap((p) => p.decks)) {
      el.muted = true;
      void el
        .play()
        .catch(() => undefined)
        .finally(() => {
          el.muted = false;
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

/** Ein Audio-Element mit eigener Blende. */
class Deck {
  readonly el = new Audio();
  asset: string | null = null;
  /** Spurlautstärke × eigener Regler, ohne Blende. */
  level = 0;
  private fade: Fade = { from: 0, to: 0, start: 0 };

  constructor() {
    this.el.preload = 'auto';
  }

  load(asset: string): void {
    this.asset = asset;
    this.el.src = assetUrl(asset);
  }

  fadeTo(to: number, now: number, instant = false): void {
    this.fade = { from: instant ? to : fadeValue(this.fade, now), to, start: now };
    this.apply(now);
  }

  /** Lautstärke setzen; true = Blende läuft noch. Ausgeblendetes hält an. */
  apply(now: number): boolean {
    this.el.volume = Math.min(1, this.level * fadeValue(this.fade, now));
    if (!fadeDone(this.fade, now)) return true;
    if (this.fade.to === 0) this.unload();
    return false;
  }

  unload(): void {
    this.el.pause();
    this.asset = null;
    this.el.removeAttribute('src');
  }
}

/**
 * Zwei Decks pro Spur: Beim Titelwechsel (z. B. Szenen-Stimmung) blendet das alte aus,
 * während das neue einblendet. Musik und Ambiente laufen gleichzeitig.
 */
class ChannelPlayer {
  readonly decks: readonly [Deck, Deck] = [new Deck(), new Deck()];
  private active = 0;
  private ch: AudioChannel | null = null;
  /** Zuletzt verlangter Titel (null = Stille). */
  private playingAsset: string | null = null;
  private timer: ReturnType<typeof setInterval> | undefined;

  constructor(private readonly name: AudioChannelName) {
    for (const deck of this.decks) {
      deck.el.addEventListener('loadedmetadata', sync);
      deck.el.addEventListener('ended', () => this.onEnded(deck));
    }
  }

  private get deck(): Deck {
    return this.decks[this.active]!;
  }

  /** Playlist: Spielleitung meldet das Ende, Server schaltet weiter (für alle gleich). */
  private onEnded(deck: Deck): void {
    const ch = this.ch;
    if (deck !== this.deck || !ch || ch.playlist.length === 0) return;
    const s = useGame.getState();
    if (s.me?.role !== 'gm') return;
    // Folgt die Teilgruppe der Gruppe, schaltet deren Spur weiter (sonst trennte sie sich ab).
    const scene = audioScene(s);
    const own = scene !== null && s.sceneAudio[scene]?.[this.name] ? { sceneId: scene } : {};
    send({ type: 'audio.next', channel: this.name, from: ch.index, ...own });
  }

  private targetPosition(ch: AudioChannel, repeat: boolean): number {
    const now = Date.now() + useGame.getState().serverOffset;
    let pos = ch.playing ? ch.position + (now - ch.anchor) / 1000 : ch.position;
    const d = this.deck.el.duration;
    if (Number.isFinite(d) && d > 0) pos = repeat ? pos % d : Math.min(pos, d);
    return Math.max(0, pos);
  }

  private runFades(): void {
    if (this.timer !== undefined) return;
    this.timer = setInterval(() => {
      const now = performance.now();
      const busy = this.decks.map((d) => d.apply(now)).some(Boolean);
      if (busy) return;
      clearInterval(this.timer);
      this.timer = undefined;
    }, FADE_STEP_MS);
  }

  /** Auf einen anderen Titel (oder Stille) wechseln. */
  private change(asset: string | null): void {
    const now = performance.now();
    const old = this.deck;
    // Titel zu Ende oder angehalten: nichts auszublenden, der nächste setzt voll ein.
    const audible = !old.el.paused && !old.el.ended;
    const followsOn = old.asset !== null && !audible;
    if (audible) old.fadeTo(0, now);
    else old.unload();
    if (asset !== null) {
      this.active = 1 - this.active;
      this.deck.fadeTo(0, now, true);
      this.deck.load(asset);
      this.deck.fadeTo(1, now, followsOn);
    }
    this.runFades();
  }

  stop(): void {
    clearInterval(this.timer);
    this.timer = undefined;
    this.playingAsset = null;
    for (const d of this.decks) d.unload();
  }

  sync(ch: AudioChannel | undefined, enabled: boolean, volume: number): void {
    this.ch = ch ?? null;
    const asset = ch?.assetId ?? null;
    if (this.playingAsset !== asset) {
      this.playingAsset = asset;
      this.change(asset);
    }
    const other = this.decks[1 - this.active]!;
    if (!enabled || (asset !== null && !ch?.playing)) this.decks.forEach((d) => d.el.pause());
    else if (other.asset === null) other.el.pause();
    if (!ch || asset === null) {
      if (this.deck.asset === null) this.deck.el.pause();
      return;
    }
    const deck = this.deck;
    const el = deck.el;
    const repeat = ch.loop && ch.playlist.length === 0;
    el.loop = repeat;
    deck.level = ch.volume * volume;
    deck.apply(performance.now());
    if (!ch.playing || !enabled) {
      el.pause();
      if (!ch.playing && el.readyState > 0) el.currentTime = this.targetPosition(ch, repeat);
      return;
    }
    const pos = this.targetPosition(ch, repeat);
    const d = el.duration;
    if (!repeat && Number.isFinite(d) && pos >= d) {
      el.pause();
      // Titel lief ungehört zu Ende (z. B. andere Teilgruppe angesehen): trotzdem weiterschalten.
      this.onEnded(deck);
      return;
    }
    if (el.readyState > 0 && Math.abs(el.currentTime - pos) > 0.75) el.currentTime = pos;
    if (el.paused)
      el.play().catch((e: unknown) => {
        // Abbruch durch Titelwechsel ist keine Sperre des Browsers.
        if (e instanceof DOMException && e.name === 'AbortError') return;
        useSound.setState({ blocked: true });
      });
  }
}

const players: Record<AudioChannelName, ChannelPlayer> = {
  music: new ChannelPlayer('music'),
  ambience: new ChannelPlayer('ambience'),
};

function sync(): void {
  const a = heardAudio(useGame.getState());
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
    if (
      s.audio !== prev.audio ||
      s.sceneAudio !== prev.sceneAudio ||
      s.viewSceneId !== prev.viewSceneId
    )
      sync();
    if (s.sfx !== prev.sfx) playSfx();
  });
  const unsubSound = useSound.subscribe(sync);
  const stopZones = startRegionSound();
  const stopClock = startPlaylistClock();
  const stopKeys = startSoundboardKeys();
  sync();
  return () => {
    unsubGame();
    unsubSound();
    stopZones();
    stopClock();
    stopKeys();
    for (const p of Object.values(players)) p.stop();
    started = false;
  };
}
