import type { AudioChannel, AudioChannelName, AudioState } from './types';

/*
 * Reine Zustandsübergänge der Tonspuren. Der Server ruft sie auf und speichert das Ergebnis;
 * nichts wird verändert, jede Funktion liefert einen neuen Zustand.
 */

/** Höchstzahl Titel einer Playlist. */
export const MAX_PLAYLIST = 100;

export const DEFAULT_CHANNEL: AudioChannel = {
  assetId: null,
  playing: false,
  loop: true,
  volume: 0.6,
  position: 0,
  anchor: 0,
  playlist: [],
  index: 0,
};

export const DEFAULT_AUDIO: AudioState = {
  music: DEFAULT_CHANNEL,
  ambience: { ...DEFAULT_CHANNEL, volume: 0.4 },
};

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

const num = (v: unknown, fallback: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? v : fallback;
const flag = (v: unknown, fallback: boolean): boolean => (typeof v === 'boolean' ? v : fallback);

/** Feld für Feld prüfen; Unbrauchbares fällt auf den Standard zurück. */
export function toChannel(raw: unknown, base: AudioChannel): AudioChannel {
  if (!isRecord(raw)) return base;
  const playlist = Array.isArray(raw.playlist)
    ? raw.playlist.filter((x): x is string => typeof x === 'string')
    : [];
  const index = Math.trunc(num(raw.index, 0));
  return {
    assetId: typeof raw.assetId === 'string' ? raw.assetId : null,
    playing: flag(raw.playing, base.playing),
    loop: flag(raw.loop, base.loop),
    volume: Math.min(1, Math.max(0, num(raw.volume, base.volume))),
    position: num(raw.position, 0),
    anchor: num(raw.anchor, 0),
    playlist,
    index: playlist.length ? Math.min(Math.max(0, index), playlist.length - 1) : 0,
  };
}

/** Gespeicherten Zustand lesen; alte Datenbanken hatten nur eine Spur (= Musik). */
export function upgradeAudio(raw: unknown): AudioState {
  if (isRecord(raw) && ('music' in raw || 'ambience' in raw)) {
    return {
      music: toChannel(raw.music, DEFAULT_AUDIO.music),
      ambience: toChannel(raw.ambience, DEFAULT_AUDIO.ambience),
    };
  }
  return { music: toChannel(raw, DEFAULT_AUDIO.music), ambience: DEFAULT_AUDIO.ambience };
}

export function channelPosition(ch: AudioChannel, now: number): number {
  return ch.playing ? ch.position + (now - ch.anchor) / 1000 : ch.position;
}

/** Position einfrieren, damit eine Änderung den Takt nicht verschiebt. */
function settle(ch: AudioChannel, now: number): AudioChannel {
  return { ...ch, position: channelPosition(ch, now), anchor: now };
}

export function playTrack(
  ch: AudioChannel,
  assetId: string,
  loop: boolean,
  now: number,
): AudioChannel {
  return { ...ch, assetId, playing: true, loop, position: 0, anchor: now, playlist: [], index: 0 };
}

export function playPlaylist(
  ch: AudioChannel,
  assetIds: string[],
  loop: boolean,
  now: number,
): AudioChannel {
  if (assetIds.length === 0) return stopChannel(ch, now);
  return {
    ...ch,
    assetId: assetIds[0]!,
    playing: true,
    loop,
    position: 0,
    anchor: now,
    playlist: [...assetIds],
    index: 0,
  };
}

/**
 * Nächster Titel der Playlist. `from` schützt vor doppeltem Weiterschalten: passt er nicht
 * zum aktuellen Titel, bleibt alles, wie es ist.
 */
export function nextTrack(ch: AudioChannel, now: number, from?: number): AudioChannel {
  if (ch.playlist.length === 0 || !ch.assetId) return ch;
  if (from !== undefined && from !== ch.index) return ch;
  const next = ch.index + 1;
  if (next >= ch.playlist.length && !ch.loop) return stopChannel(ch, now);
  const index = next % ch.playlist.length;
  return { ...ch, assetId: ch.playlist[index]!, index, playing: true, position: 0, anchor: now };
}

export function pauseChannel(ch: AudioChannel, now: number): AudioChannel {
  return ch.playing ? { ...settle(ch, now), playing: false } : ch;
}

export function resumeChannel(ch: AudioChannel, now: number): AudioChannel {
  return ch.playing || !ch.assetId ? ch : { ...ch, playing: true, anchor: now };
}

export function stopChannel(ch: AudioChannel, now: number): AudioChannel {
  return { ...ch, assetId: null, playing: false, position: 0, anchor: now, playlist: [], index: 0 };
}

export function setChannelLoop(ch: AudioChannel, loop: boolean, now: number): AudioChannel {
  return { ...settle(ch, now), loop };
}

export function setChannelVolume(ch: AudioChannel, volume: number, now: number): AudioChannel {
  return { ...settle(ch, now), volume };
}

/** Gelöschte Datei aus beiden Spuren entfernen. */
export function removeAudioAsset(state: AudioState, assetId: string, now: number): AudioState {
  const fix = (ch: AudioChannel): AudioChannel => {
    if (!ch.playlist.includes(assetId)) return ch.assetId === assetId ? stopChannel(ch, now) : ch;
    const playlist = ch.playlist.filter((x) => x !== assetId);
    if (playlist.length === 0) return stopChannel(ch, now);
    if (ch.assetId !== assetId) {
      return { ...ch, playlist, index: Math.max(0, playlist.indexOf(ch.assetId ?? '')) };
    }
    const index = ch.index % playlist.length;
    return { ...ch, playlist, index, assetId: playlist[index]!, position: 0, anchor: now };
  };
  return { music: fix(state.music), ambience: fix(state.ambience) };
}

/** Spieler sehen nur den laufenden Titel, nicht die kommenden der Playlist. */
export function audioForPlayer(state: AudioState): AudioState {
  const hide = (ch: AudioChannel): AudioChannel =>
    ch.playlist.length > 0 && ch.assetId ? { ...ch, playlist: [ch.assetId], index: 0 } : ch;
  return { music: hide(state.music), ambience: hide(state.ambience) };
}

export function updateChannel(
  state: AudioState,
  name: AudioChannelName,
  fn: (ch: AudioChannel) => AudioChannel,
): AudioState {
  const next = fn(state[name]);
  return next === state[name] ? state : { ...state, [name]: next };
}
