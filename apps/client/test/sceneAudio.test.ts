import { describe, expect, it } from 'vitest';
import { DEFAULT_AUDIO, FOLLOW_GROUP, playPlaylist, type AudioState } from '@vtt/shared';
import {
  audibleLoops,
  audioTarget,
  heardAudio,
  silentPlaylists,
  soundTarget,
} from '../src/lib/sceneAudio';
import { soundKeyFor } from '../src/lib/shortcuts';

const list = playPlaylist(DEFAULT_AUDIO.music, ['a', 'b'], true, 0);
const group: AudioState = { ...DEFAULT_AUDIO, music: list };
const own = playPlaylist(DEFAULT_AUDIO.music, ['c', 'd'], true, 0);
const adventure = { activeSceneId: 'taverne' } as never;
const sceneAudio = { gruft: { music: own, ambience: null }, turm: FOLLOW_GROUP };

describe('Ton je Teilgruppe (SL)', () => {
  it('hört und steuert die Teilgruppe der angesehenen Szene, sonst die Gruppe', () => {
    const at = (viewSceneId: string) => ({ audio: group, sceneAudio, viewSceneId, adventure });
    expect(heardAudio(at('gruft'))?.music).toBe(own);
    expect(heardAudio(at('gruft'))?.ambience).toBe(group.ambience);
    expect(heardAudio(at('taverne'))).toBe(group);
    expect(audioTarget(at('gruft'))).toEqual({ sceneId: 'gruft' });
    expect(audioTarget(at('wald'))).toEqual({});
    expect(soundTarget(at('wald'))).toEqual({ sceneId: 'taverne' });
    expect(soundTarget({ ...at('wald'), sceneAudio: {} })).toEqual({});
  });

  it('SL hört nur Schleifen der angesehenen Szene, Spieler alle gemeldeten', () => {
    const loop = (id: string, sceneId?: string | null) => ({
      id,
      assetId: 'x',
      volume: 1,
      sceneId,
    });
    const loops = [loop('gruppe', null), loop('unten', 'gruft')];
    const ids = (role: string, viewSceneId: string) =>
      audibleLoops({ sceneAudio, viewSceneId, loops, me: { role } as never }).map((l) => l.id);
    expect(ids('gm', 'gruft')).toEqual(['unten']);
    expect(ids('gm', 'wald')).toEqual(['gruppe']);
    expect(ids('player', 'wald')).toEqual(['gruppe', 'unten']);
  });

  it('nennt nur laufende Playlists, die gerade niemand am Gerät der SL hört', () => {
    const silent = (viewSceneId: string, enabled = true) =>
      silentPlaylists({ audio: group, sceneAudio, viewSceneId }, enabled).map((p) => p.sceneId);
    expect(silent('taverne')).toEqual(['gruft']);
    expect(silent('gruft')).toEqual([null]);
    // Turm folgt der Gruppe: deren Playlist ist zu hören.
    expect(silent('turm')).toEqual(['gruft']);
    // Ohne „Ton an“ hört die SL gar nichts.
    expect(silent('taverne', false)).toEqual([null, 'gruft']);
  });
});

describe('Taste des Klangbretts', () => {
  const key = (k: string, extra = {}) =>
    soundKeyFor({
      key: k,
      shiftKey: true,
      ctrlKey: false,
      altKey: false,
      metaKey: false,
      typing: false,
      ...extra,
    });
  it('nur Umschalt+Buchstabe außerhalb von Eingabefeldern', () => {
    expect(key('D')).toBe('d');
    expect(key('!')).toBeNull();
    expect(key('Tab')).toBeNull();
    expect(key('D', { shiftKey: false })).toBeNull();
    expect(key('D', { typing: true })).toBeNull();
    expect(key('Z', { ctrlKey: true })).toBeNull();
  });
});
