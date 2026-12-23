import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import sharp from 'sharp';
import {
  darkKey,
  darkView,
  sightEyes,
  type ClientMessage,
  type Scene,
  type ServerMessage,
  type Token,
} from '@vtt/shared';
import {
  Client,
  createAdventure,
  joinPlayer,
  setupGm,
  startServer,
  type Agent,
  type Server,
} from './helpers';

let srv: Server;
const open: Client[] = [];
beforeEach(async () => {
  srv = await startServer();
});
afterEach(async () => {
  open.splice(0).forEach((c) => c.close());
  await srv.close();
});

type Upsert = Extract<ServerMessage, { type: 'upsert' }>;
const up = (kind: string) => (m: ServerMessage) => m.type === 'upsert' && m.kind === kind;

/** Figuren und Szene, wie der Browser sie nach allen Nachrichten kennt. */
function browserState(c: Client) {
  const tokens = new Map<string, Token>(c.state.tokens.map((t) => [t.id, t]));
  const scenes = new Map<string, Scene>(c.state.scenes.map((s) => [s.id, s]));
  for (const m of c.messages) {
    if (m.type === 'snapshot') {
      tokens.clear();
      m.state.tokens.forEach((t) => tokens.set(t.id, t));
      m.state.scenes.forEach((s) => scenes.set(s.id, s));
    } else if (m.type === 'upsert' && m.kind === 'token') tokens.set(m.item.id, m.item);
    else if (m.type === 'upsert' && m.kind === 'scene') scenes.set(m.item.id, m.item);
    else if (m.type === 'remove' && m.kind === 'token') tokens.delete(m.id);
  }
  return { tokens: [...tokens.values()], scenes };
}

/** Dunkle Karte 1000 × 400: links Ada (Ben), rechts hinter einer Wand ein beleuchteter Geheimraum. */
async function setup() {
  const gm = await setupGm(srv.base);
  const adv = await createAdventure(gm, true);
  const ben = await joinPlayer(srv.base, adv.inviteToken, 'Ben');
  const cem = await joinPlayer(srv.base, adv.inviteToken, 'Cem');
  const g = await Client.connect(srv.base, adv.id, gm);
  open.push(g);
  const pid = (name: string) => g.state.players.find((p) => p.name === name)!.id;
  const scene = g.state.scenes.find((s) => s.id === g.state.adventure.activeSceneId)!;
  const settle = () => g.settle(g.messages.length);
  for (const t of g.state.tokens) g.send({ type: 'token.delete', id: t.id });
  g.send({ type: 'fog.update', sceneId: scene.id, enabled: false });
  const mid = Math.round(scene.mapWidth / 2);
  g.send({
    type: 'scene.update',
    id: scene.id,
    darkness: 1,
  });
  g.send({
    type: 'walls.update',
    sceneId: scene.id,
    add: [mid, 0, mid, scene.mapHeight],
  });
  await settle();
  const y = Math.round(scene.mapHeight / 2);
  const cell = scene.gridSize;
  const token = async (name: string, x: number, owner: string | null, extra: object = {}) => {
    const { item } = (await g.act(
      {
        type: 'token.create',
        sceneId: scene.id,
        name,
        assetId: null,
        color: '#666666',
        x,
        y,
        size: 1,
        hidden: false,
        ownerPlayerId: owner,
      },
      (m) => up('token')(m) && ((m as Upsert).item as Token).name === name,
    )) as Upsert & { item: Token };
    if (Object.keys(extra).length)
      await g.act({ type: 'token.update', id: item.id, ...extra } as ClientMessage, up('token'));
    return item.id;
  };
  const connect = async (agent: Agent) => {
    const c = await Client.connect(srv.base, adv.id, agent);
    open.push(c);
    return c;
  };
  return { g, scene, ben, cem, pid, token, connect, settle, y, cell, mid };
}

const bright = async (agent: Agent, scene: Scene, x: number, y: number) => {
  const res = await agent.get(`/api/assets/${scene.mapAssetId}?t=${Math.random()}`);
  const { data, info } = await sharp(Buffer.from(await res.raw.arrayBuffer()))
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const i = (Math.floor(y) * info.width + Math.floor(x)) * info.channels;
  return data[i]! + data[i + 1]! + data[i + 2]! > 30;
};
const names = (c: Client) =>
  browserState(c)
    .tokens.map((t) => t.name)
    .sort();
/** Schlüssel des Dunkelbilds, wie ihn der Browser dieses Spielers rechnet. */
const keyOf = (c: Client, sceneId: string) => {
  const { tokens, scenes } = browserState(c);
  const scene = scenes.get(sceneId)!;
  return darkKey(scene, darkView(scene, tokens, sightEyes(scene, tokens, c.state.me.playerId!)));
};

describe('Mit den Augen der Gruppe', () => {
  it('Spieler ohne Figur sieht im Dunkeln nur, was die Gruppe sieht', async () => {
    const { scene, ben, cem, pid, token, connect, settle, y, cell, mid } = await setup();
    const far = mid + 4 * cell;
    await token('Geheim', far, null, { light: 2 });
    const c = await connect(cem);
    // Noch keine Figur der Gruppe: alles dunkel.
    expect(names(c)).toEqual([]);
    expect(await bright(cem, scene, far, y)).toBe(false);

    await token('Ada', 3 * cell, pid('Ben'), { darkvision: 2 });
    await settle();
    await c.settle(0);
    expect(names(c)).toEqual(['Ada']);
    expect(await bright(cem, scene, 3 * cell, y)).toBe(true);
    expect(await bright(cem, scene, far, y)).toBe(false);
    // Browser von Ben und Cem rechnen dasselbe Dunkelbild.
    const b = await connect(ben);
    expect(keyOf(c, scene.id)).toBe(keyOf(b, scene.id));
  });

  it('wechselt mit der eigenen Figur zur eigenen Sicht und zurück, ohne Lebenspunkte zu verraten', async () => {
    const { g, scene, cem, pid, token, connect, settle, cell, mid } = await setup();
    await token('Ada', 3 * cell, pid('Ben'), { darkvision: 2, hp: 7, hpMax: 9 });
    const far = mid + 4 * cell;
    await token('Geheim', far, null);
    const c = await connect(cem);
    expect(names(c)).toEqual(['Ada']);
    expect(browserState(c).tokens[0]).toMatchObject({ darkvision: 2, hp: null, hpMax: null });

    const own = await token('Cora', far + cell, pid('Cem'), { darkvision: 2 });
    await settle();
    await c.settle(0);
    expect(names(c)).toEqual(['Cora', 'Geheim']);

    g.send({ type: 'token.update', id: own, hidden: true });
    await settle();
    await c.settle(0);
    expect(names(c)).toEqual(['Ada']);
    const again = await connect(cem);
    expect(keyOf(c, scene.id)).toBe(keyOf(again, scene.id));
  });
});
