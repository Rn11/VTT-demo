import { z } from 'zod';
import {
  MAX_PLAYLIST,
  playPlaylist,
  playTrack,
  setChannelLoop,
  setChannelVolume,
  stopChannel,
  updateChannel,
} from './audio';
import type { AudioChannel, AudioChannelName, AudioState } from './types';

/**
 * Szenen-Stimmung (wie Alchemy Moods, Foundry Szenen-Playlist): Ton, den eine Szene beim
 * Aktivieren mitbringt. Wetter, Teilchen und Lichtstufe liegen schon an der Szene selbst.
 */

/** Ton einer Spur; ohne Titel = Stille. */
export interface MoodTrack {
  assetIds: string[];
  loop: boolean;
  volume: number;
}

/** Je Spur: null = beim Szenenwechsel unverändert weiterlaufen lassen. */
export type SceneMood = Record<AudioChannelName, MoodTrack | null>;

export const EMPTY_MOOD: SceneMood = { music: null, ambience: null };

const id = z.string().min(1).max(64);
const moodTrackSchema = z.object({
  assetIds: z.array(id).max(MAX_PLAYLIST),
  loop: z.boolean(),
  volume: z.number().min(0).max(1),
});
export const sceneMoodSchema = z.object({
  music: moodTrackSchema.nullable(),
  ambience: moodTrackSchema.nullable(),
});

export const sceneMoodMessages = [
  /** Ton der Szene jetzt für alle abspielen, ohne die Szene zu wechseln (nur SL). */
  z.object({ type: z.literal('scene.mood'), id }),
] as const;

/** Gespeicherten Wert lesen; Unbrauchbares = keine Stimmung. */
export function normalizeMood(raw: unknown): SceneMood {
  const parsed = sceneMoodSchema.safeParse(raw);
  return parsed.success ? parsed.data : EMPTY_MOOD;
}

/** Titel umschreiben (Import) oder entfernen (`null`). Bleibt keiner übrig, gilt „unverändert“. */
export function remapMood(mood: SceneMood, remap: (id: string) => string | null): SceneMood {
  const fix = (track: MoodTrack | null): MoodTrack | null => {
    if (!track || track.assetIds.length === 0) return track;
    const assetIds = track.assetIds.map(remap).filter((x): x is string => x !== null);
    return assetIds.length ? { ...track, assetIds } : null;
  };
  return { music: fix(mood.music), ambience: fix(mood.ambience) };
}

/** Titel, die eine Spur gerade spielt (Einzeltitel oder Playlist). */
const channelTracks = (ch: AudioChannel): string[] =>
  ch.playlist.length ? ch.playlist : ch.assetId ? [ch.assetId] : [];

/** Laufenden Ton einer Spur als Stimmung übernehmen. */
export function moodFromChannel(ch: AudioChannel): MoodTrack {
  return { assetIds: channelTracks(ch), loop: ch.loop, volume: ch.volume };
}

function applyTrack(ch: AudioChannel, mood: MoodTrack | null, now: number): AudioChannel {
  if (!mood) return ch;
  const { assetIds, loop, volume } = mood;
  if (assetIds.length === 0) return ch.assetId ? stopChannel(ch, now) : ch;
  const current = channelTracks(ch);
  // Einzeltitel ohne Wiederholen kann längst zu Ende sein (der Server kennt die Länge nicht).
  const running =
    ch.playing &&
    (ch.loop || ch.playlist.length > 0) &&
    current.length === assetIds.length &&
    current.every((assetId, i) => assetId === assetIds[i]);
  if (running) {
    // Läuft schon: nicht von vorn beginnen, nur angleichen.
    const looped = ch.loop === loop ? ch : setChannelLoop(ch, loop, now);
    return looped.volume === volume ? looped : setChannelVolume(looped, volume, now);
  }
  const started =
    assetIds.length === 1
      ? playTrack(ch, assetIds[0]!, loop, now)
      : playPlaylist(ch, assetIds, loop, now);
  return { ...started, volume };
}

/** Stimmung auf die laufenden Spuren anwenden (unverändert = dasselbe Objekt). */
export function applyMood(state: AudioState, mood: SceneMood, now: number): AudioState {
  const music = updateChannel(state, 'music', (ch) => applyTrack(ch, mood.music, now));
  return updateChannel(music, 'ambience', (ch) => applyTrack(ch, mood.ambience, now));
}
