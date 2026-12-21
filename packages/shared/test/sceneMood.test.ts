import { describe, expect, it } from 'vitest';
import { DEFAULT_AUDIO, playPlaylist, playTrack } from '../src/audio';
import {
  EMPTY_MOOD,
  applyMood,
  moodFromChannel,
  normalizeMood,
  remapMood,
  type SceneMood,
} from '../src/sceneMood';

const track = (assetIds: string[], volume = 0.5) => ({ assetIds, loop: true, volume });
const mood = (m: Partial<SceneMood>): SceneMood => ({ ...EMPTY_MOOD, ...m });

describe('Szenen-Stimmung', () => {
  it('ohne Stimmung bleibt der Ton unverändert', () => {
    expect(applyMood(DEFAULT_AUDIO, EMPTY_MOOD, 1)).toBe(DEFAULT_AUDIO);
  });

  it('startet Einzeltitel und Playlist mit eigener Lautstärke', () => {
    const s = applyMood(
      DEFAULT_AUDIO,
      mood({ music: track(['a', 'b'], 0.3), ambience: track(['r'], 0.2) }),
      50,
    );
    expect(s.music).toMatchObject({ assetId: 'a', playlist: ['a', 'b'], volume: 0.3, anchor: 50 });
    expect(s.ambience).toMatchObject({ assetId: 'r', playlist: [], volume: 0.2, playing: true });
  });

  it('beginnt einen schon laufenden Titel nicht von vorn', () => {
    const running = { ...DEFAULT_AUDIO, music: playTrack(DEFAULT_AUDIO.music, 'a', true, 0) };
    const same = applyMood(running, mood({ music: track(['a'], running.music.volume) }), 4000);
    expect(same).toBe(running);
    const quieter = applyMood(running, mood({ music: track(['a'], 0.1) }), 4000);
    expect(quieter.music).toMatchObject({ assetId: 'a', position: 4, volume: 0.1 });
  });

  it('startet einen Einzeltitel ohne Wiederholen neu (könnte zu Ende sein)', () => {
    const once = { ...DEFAULT_AUDIO, music: playTrack(DEFAULT_AUDIO.music, 'a', false, 0) };
    const s = applyMood(once, mood({ music: { ...track(['a']), loop: false } }), 9000);
    expect(s.music).toMatchObject({ assetId: 'a', position: 0, anchor: 9000 });
  });

  it('leere Titelliste bedeutet Stille, nur auf dieser Spur', () => {
    const both = {
      music: playTrack(DEFAULT_AUDIO.music, 'a', true, 0),
      ambience: playTrack(DEFAULT_AUDIO.ambience, 'r', true, 0),
    };
    const s = applyMood(both, mood({ music: track([]) }), 10);
    expect(s.music).toMatchObject({ assetId: null, playing: false });
    expect(s.ambience).toBe(both.ambience);
  });

  it('übernimmt den laufenden Ton', () => {
    expect(moodFromChannel(playPlaylist(DEFAULT_AUDIO.music, ['a', 'b'], false, 0))).toEqual({
      assetIds: ['a', 'b'],
      loop: false,
      volume: DEFAULT_AUDIO.music.volume,
    });
    expect(moodFromChannel(DEFAULT_AUDIO.music).assetIds).toEqual([]);
  });

  it('gelöschte Titel fallen weg; ohne Rest gilt „unverändert“, Stille bleibt Stille', () => {
    const m = mood({ music: track(['a', 'b']), ambience: track(['a']) });
    const drop = (id: string) => (id === 'a' ? null : id);
    expect(remapMood(m, drop)).toEqual({ music: track(['b']), ambience: null });
    const silent = mood({ music: track([]) });
    expect(remapMood(silent, drop)).toEqual(silent);
  });

  it('liest Unbrauchbares als keine Stimmung', () => {
    expect(normalizeMood({})).toEqual(EMPTY_MOOD);
    expect(normalizeMood({ music: { assetIds: 3 }, ambience: null })).toEqual(EMPTY_MOOD);
  });
});
