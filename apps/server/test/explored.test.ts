import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import sharp from 'sharp';
import { isExplored, type ServerMessage } from '@vtt/shared';
import { Client, createAdventure, joinPlayer, setupGm, startServer, type Server } from './helpers';

let srv: Server;
const open: Client[] = [];
const connect = async (...args: Parameters<typeof Client.connect>) => {
  const c = await Client.connect(...args);
  open.push(c);
  return c;
};

beforeEach(async () => {
  srv = await startServer();
});
afterEach(async () => {
  open.splice(0).forEach((c) => c.close());
  await srv.close();
});

type ExploredMsg = Extract<ServerMessage, { type: 'explored' }>;
const isExploredMsg = (m: ServerMessage): m is ExploredMsg => m.type === 'explored';
const isUp = (m: ServerMessage) => m.type === 'upsert';

const pixelAt = async (res: { raw: Response }, x: number, y: number) => {
  const { data, info } = await sharp(Buffer.from(await res.raw.arrayBuffer()))
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const i = (Math.floor(y) * info.width + Math.floor(x)) * info.channels;
  return [data[i]!, data[i + 1]!, data[i + 2]!];
};

describe('Erkundeter Nebel', () => {
  it('merkt sich Gesehenes je Spieler, brennt es ins Kartenbild, SL setzt zurück', async () => {
    const gm = await setupGm(srv.base);
    const adv = await createAdventure(gm, true);
    const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
    const bea = await joinPlayer(srv.base, adv.inviteToken, 'Bea');
    const g = await connect(srv.base, adv.id, gm);
    const scene = g.state.scenes.find((sc) => sc.id === g.state.adventure.activeSceneId)!;
    const cell = scene.gridSize;
    g.send({ type: 'fog.update', sceneId: scene.id, enabled: false });
    for (const t of g.state.tokens) g.send({ type: 'token.update', id: t.id, light: 0 });
    await g.settle(g.messages.length);

    const a = await connect(srv.base, adv.id, alex);
    const b = await connect(srv.base, adv.id, bea);
    const alexId = a.state.me.playerId!;
    expect(a.state.explored ?? null).toBeNull();

    const start = { x: 3 * cell, y: 3 * cell };
    const far = { x: 12 * cell, y: 8 * cell };
    const torch = (await g.act(
      {
        type: 'token.create',
        sceneId: scene.id,
        name: 'Fackel',
        assetId: null,
        color: '#aa3333',
        ...start,
        size: 1,
        hidden: false,
        ownerPlayerId: alexId,
      },
      (m) => m.type === 'upsert' && m.kind === 'token' && m.item.name === 'Fackel',
    )) as Extract<ServerMessage, { type: 'upsert'; kind: 'token' }>;
    await g.act({ type: 'token.update', id: torch.item.id, light: 1 }, isUp);
    const first = a.next(isExploredMsg);
    await g.act({ type: 'scene.update', id: scene.id, darkness: 1 }, isUp);
    const e1 = ((await first) as ExploredMsg).explored!;
    expect(isExplored(e1, start.x, start.y)).toBe(true);
    expect(isExplored(e1, far.x, far.y)).toBe(false);

    // Figur zieht weiter: alter Ort bleibt erkundet und im Kartenbild sichtbar.
    const second = a.next(isExploredMsg);
    await g.act({ type: 'token.move', id: torch.item.id, ...far }, isUp);
    const e2 = ((await second) as ExploredMsg).explored!;
    expect(isExplored(e2, start.x, start.y)).toBe(true);
    expect(isExplored(e2, far.x, far.y)).toBe(true);
    const mapId = scene.mapAssetId!;
    const img = await alex.get(`/api/assets/${mapId}?e=1`);
    expect(await pixelAt(img, start.x, start.y)).not.toEqual([0, 0, 0]);
    const nowhere = { x: scene.mapWidth - 10, y: 10 };
    expect(await pixelAt(await alex.get(`/api/assets/${mapId}?e=2`), nowhere.x, nowhere.y)).toEqual(
      [0, 0, 0],
    );

    // Bea hat keine Figur: Sie erkundet mit den Augen der Gruppe. Die SL bekommt nichts.
    expect(b.messages.some(isExploredMsg)).toBe(true);
    const again = await connect(srv.base, adv.id, alex);
    expect(isExplored(again.state.explored!, start.x, start.y)).toBe(true);
    const bAgain = await connect(srv.base, adv.id, bea);
    expect(isExplored(bAgain.state.explored!, start.x, start.y)).toBe(true);
    expect(isExplored(bAgain.state.explored!, nowhere.x, nowhere.y)).toBe(false);
    expect(g.state.explored ?? null).toBeNull();

    // Spieler dürfen nicht zurücksetzen.
    a.send({ type: 'explored.reset', sceneId: scene.id });
    expect((await a.next((m) => m.type === 'error')).type).toBe('error');

    // SL setzt zurück: Gesehenes von gerade bleibt, der alte Ort ist wieder dunkel.
    const cleared = a.next((m) => isExploredMsg(m) && m.explored === null);
    const fresh = a.next((m) => isExploredMsg(m) && m.explored !== null);
    g.send({ type: 'explored.reset', sceneId: scene.id });
    await cleared;
    const e3 = ((await fresh) as ExploredMsg).explored!;
    expect(isExplored(e3, start.x, start.y)).toBe(false);
    expect(isExplored(e3, far.x, far.y)).toBe(true);
    expect(await pixelAt(await alex.get(`/api/assets/${mapId}?e=3`), start.x, start.y)).toEqual([
      0, 0, 0,
    ]);
  });
});
