import { describe, expect, it } from 'vitest';
import {
  applySceneMood,
  audioOnScene,
  clientMessage,
  DEFAULT_AUDIO,
  FOLLOW_GROUP,
  normalizeSceneAudio,
  normalizeSoundboard,
  playTrack,
  putSoundTile,
  resolveLoops,
  switchLoop,
  removeSceneAudioAsset,
  settleSceneAudio,
  updateSceneChannel,
  type AudioState,
  type SceneMood,
  type SoundTile,
} from '../src';

const group: AudioState = {
  ...DEFAULT_AUDIO,
  music: playTrack(DEFAULT_AUDIO.music, 'lied', true, 1000),
};
const mood: SceneMood = {
  music: { assetIds: ['gruft'], loop: true, volume: 0.3 },
  ambience: null,
};
const silent: SceneMood = { music: null, ambience: null };

describe('Ton je Teilgruppe', () => {
  it('neue Teilgruppe beginnt mit der Stimmung, übrige Spuren folgen der Gruppe', () => {
    const map = settleSceneAudio(group, {}, ['s1', 's2'], (id) => (id === 's1' ? mood : silent), 5);
    expect(map.s1!.music).toMatchObject({ assetId: 'gruft', playing: true, volume: 0.3 });
    expect(map.s1!.ambience).toBeNull();
    expect(map.s2).toEqual(FOLLOW_GROUP);
    expect(audioOnScene(group, map, 's2').music).toBe(group.music);
    expect(audioOnScene(group, map, 'andere')).toBe(group);
  });

  it('lässt laufende Einträge in Ruhe und entfernt verlassene', () => {
    const map = settleSceneAudio(group, {}, ['s1', 's2'], () => mood, 5);
    expect(settleSceneAudio(group, map, ['s2', 's1'], () => silent, 9)).toBe(map);
    const left = settleSceneAudio(group, map, ['s2'], () => silent, 9);
    expect(Object.keys(left)).toEqual(['s2']);
    expect(left.s2).toBe(map.s2);
  });

  it('Änderung löst nur diese Spur von der Gruppe', () => {
    const map = updateSceneChannel(group, { s1: FOLLOW_GROUP }, 's1', 'music', (c) => ({
      ...c,
      volume: 0.1,
    }));
    expect(map.s1!.music).toMatchObject({ assetId: 'lied', volume: 0.1 });
    expect(map.s1!.ambience).toBeNull();
  });

  it('gelöschte Datei stoppt nur eigene Spuren', () => {
    const own = applySceneMood(group, FOLLOW_GROUP, mood, 5);
    const map = removeSceneAudioAsset({ s1: own, s2: FOLLOW_GROUP }, 'gruft', 9);
    expect(map.s1!.music).toMatchObject({ assetId: null, playing: false });
    expect(map.s1!.ambience).toBeNull();
    expect(map.s2).toEqual(FOLLOW_GROUP);
  });

  it('liest kaputte Daten ohne Fehler', () => {
    expect(normalizeSceneAudio('x')).toEqual({});
    expect(normalizeSceneAudio({ s1: 3, s2: { music: { assetId: 'a' } } })).toMatchObject({
      s1: FOLLOW_GROUP,
      s2: { music: { assetId: 'a', playing: false }, ambience: null },
    });
  });
});

describe('Klangbrett', () => {
  const tile = (id: string, key: string | null = null): SoundTile => ({
    id,
    assetId: 'donner',
    label: id,
    color: '#e6194b',
    volume: 0.5,
    key,
    loop: false,
  });
  const valid = (tiles: unknown) =>
    clientMessage.safeParse({ type: 'soundboard.set', tiles }).success;

  it('eine vergebene Taste wandert zur neuen Kachel', () => {
    const next = putSoundTile([tile('a', 'd'), tile('b')], tile('b', 'd'));
    expect(next.map((x) => x.key)).toEqual([null, 'd']);
    expect(putSoundTile(next, tile('c')).map((x) => x.id)).toEqual(['a', 'b', 'c']);
  });

  it('lehnt doppelte Tasten, doppelte IDs und falsche Werte ab', () => {
    expect(valid([tile('a', 'd'), tile('b')])).toBe(true);
    expect(valid([tile('a', 'd'), tile('b', 'd')])).toBe(false);
    expect(valid([tile('a'), tile('a')])).toBe(false);
    expect(valid([{ ...tile('a'), color: 'red;x' }])).toBe(false);
    expect(valid([tile('a', '1')])).toBe(false);
  });

  it('liest Gespeichertes und lässt unbrauchbare Kacheln weg', () => {
    expect(normalizeSoundboard([tile('a'), { id: 'b' }])).toEqual([tile('a')]);
    expect(normalizeSoundboard(null)).toEqual([]);
  });

  it('ältere Klangbretter ohne Schleife bleiben lesbar', () => {
    const { loop: _loop, ...old } = tile('a');
    expect(normalizeSoundboard([old])).toEqual([tile('a')]);
  });

  it('schaltet Schleifen je Teilgruppe und verbindet sie mit ihrer Kachel', () => {
    const own = { id: '1', tileId: 'a', sceneId: null };
    const crypt = { id: '2', tileId: 'a', sceneId: 'gruft' };
    const both = switchLoop([own], crypt, true);
    expect(both).toEqual([own, crypt]);
    expect(switchLoop(both, { ...own, id: '3' }, true)).toBe(both);
    expect(switchLoop(both, { ...own, id: '3' }, false)).toEqual([crypt]);
    const board = [{ ...tile('a'), loop: true }];
    expect(resolveLoops([own], board)).toEqual([{ ...own, assetId: 'donner', volume: 0.5 }]);
    expect(resolveLoops([own], [tile('a')])).toEqual([]);
    expect(resolveLoops([own], [])).toEqual([]);
  });
});
