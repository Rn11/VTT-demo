import { SCENE_LIGHTS_MAX, type ClientMessage, type Scene, type SceneLight } from '@vtt/shared';
import { newId, type Db } from './db';
import { getOne, toScene } from './repo';
import type { Rooms } from './rooms';
import type { Viewer } from './visibility';
import { ActionError } from './actions';

/** Feste Lichtquellen bearbeiten (nur SL); was Spieler davon sehen, regeln sight.ts und visibility.ts. */

export type LightMessage = Exclude<
  Extract<ClientMessage, { type: `light.${string}` }>,
  { type: 'light.use' }
>;

interface LightCtx {
  db: Db;
  rooms: Rooms;
  advId: string;
  viewer: Viewer;
}

function saveLights({ db, rooms, advId }: LightCtx, s: Scene, lights: SceneLight[]): void {
  db.prepare('UPDATE scenes SET lights = ? WHERE id = ?').run(JSON.stringify(lights), s.id);
  rooms.broadcastEntity(advId, 'scene', { ...s, lights });
}

const rounded = (l: SceneLight): SceneLight => ({ ...l, x: Math.round(l.x), y: Math.round(l.y) });

export function handleLight(ctx: LightCtx, msg: LightMessage): void {
  if (ctx.viewer.role !== 'gm') throw new ActionError('forbidden');
  const s = getOne(ctx.db, 'scenes', toScene, msg.sceneId, ctx.advId);
  if (!s) throw new ActionError('notFound', { what: 'scene' });
  if (msg.type === 'light.add') {
    if (s.lights.length >= SCENE_LIGHTS_MAX) throw new ActionError('tooManySceneLights');
    const light = rounded({ ...msg.look, id: newId(), x: msg.x, y: msg.y, on: true });
    return saveLights(ctx, s, [...s.lights, light]);
  }
  if (!s.lights.some((l) => l.id === msg.id)) throw new ActionError('notFound', { what: 'light' });
  if (msg.type === 'light.remove')
    return saveLights(
      ctx,
      s,
      s.lights.filter((l) => l.id !== msg.id),
    );
  saveLights(
    ctx,
    s,
    s.lights.map((l) => (l.id === msg.id ? rounded({ ...l, ...msg.patch }) : l)),
  );
}
