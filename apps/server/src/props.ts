import {
  PROPS_MAX,
  liveTargets,
  newPropSize,
  normalizeAngle,
  remapProps,
  type ClientMessage,
  type PropPatch,
  type Scene,
  type SceneProp,
} from '@vtt/shared';
import { newId, type Db } from './db';
import { getAssetRow, getOne, toScene, type AssetRow } from './repo';
import type { Rooms } from './rooms';
import type { Viewer } from './visibility';
import { ActionError } from './actions';

/** Objekte unter den Figuren bearbeiten (nur SL); was Spieler sehen, regelt visibility.ts. */

export type PropMessage = Exclude<
  Extract<ClientMessage, { type: `prop.${string}` }>,
  { type: 'prop.use' }
>;

interface PropCtx {
  db: Db;
  rooms: Rooms;
  advId: string;
  viewer: Viewer;
}

const writeProps = (db: Db, sceneId: string, props: readonly SceneProp[]) =>
  db.prepare('UPDATE scenes SET props = ? WHERE id = ?').run(JSON.stringify(props), sceneId);

function saveProps(ctx: PropCtx, s: Scene, props: SceneProp[]): void {
  writeProps(ctx.db, s.id, props);
  ctx.rooms.broadcastEntity(ctx.advId, 'scene', { ...s, props });
}

function imageRow(db: Db, advId: string, id: string): AssetRow | null {
  const row = getAssetRow(db, id);
  return row?.adventureId === advId && row.kind === 'image' ? row : null;
}

function requireImage({ db, advId }: PropCtx, id: string): AssetRow {
  const row = imageRow(db, advId, id);
  if (!row) throw new ActionError('notFound', { what: 'file' });
  return row;
}

function patched(ctx: PropCtx, s: Scene, prop: SceneProp, patch: PropPatch): SceneProp {
  if (patch.assetId) requireImage(ctx, patch.assetId);
  if (patch.altId) requireImage(ctx, patch.altId);
  const lever = patch.lever && liveTargets(s, patch.lever);
  const next = { ...prop, ...patch, ...(lever ? { lever } : {}) };
  return {
    ...next,
    x: Math.round(next.x),
    y: Math.round(next.y),
    w: Math.round(next.w),
    h: Math.round(next.h),
    angle: normalizeAngle(next.angle),
    swapped: next.swapped && next.altId !== null,
  };
}

const requireRoom = (s: Scene) => {
  if (s.props.length >= PROPS_MAX) throw new ActionError('tooManyProps');
};

export function handleProp(ctx: PropCtx, msg: PropMessage): void {
  if (ctx.viewer.role !== 'gm') throw new ActionError('forbidden');
  const s = getOne(ctx.db, 'scenes', toScene, msg.sceneId, ctx.advId);
  if (!s) throw new ActionError('notFound', { what: 'scene' });
  if (msg.type === 'prop.add') {
    requireRoom(s);
    const prop: SceneProp = {
      id: newId(),
      name: '',
      x: Math.round(msg.x),
      y: Math.round(msg.y),
      ...newPropSize(requireImage(ctx, msg.assetId), s.gridSize),
      angle: 0,
      assetId: msg.assetId,
      altId: null,
      swapped: false,
      visible: msg.visible ?? true,
      locked: false,
    };
    return saveProps(ctx, s, [...s.props, prop]);
  }
  const prop = s.props.find((p) => p.id === msg.id);
  if (!prop) throw new ActionError('notFound', { what: 'prop' });
  const others = s.props.filter((p) => p.id !== prop.id);
  switch (msg.type) {
    case 'prop.copy': {
      requireRoom(s);
      const copy = {
        ...prop,
        id: newId(),
        x: prop.x + s.gridSize,
        y: prop.y + s.gridSize,
        locked: false,
      };
      return saveProps(ctx, s, [...s.props, copy]);
    }
    case 'prop.update': {
      const next = patched(ctx, s, prop, msg.patch);
      return saveProps(
        ctx,
        s,
        s.props.map((p) => (p.id === prop.id ? next : p)),
      );
    }
    case 'prop.order':
      return saveProps(ctx, s, msg.to === 'front' ? [...others, prop] : [prop, ...others]);
    case 'prop.remove':
      return saveProps(ctx, s, others);
  }
}

/** Gelöschte Bilder aus den Objekten einer Szene nehmen (nach Löschen oder Rückgängig). */
export function cleanProps(db: Db, advId: string, sceneId: string): void {
  const s = getOne(db, 'scenes', toScene, sceneId, advId);
  if (!s?.props.length) return;
  writeProps(
    db,
    sceneId,
    remapProps(s.props, (id) => (imageRow(db, advId, id) ? id : null)),
  );
}

/** Bild gelöscht (Zeile schon weg): alle Szenen, die es zeigen, aufräumen. */
export function unlinkPropImage(db: Db, advId: string, assetId: string): void {
  const scenes = db
    .prepare('SELECT id FROM scenes WHERE adventure_id = ? AND instr(props, ?) > 0')
    .all(advId, assetId) as { id: string }[];
  for (const s of scenes) cleanProps(db, advId, s.id);
}
