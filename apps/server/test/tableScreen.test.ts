import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ServerMessage, TableFrame, TableView } from '@vtt/shared';
import { Client, createAdventure, joinPlayer, setupGm, startServer, type Server } from './helpers';

let srv: Server;
const open: Client[] = [];

beforeEach(async () => {
  srv = await startServer();
});
afterEach(async () => {
  open.splice(0).forEach((c) => c.close());
  await srv.close();
});

const viewOf = (m: ServerMessage): TableView | null => (m.type === 'tableView' ? m.state : null);
const framesOf = (m: ServerMessage): TableFrame[] | null =>
  m.type === 'tableFrames' ? m.state : null;
const isError = (m: ServerMessage) => m.type === 'error';

async function setup() {
  const gm = await setupGm(srv.base);
  const adv = await createAdventure(gm);
  const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
  const screen = await joinPlayer(srv.base, adv.inviteToken, 'Bildschirm');
  const connect = async (who: typeof gm) => {
    const c = await Client.connect(srv.base, adv.id, who);
    open.push(c);
    return c;
  };
  const g = await connect(gm);
  const newScene = async (name: string) => {
    const made = await g.act(
      { type: 'scene.create', name },
      (m) => m.type === 'upsert' && m.kind === 'scene',
    );
    return (made as { item: { id: string } }).item.id;
  };
  const hall = await newScene('Halle');
  const cave = await newScene('Höhle');
  g.send({ type: 'scene.activate', id: hall });
  const pid = (name: string) => g.state.players.find((p) => p.name === name)!.id;
  g.send({ type: 'player.update', id: pid('Bildschirm'), spectator: true });
  await g.settle(0);
  const a = await connect(alex);
  const t = await connect(screen);
  return { gm, screen, connect, g, a, t, hall, cave, pid };
}

describe('Tisch-Bildschirm', () => {
  it('SL steuert Ausschnitt und Drehung; Spieler erfahren nichts davon', async () => {
    const { g, a, t, hall } = await setup();
    const spot = { x: 300, y: 200, cells: 20 };
    const seen = t.next((m) => !!viewOf(m)?.spots[hall]);
    g.send({ type: 'screen.set', turn: 90, hide: 'players' });
    g.send({ type: 'screen.spot', sceneId: hall, spot });
    expect(viewOf(await seen)).toEqual({ turn: 90, hide: 'players', spots: { [hall]: spot } });
    await a.settle(0);
    expect(a.messages.some((m) => m.type === 'tableView' || m.type === 'tableFrames')).toBe(false);
  });

  it('Ausschnitt einer anderen Szene kommt erst mit dem Szenenwechsel an', async () => {
    const { g, t, cave } = await setup();
    const since = t.messages.length;
    g.send({ type: 'screen.spot', sceneId: cave, spot: { x: 1, y: 2, cells: null } });
    expect((await t.settle(since)).filter((m) => m.type === 'tableView')).toEqual([]);
    const seen = t.next((m) => !!viewOf(m)?.spots[cave]);
    g.send({ type: 'scene.activate', id: cave });
    await seen;
  });

  it('bleibt nach neuer Verbindung erhalten', async () => {
    const { g, screen, connect } = await setup();
    await g.act({ type: 'screen.set', turn: 180 }, (m) => viewOf(m)?.turn === 180);
    const again = await connect(screen);
    await again.settle(0);
    expect(again.messages.map(viewOf).filter(Boolean).at(-1)).toMatchObject({ turn: 180 });
  });

  it('Bildschirm meldet seine Größe nur der SL; beim Trennen verschwindet sie', async () => {
    const { g, a, t, hall } = await setup();
    const frame = { sceneId: hall, w: 1200, h: 700, real: true };
    const seen = g.next((m) => framesOf(m)?.length === 1);
    t.send({ type: 'screen.frame', frame });
    expect(framesOf(await seen)).toEqual([frame]);
    const gone = g.next((m) => framesOf(m)?.length === 0);
    t.close();
    await gone;
    await a.settle(0);
    expect(a.messages.some((m) => m.type === 'tableFrames')).toBe(false);
  });

  it('wird ein Zuschauer zum Spieler, fällt sein Rahmen weg', async () => {
    const { g, t, hall, pid } = await setup();
    const seen = g.next((m) => framesOf(m)?.length === 1);
    t.send({ type: 'screen.frame', frame: { sceneId: hall, w: 10, h: 10, real: false } });
    await seen;
    const gone = g.next((m) => framesOf(m)?.length === 0);
    g.send({ type: 'player.update', id: pid('Bildschirm'), spectator: false });
    await gone;
  });

  it('eine fremde Szene im Rahmen wird nicht weitergegeben', async () => {
    const { g, t, cave } = await setup();
    const since = g.messages.length;
    t.send({ type: 'screen.frame', frame: { sceneId: cave, w: 10, h: 10, real: false } });
    expect((await g.settle(since)).some((m) => (framesOf(m)?.length ?? 0) > 0)).toBe(false);
  });

  it('Spieler und Zuschauer dürfen den Ausschnitt nicht steuern', async () => {
    const { a, t, hall } = await setup();
    const spot = { type: 'screen.spot', sceneId: hall, spot: null } as const;
    const frame = { sceneId: hall, w: 10, h: 10, real: false };
    expect(await a.act(spot, isError)).toMatchObject({ code: 'forbidden' });
    expect(await a.act({ type: 'screen.set', turn: 90 }, isError)).toMatchObject({
      code: 'forbidden',
    });
    expect(await a.act({ type: 'screen.frame', frame }, isError)).toMatchObject({
      code: 'forbidden',
    });
    expect(await t.act(spot, isError)).toMatchObject({ code: 'spectatorReadOnly' });
  });

  it('unbekannte Szene wird abgelehnt', async () => {
    const { g } = await setup();
    const msg = { type: 'screen.spot', sceneId: 'gibtsnicht', spot: null } as const;
    expect(await g.act(msg, isError)).toMatchObject({ code: 'notFound' });
  });
});
