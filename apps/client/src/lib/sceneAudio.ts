import {
  AUDIO_CHANNELS,
  audioOnScene,
  type AudioChannel,
  type AudioChannelName,
  type AudioState,
  type PlayingLoop,
} from '@vtt/shared';
import type { GameState } from './store';

/*
 * Aufgeteilte Gruppe: Die SL hört und steuert den Ton der Teilgruppe, deren Szene sie gerade
 * ansieht, sonst den der Gruppe. Spieler bekommen vom Server nur den Ton ihrer Szene.
 */

type View = Pick<GameState, 'sceneAudio' | 'viewSceneId'>;

/** Szene der Teilgruppe, um die es gerade geht; null = Gruppe. */
export const audioScene = ({ sceneAudio, viewSceneId }: View): string | null =>
  viewSceneId !== null && viewSceneId in sceneAudio ? viewSceneId : null;

/** Was dieses Gerät hören soll. Liefert jedes Mal ein neues Objekt: im Selektor nur je Spur lesen. */
export const heardAudio = (s: View & Pick<GameState, 'audio'>): AudioState | null =>
  s.audio && audioOnScene(s.audio, s.sceneAudio, audioScene(s));

/** Zusatz für Nachrichten an die Tonspuren: leer = Gruppe. */
export function audioTarget(s: View): { sceneId?: string } {
  const sceneId = audioScene(s);
  return sceneId ? { sceneId } : {};
}

/** Zusatz für Geräusche: bei aufgeteilter Gruppe hört sie nur, wer auf der Szene ist. */
export function soundTarget(s: View & Pick<GameState, 'adventure'>): { sceneId?: string } {
  if (Object.keys(s.sceneAudio).length === 0) return {};
  const sceneId = audioScene(s) ?? s.adventure?.activeSceneId;
  return sceneId ? { sceneId } : {};
}

/** Schleifen, die dieses Gerät hört: Spieler alle gemeldeten, die SL die der angesehenen Szene. */
export const audibleLoops = (s: View & Pick<GameState, 'loops' | 'me'>): PlayingLoop[] =>
  s.me?.role === 'gm' ? s.loops.filter((l) => (l.sceneId ?? null) === audioScene(s)) : s.loops;

export interface SilentPlaylist {
  /** null = Gruppe. */
  sceneId: string | null;
  channel: AudioChannelName;
  ch: AudioChannel;
}

/** Laufende Playlists, deren Ende dieses Gerät nicht hört (`enabled`: Ton ist an). */
export function silentPlaylists(
  s: View & Pick<GameState, 'audio'>,
  enabled: boolean,
): SilentPlaylist[] {
  const { audio, sceneAudio } = s;
  if (!audio) return [];
  const heard = audioScene(s);
  const heardState = audioOnScene(audio, sceneAudio, heard);
  return [null, ...Object.keys(sceneAudio)].flatMap((sceneId) =>
    AUDIO_CHANNELS.flatMap((channel) => {
      const ch = sceneId === null ? audio[channel] : sceneAudio[sceneId]?.[channel];
      // Folgt die gehörte Teilgruppe dieser Spur der Gruppe, meldet der Player das Ende.
      if (!ch || (enabled && ch === heardState[channel])) return [];
      if (!ch.playing || ch.playlist.length === 0) return [];
      return [{ sceneId, channel, ch }];
    }),
  );
}
