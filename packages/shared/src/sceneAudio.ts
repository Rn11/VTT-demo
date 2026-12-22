import {
  audioForPlayer,
  DEFAULT_AUDIO,
  removeAudioAsset,
  stopChannel,
  toChannel,
  updateChannel,
} from './audio';
import { applyMood, type SceneMood } from './sceneMood';
import type { AudioChannel, AudioChannelName, AudioState } from './types';

/**
 * Ton je Teilgruppe: Ist die Gruppe aufgeteilt, kann jede Szene mit abgetrennten Spielern eigene
 * Spuren haben. Der Ton der Gruppe (`AudioState` des Abenteuers) bleibt daneben bestehen.
 */

/** Eigene Spuren einer Teilgruppe; null = wie die Gruppe. */
export type SceneAudio = Record<AudioChannelName, AudioChannel | null>;

/** Je Szene mit abgetrennten Spielern ein Eintrag (auch wenn beide Spuren der Gruppe folgen). */
export type SceneAudioMap = Record<string, SceneAudio>;

export const FOLLOW_GROUP: SceneAudio = { music: null, ambience: null };

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** Gespeicherten Wert lesen; Unbrauchbares folgt der Gruppe. */
export function normalizeSceneAudio(raw: unknown): SceneAudioMap {
  if (!isRecord(raw)) return {};
  const channel = (v: unknown, name: AudioChannelName) =>
    isRecord(v) ? toChannel(v, DEFAULT_AUDIO[name]) : null;
  return Object.fromEntries(
    Object.entries(raw).map(([sceneId, own]) => [
      sceneId,
      isRecord(own)
        ? { music: channel(own.music, 'music'), ambience: channel(own.ambience, 'ambience') }
        : FOLLOW_GROUP,
    ]),
  );
}

const mix = (group: AudioState, own: SceneAudio): AudioState => ({
  music: own.music ?? group.music,
  ambience: own.ambience ?? group.ambience,
});

/** Was auf einer Szene zu hören ist. */
export function audioOnScene(
  group: AudioState,
  scenes: SceneAudioMap,
  sceneId: string | null,
): AudioState {
  const own = sceneId ? scenes[sceneId] : undefined;
  return own ? mix(group, own) : group;
}

/** Ton für einen Spieler auf dieser Szene, ohne kommende Titel. */
export const playerAudio = (
  group: AudioState,
  scenes: SceneAudioMap,
  sceneId: string | null,
): AudioState => audioForPlayer(audioOnScene(group, scenes, sceneId));

/** Stimmung einer Szene auf ihre Teilgruppe anwenden; „unverändert“ lässt die Spur, wie sie ist. */
export function applySceneMood(
  group: AudioState,
  own: SceneAudio,
  mood: SceneMood,
  now: number,
): SceneAudio {
  const heard = mix(group, own);
  const next = applyMood(heard, mood, now);
  return {
    music: mood.music ? next.music : own.music,
    ambience: mood.ambience ? next.ambience : own.ambience,
  };
}

/**
 * Einträge an die Szenen mit abgetrennten Spielern anpassen: Neue beginnen mit ihrer Stimmung,
 * verlassene entfallen. Unverändert = dasselbe Objekt.
 */
export function settleSceneAudio(
  group: AudioState,
  scenes: SceneAudioMap,
  occupied: readonly string[],
  moodOf: (sceneId: string) => SceneMood,
  now: number,
): SceneAudioMap {
  const same =
    occupied.length === Object.keys(scenes).length && occupied.every((id) => id in scenes);
  if (same) return scenes;
  return Object.fromEntries(
    occupied.map((id) => [id, scenes[id] ?? applySceneMood(group, FOLLOW_GROUP, moodOf(id), now)]),
  );
}

/** Eine Spur einer Teilgruppe ändern; folgte sie der Gruppe, geht es von deren Stand aus. */
export function updateSceneChannel(
  group: AudioState,
  scenes: SceneAudioMap,
  sceneId: string,
  name: AudioChannelName,
  fn: (ch: AudioChannel) => AudioChannel,
): SceneAudioMap {
  const heard = audioOnScene(group, scenes, sceneId);
  const next = updateChannel(heard, name, fn);
  if (next === heard) return scenes;
  return { ...scenes, [sceneId]: { ...(scenes[sceneId] ?? FOLLOW_GROUP), [name]: next[name] } };
}

/** Gelöschte Datei aus den eigenen Spuren aller Teilgruppen entfernen. */
export function removeSceneAudioAsset(
  scenes: SceneAudioMap,
  assetId: string,
  now: number,
): SceneAudioMap {
  return Object.fromEntries(
    Object.entries(scenes).map(([sceneId, own]) => {
      const silent = stopChannel(DEFAULT_AUDIO.music, now);
      const cleaned = removeAudioAsset(
        { music: own.music ?? silent, ambience: own.ambience ?? silent },
        assetId,
        now,
      );
      const keep = (name: AudioChannelName) => (own[name] ? cleaned[name] : null);
      return [sceneId, { music: keep('music'), ambience: keep('ambience') }];
    }),
  );
}
