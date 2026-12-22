import { PINS_MAX, pinsToReveal, type ClientMessage, type Pin, type Scene } from '@vtt/shared';
import { newId, type Db } from './db';
import { getOne, toScene } from './repo';
import { handoutExists } from './pinHandouts';
import type { Rooms } from './rooms';
import type { Viewer } from './visibility';
import { ActionError } from './actions';

/** Kartennotizen bearbeiten (nur SL); Spieler bekommen aufgedeckte über visibility.ts. */

export type PinMessage = Extract<ClientMessage, { type: `pin.${string}` }>;

interface PinCtx {
  db: Db;
  rooms: Rooms;
  advId: string;
  viewer: Viewer;
}

function savePins(ctx: PinCtx, s: Scene, pins: Pin[]): void {
  ctx.db.prepare('UPDATE scenes SET pins = ? WHERE id = ?').run(JSON.stringify(pins), s.id);
  ctx.rooms.broadcastEntity(ctx.advId, 'scene', { ...s, pins });
}

export function handlePin(ctx: PinCtx, msg: PinMessage): void {
  if (ctx.viewer.role !== 'gm') throw new ActionError('forbidden');
  const s = getOne(ctx.db, 'scenes', toScene, msg.sceneId, ctx.advId);
  if (!s) throw new ActionError('notFound', { what: 'scene' });
  if (msg.type === 'pin.remove') {
    if (!s.pins.some((p) => p.id === msg.id)) throw new ActionError('notFound', { what: 'pin' });
    savePins(
      ctx,
      s,
      s.pins.filter((p) => p.id !== msg.id),
    );
    return;
  }
  if (msg.type === 'pin.reveal') {
    const ids = new Set(pinsToReveal(s.pins, msg.visible, msg.icon).map((p) => p.id));
    if (!ids.size) return;
    savePins(
      ctx,
      s,
      s.pins.map((p) => (ids.has(p.id) ? { ...p, visible: msg.visible } : p)),
    );
    return;
  }
  const input = msg.pin;
  const known = input.id ? s.pins.find((p) => p.id === input.id) : undefined;
  if (input.id && !known) throw new ActionError('notFound', { what: 'pin' });
  if (!known && s.pins.length >= PINS_MAX) throw new ActionError('tooManyPins');
  if (input.handoutId && !handoutExists(ctx.db, ctx.advId, input.handoutId))
    throw new ActionError('notFound', { what: 'handout' });
  const pin: Pin = {
    ...input,
    id: known?.id ?? newId(),
    x: Math.round(input.x),
    y: Math.round(input.y),
  };
  savePins(ctx, s, known ? s.pins.map((p) => (p.id === pin.id ? pin : p)) : [...s.pins, pin]);
}
