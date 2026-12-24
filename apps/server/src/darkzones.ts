import {
  DARK_ZONES_MAX,
  DARK_ZONES_PER_PLAYER,
  type ClientMessage,
  type DarkZone,
} from '@vtt/shared';
import { newId } from './db';
import { getOne, toCharacter, toScene } from './repo';
import type { Viewer } from './visibility';
import { ActionError } from './actions';
import type { ConditionCtx } from './conditions';
import { concentrationKeyOf } from './concentration';
import { authorFor, owns } from './standIn';

/**
 * Magische Dunkelheit setzen und entfernen. SL überall, Spieler nur in der laufenden Szene und
 * nur eigene Zonen. Mit Sprecher (`as`), der sich gerade konzentriert, hängt die Zone an dieser
 * Konzentration und endet mit ihr.
 */

export type DarkZoneMessage = Extract<ClientMessage, { type: `darkzone.${string}` }>;

export interface DarkZoneCtx extends ConditionCtx {
  activeSceneId: string | null;
  viewer: Viewer;
}

const deny = (): never => {
  throw new ActionError('forbidden');
};

/** Konzentration des Sprechers; Spieler nur mit eigenem Bogen. */
function boundTo(ctx: DarkZoneCtx, as: string | null | undefined): string | null {
  if (!as) return null;
  if (ctx.viewer.role === 'player') {
    const ch = getOne(ctx.db, 'characters', toCharacter, as, ctx.advId);
    if (!ch || !owns(ctx.viewer, ch.ownerPlayerId)) deny();
  }
  return concentrationKeyOf(ctx, as);
}

export function handleDarkZone(ctx: DarkZoneCtx, msg: DarkZoneMessage): void {
  const { db, rooms, advId, viewer } = ctx;
  const isGm = viewer.role === 'gm';
  const s = getOne(db, 'scenes', toScene, msg.sceneId, advId);
  if (!s) throw new ActionError('notFound', { what: 'scene' });
  if (!isGm && s.id !== ctx.activeSceneId) deny();

  let darkZones: DarkZone[];
  if (msg.type === 'darkzone.add') {
    if (s.darkZones.length >= DARK_ZONES_MAX) throw new ActionError('tooManyDarkZones');
    const sheet = msg.as && getOne(db, 'characters', toCharacter, msg.as, advId);
    const author = authorFor(viewer, sheet ? sheet.ownerPlayerId : null);
    const own = s.darkZones.filter((z) => z.authorId === author).length;
    if (!isGm && own >= DARK_ZONES_PER_PLAYER) throw new ActionError('tooManyDarkZones');
    const zone: DarkZone = {
      id: newId(),
      x: Math.round(msg.x),
      y: Math.round(msg.y),
      r: Math.round(msg.r),
      authorId: author,
      concentration: boundTo(ctx, msg.as),
    };
    darkZones = [...s.darkZones, zone];
  } else {
    const zone = s.darkZones.find((z) => z.id === msg.id);
    if (!zone) throw new ActionError('notFound', { what: 'darkZone' });
    if (!isGm && !owns(viewer, zone.authorId)) deny();
    darkZones = s.darkZones.filter((z) => z.id !== msg.id);
  }
  db.prepare('UPDATE scenes SET dark_zones = ? WHERE id = ?').run(JSON.stringify(darkZones), s.id);
  rooms.broadcastEntity(advId, 'scene', { ...s, darkZones });
}
