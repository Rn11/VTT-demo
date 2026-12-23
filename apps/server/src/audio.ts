import {
  applyMood,
  applySceneMood,
  EMPTY_MOOD,
  nextTrack,
  pauseChannel,
  playPlaylist,
  playTrack,
  remapSoundboard,
  resumeChannel,
  setChannelLoop,
  setChannelVolume,
  settleSceneAudio,
  stopChannel,
  switchLoop,
  updateChannel,
  updateSceneChannel,
  type AudioChannel,
  type AudioState,
  type ClientMessage,
  type Scene,
  type SceneAudioMap,
  type SceneMood,
} from '@vtt/shared';
import { newId, type Db } from './db';
import { getAdventure, getOne, toScene } from './repo';
import type { Rooms } from './rooms';
import { existingMood } from './sceneMood';

/** Musik, Ambiente, Geräusche und Klangbrett (nur Spielleitung), auch je Teilgruppe. */

export interface AudioCtx {
  db: Db;
  rooms: Rooms;
  advId: string;
}

type AudioMessage = Extract<
  ClientMessage,
  { type: `audio.${string}` | `sfx.${string}` | 'soundboard.set' }
>;
/** Nachrichten, die eine Spur ändern. */
type ChannelMessage = Exclude<
  AudioMessage,
  { type: 'audio.follow' | `sfx.${string}` | 'soundboard.set' }
>;

export const isAudioMessage = (msg: ClientMessage): msg is AudioMessage =>
  msg.type.startsWith('audio.') || msg.type.startsWith('sfx.') || msg.type === 'soundboard.set';

/** Audio-Dateien, die eine Nachricht nennt (der Aufrufer prüft, ob sie zum Abenteuer gehören). */
export function audioAssets(msg: AudioMessage): string[] {
  switch (msg.type) {
    case 'audio.play':
    case 'sfx.play':
      return [msg.assetId];
    case 'audio.playlist':
      return msg.assetIds;
    case 'soundboard.set':
      return msg.tiles.map((x) => x.assetId);
    default:
      return [];
  }
}

function saveGroup(ctx: AudioCtx, before: AudioState, next: AudioState): void {
  if (next === before) return;
  ctx.db
    .prepare('UPDATE adventures SET audio = ? WHERE id = ?')
    .run(JSON.stringify(next), ctx.advId);
  ctx.rooms.broadcastAudio(ctx.advId);
}

function saveScenes(ctx: AudioCtx, before: SceneAudioMap, next: SceneAudioMap): void {
  if (next === before) return;
  ctx.db
    .prepare('UPDATE adventures SET scene_audio = ? WHERE id = ?')
    .run(JSON.stringify(next), ctx.advId);
  ctx.rooms.broadcastAudio(ctx.advId);
}

/**
 * Nach jeder Änderung an `players.scene_id`: Betritt jemand eine Szene abseits der Gruppe, beginnt
 * dort deren Stimmung; ist niemand mehr da, entfällt ihr eigener Ton.
 */
export function refreshSceneAudio(ctx: AudioCtx): void {
  const adv = getAdventure(ctx.db, ctx.advId);
  if (!adv) return;
  const occupied = (
    ctx.db
      .prepare(
        'SELECT DISTINCT scene_id FROM players WHERE adventure_id = ? AND scene_id IS NOT NULL',
      )
      .all(ctx.advId) as { scene_id: string }[]
  )
    .map((r) => String(r.scene_id))
    .filter((id) => id !== adv.activeSceneId);
  const moodOf = (id: string): SceneMood => {
    const scene = getOne(ctx.db, 'scenes', toScene, id, ctx.advId);
    return existingMood(ctx.db, ctx.advId, scene?.mood ?? EMPTY_MOOD);
  };
  const next = settleSceneAudio(adv.audio, adv.sceneAudio, occupied, moodOf, Date.now());
  saveScenes(ctx, adv.sceneAudio, next);
  // Schleifen verlassener Teilgruppen enden; wer die Szene wechselt, hört die der neuen.
  const kept = ctx.rooms
    .soundLoops(ctx.advId)
    .filter((l) => l.sceneId === null || occupied.includes(l.sceneId));
  ctx.rooms.setSoundLoops(ctx.advId, kept);
}

/** Stimmung für die Gruppe abspielen; inzwischen gelöschte Titel werden übergangen. */
export function playGroupMood(ctx: AudioCtx, mood: SceneMood): void {
  const adv = getAdventure(ctx.db, ctx.advId);
  if (!adv) return;
  const existing = existingMood(ctx.db, ctx.advId, mood);
  saveGroup(ctx, adv.audio, applyMood(adv.audio, existing, Date.now()));
}

/** Stimmung einer Szene abspielen: für ihre Teilgruppe, sonst für die Gruppe. */
export function playSceneMood(ctx: AudioCtx, scene: Pick<Scene, 'id' | 'mood'>): void {
  const adv = getAdventure(ctx.db, ctx.advId);
  const own = adv?.sceneAudio[scene.id];
  if (!adv || !own) return playGroupMood(ctx, scene.mood);
  const mood = existingMood(ctx.db, ctx.advId, scene.mood);
  const next = applySceneMood(adv.audio, own, mood, Date.now());
  saveScenes(ctx, adv.sceneAudio, { ...adv.sceneAudio, [scene.id]: next });
}

function channelChange(msg: ChannelMessage, now: number): (ch: AudioChannel) => AudioChannel {
  switch (msg.type) {
    case 'audio.play':
      return (c) => playTrack(c, msg.assetId, msg.loop, now);
    case 'audio.playlist':
      return (c) => playPlaylist(c, msg.assetIds, msg.loop, now);
    case 'audio.next':
      return (c) => nextTrack(c, now, msg.from);
    case 'audio.pause':
      return (c) => pauseChannel(c, now);
    case 'audio.resume':
      return (c) => resumeChannel(c, now);
    case 'audio.stop':
      return (c) => stopChannel(c, now);
    case 'audio.loop':
      return (c) => setChannelLoop(c, msg.loop, now);
    case 'audio.volume':
      return (c) => setChannelVolume(c, msg.volume, now);
  }
}

export function handleAudio(ctx: AudioCtx, msg: AudioMessage): void {
  const { db, rooms, advId } = ctx;
  const adv = getAdventure(db, advId);
  if (!adv) return;
  if (msg.type === 'sfx.play') {
    rooms.broadcastSfx(advId, msg.assetId, msg.volume, msg.sceneId);
    return;
  }
  if (msg.type === 'sfx.stop') {
    if (msg.id === null) rooms.setSoundLoops(advId, []);
    rooms.stopSfx(advId, msg.id);
    return;
  }
  if (msg.type === 'sfx.loop') {
    const sceneId = msg.sceneId && msg.sceneId !== adv.activeSceneId ? msg.sceneId : null;
    // Wie bei den Spuren: Teilgruppe hat sich gerade aufgelöst.
    if (sceneId !== null && !Object.hasOwn(adv.sceneAudio, sceneId)) return;
    if (msg.on && !adv.soundboard.some((x) => x.id === msg.tileId && x.loop)) return;
    const before = rooms.soundLoops(advId);
    const next = switchLoop(before, { id: newId(), tileId: msg.tileId, sceneId }, msg.on);
    if (next !== before) rooms.setSoundLoops(advId, next);
    return;
  }
  if (msg.type === 'soundboard.set') {
    db.prepare('UPDATE adventures SET soundboard = ? WHERE id = ?').run(
      JSON.stringify(msg.tiles),
      advId,
    );
    rooms.sendSoundboard(advId, msg.tiles);
    // Geänderte Lautstärke wirkt sofort; gelöschte Kacheln verstummen.
    const loops = rooms.soundLoops(advId);
    const looping = new Set(msg.tiles.flatMap((x) => (x.loop ? [x.id] : [])));
    rooms.setSoundLoops(
      advId,
      loops.filter((l) => looping.has(l.tileId)),
    );
    return;
  }
  const { sceneAudio } = adv;
  const own =
    msg.sceneId && Object.hasOwn(sceneAudio, msg.sceneId) ? sceneAudio[msg.sceneId] : undefined;
  // Teilgruppe hat sich gerade aufgelöst: Ihr Ton darf nicht plötzlich bei allen laufen.
  if (msg.sceneId && !own && msg.sceneId !== adv.activeSceneId) return;
  if (msg.type === 'audio.follow') {
    if (!own?.[msg.channel]) return;
    const next = { ...own, [msg.channel]: null };
    saveScenes(ctx, sceneAudio, { ...sceneAudio, [msg.sceneId]: next });
    return;
  }
  const change = channelChange(msg, Date.now());
  if (own && msg.sceneId) {
    const next = updateSceneChannel(adv.audio, sceneAudio, msg.sceneId, msg.channel, change);
    saveScenes(ctx, sceneAudio, next);
  } else saveGroup(ctx, adv.audio, updateChannel(adv.audio, msg.channel, change));
}

/** Kacheln einer gelöschten Datei vom Klangbrett nehmen. */
export function removeSoundTiles(db: Db, advId: string, assetId: string): void {
  const tiles = getAdventure(db, advId)?.soundboard ?? [];
  const next = remapSoundboard(tiles, (id) => (id === assetId ? null : id));
  if (next.length === tiles.length) return;
  db.prepare('UPDATE adventures SET soundboard = ? WHERE id = ?').run(JSON.stringify(next), advId);
}
