import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ServerMessage, Stage } from '@vtt/shared';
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

const stageOf = (m: ServerMessage): Stage | null | undefined =>
  m.type === 'stage' ? m.stage : undefined;
const errCode = (m: ServerMessage) => (m.type === 'error' ? m.code : null);

async function setup() {
  const gm = await setupGm(srv.base);
  const adv = await createAdventure(gm);
  const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
  const bea = await joinPlayer(srv.base, adv.inviteToken, 'Bea');
  const g = await Client.connect(srv.base, adv.id, gm);
  const a = await Client.connect(srv.base, adv.id, alex);
  const b = await Client.connect(srv.base, adv.id, bea);
  open.push(g, a, b);
  const pid = (name: string) => g.state.players.find((p) => p.name === name)!.id;
  const made = await g.act(
    { type: 'handout.create', title: 'Brief', body: 'Geheime Botschaft', assetId: null },
    (m) => m.type === 'upsert' && m.kind === 'handout',
  );
  const handoutId = (made as { item: { id: string } }).item.id;
  return { gm, adv, alex, g, a, b, pid, handoutId };
}

describe('Bühne (Bild zeigen)', () => {
  it('zeigt ein verdecktes Handout allen, ohne es freizugeben, und schließt es', async () => {
    const { g, a, b, handoutId } = await setup();
    const seenA = a.next((m) => !!stageOf(m));
    const seenB = b.next((m) => !!stageOf(m));
    g.send({ type: 'stage.show', handoutId, assetId: null, playerIds: null });
    const st = stageOf(await seenA)!;
    expect(st).toMatchObject({
      title: 'Brief',
      body: 'Geheime Botschaft',
      handoutId: null,
      playerIds: null,
    });
    await seenB;
    // Handout bleibt verdeckt: kein upsert an Spieler.
    expect(a.messages.some((m) => m.type === 'upsert' && m.kind === 'handout')).toBe(false);
    const closed = b.next((m) => m.type === 'stage' && m.stage === null);
    g.send({ type: 'stage.close' });
    await closed;
  });

  it('zeigt nur ausgewählten Spielern; andere erfahren nichts, auch nicht die Liste', async () => {
    const { g, a, b, pid, handoutId } = await setup();
    const seenA = a.next((m) => !!stageOf(m));
    const gmSees = g.next((m) => !!stageOf(m));
    const since = b.messages.length;
    g.send({ type: 'stage.show', handoutId, assetId: null, playerIds: [pid('Alex')] });
    expect(stageOf(await seenA)!.playerIds).toBeNull();
    expect(stageOf(await gmSees)!.playerIds).toEqual([pid('Alex')]);
    await b.settle(since);
    expect(b.messages.slice(since).some((m) => m.type === 'stage')).toBe(false);
    // Schließen: Bea bekommt weiterhin nichts, Alex null.
    const closedA = a.next((m) => m.type === 'stage' && m.stage === null);
    const since2 = b.messages.length;
    g.send({ type: 'stage.close' });
    await closedA;
    await b.settle(since2);
    expect(b.messages.slice(since2).some((m) => m.type === 'stage')).toBe(false);
  });

  it('wer neu verbindet, bekommt die offene Bühne nach dem Snapshot', async () => {
    const { adv, alex, g, a, handoutId } = await setup();
    const seen = a.next((m) => !!stageOf(m));
    g.send({ type: 'stage.show', handoutId, assetId: null, playerIds: null });
    await seen;
    const again = await Client.connect(srv.base, adv.id, alex);
    open.push(again);
    // Kommt direkt nach dem Snapshot (evtl. schon vor dem Warten).
    const msgs = await again.settle(0);
    expect(msgs.map(stageOf).find(Boolean)?.title).toBe('Brief');
  });

  it('schließt die Bühne, wenn das gezeigte Handout gelöscht wird', async () => {
    const { g, a, handoutId } = await setup();
    const seen = a.next((m) => !!stageOf(m));
    g.send({ type: 'stage.show', handoutId, assetId: null, playerIds: null });
    await seen;
    const closed = a.next((m) => m.type === 'stage' && m.stage === null);
    g.send({ type: 'handout.delete', id: handoutId });
    await closed;
  });

  it('Spieler dürfen nichts zeigen; fremde IDs werden abgelehnt', async () => {
    const { g, a, handoutId } = await setup();
    const denied = await a.act(
      { type: 'stage.show', handoutId, assetId: null, playerIds: null },
      (m) => m.type === 'error',
    );
    expect(errCode(denied)).toBe('forbidden');
    const missing = await g.act(
      { type: 'stage.show', handoutId: null, assetId: 'gibtsnicht', playerIds: null },
      (m) => m.type === 'error',
    );
    expect(errCode(missing)).toBe('notFound');
    const noPlayer = await g.act(
      { type: 'stage.show', handoutId, assetId: null, playerIds: ['fremd'] },
      (m) => m.type === 'error',
    );
    expect(errCode(noPlayer)).toBe('notFound');
  });

  it('Ansicht teilen: Zoom nur bei SL-Fokus', async () => {
    const { g, a } = await setup();
    const made = await g.act({ type: 'scene.create', name: 'Höhle' }, (m) => m.type === 'upsert');
    const sceneId = (made as { item: { id: string } }).item.id;
    await g.act({ type: 'scene.activate', id: sceneId }, (m) => m.type === 'upsert');
    const ping = a.next((m) => m.type === 'ping');
    g.send({ type: 'map.ping', sceneId, x: 10, y: 20, focus: true, zoom: 1.5 });
    expect(await ping).toMatchObject({ focus: true, zoom: 1.5 });
  });
});
