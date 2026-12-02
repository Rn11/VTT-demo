import { describe, expect, it } from 'vitest';
import {
  DEFAULT_AUDIO,
  audioForPlayer,
  nextTrack,
  pauseChannel,
  playPlaylist,
  removeAudioAsset,
  upgradeAudio,
} from '../src/audio';

const ch = DEFAULT_AUDIO.music;

describe('Tonspuren', () => {
  it('liest alte Datenbanken mit nur einer Spur als Musik', () => {
    const old = { assetId: 'a1', playing: true, loop: false, volume: 0.3, position: 5, anchor: 9 };
    const s = upgradeAudio(old);
    expect(s.music).toMatchObject({ ...old, playlist: [], index: 0 });
    expect(s.ambience).toEqual(DEFAULT_AUDIO.ambience);
    expect(upgradeAudio({})).toEqual(DEFAULT_AUDIO);
    expect(upgradeAudio('kaputt')).toEqual(DEFAULT_AUDIO);
  });

  it('schaltet Playlist weiter, ignoriert doppelte Meldungen, stoppt am Ende ohne Wiederholen', () => {
    const p = playPlaylist(ch, ['a', 'b'], false, 100);
    expect(p).toMatchObject({ assetId: 'a', index: 0, playing: true });
    const n = nextTrack(p, 200, 0);
    expect(n).toMatchObject({ assetId: 'b', index: 1, position: 0, anchor: 200 });
    expect(nextTrack(n, 300, 0)).toBe(n);
    expect(nextTrack(n, 300, 1)).toMatchObject({ assetId: null, playing: false, playlist: [] });
  });

  it('beginnt Playlist mit Wiederholen von vorn', () => {
    const p = nextTrack(playPlaylist(ch, ['a', 'b'], true, 0), 1, 0);
    expect(nextTrack(p, 2)).toMatchObject({ assetId: 'a', index: 0 });
  });

  it('friert Position beim Pausieren ein', () => {
    const p = pauseChannel({ ...ch, assetId: 'a', playing: true, position: 2, anchor: 1000 }, 4000);
    expect(p).toMatchObject({ playing: false, position: 5, anchor: 4000 });
  });

  it('entfernt gelöschte Datei aus Playlist und laufender Spur', () => {
    const state = {
      music: playPlaylist(ch, ['a', 'b', 'c'], true, 0),
      ambience: { ...ch, assetId: 'b', playing: true },
    };
    const r = removeAudioAsset(state, 'a', 50);
    expect(r.music).toMatchObject({ playlist: ['b', 'c'], assetId: 'b', index: 0 });
    expect(r.ambience).toBe(state.ambience);
    const r2 = removeAudioAsset(state, 'b', 50);
    expect(r2.music).toMatchObject({ playlist: ['a', 'c'], assetId: 'a', index: 0 });
    expect(r2.ambience.assetId).toBeNull();
  });

  it('zeigt Spielern nur den laufenden Titel der Playlist', () => {
    const state = { music: playPlaylist(ch, ['a', 'b', 'c'], true, 0), ambience: ch };
    const v = audioForPlayer(state);
    expect(v.music.playlist).toEqual(['a']);
    expect(JSON.stringify(v)).not.toContain('"b"');
  });
});

describe('upgradeAudio mit kaputten Daten', () => {
  it('ersetzt falsche Typen durch Standardwerte', () => {
    const s = upgradeAudio({ music: { assetId: 5, volume: 'laut', playing: 'ja', index: 9 } });
    expect(s.music).toEqual(DEFAULT_AUDIO.music);
  });
});
