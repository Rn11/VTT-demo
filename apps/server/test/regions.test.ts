import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_TRAP,
  newRegionInput,
  type Message,
  type Region,
  type Scene,
  type ServerMessage,
  type Token,
} from '@vtt/shared';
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

const tokOf = (m: ServerMessage): Token | null =>
  m.type === 'upsert' && m.kind === 'token' ? (m.item as Token) : null;
const sceneOf = (m: ServerMessage): Scene | null =>
  m.type === 'upsert' && m.kind === 'scene' ? (m.item as Scene) : null;
const msgOf = (m: ServerMessage): Message | null => (m.type === 'message' ? m.item : null);

const rect = (x0: number, y0: number, x1: number, y1: number) => [x0, y0, x1, y0, x1, y1, x0, y1];

async function setup() {
  const gm = await setupGm(srv.base);
  const adv = await createAdventure(gm, true);
  const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
  const g = await Client.connect(srv.base, adv.id, gm);
  const a = await Client.connect(srv.base, adv.id, alex);
  open.push(g, a);
  const sceneId = g.state.adventure.activeSceneId!;
  g.send({ type: 'fog.update', sceneId, enabled: false });
  await g.settle(g.messages.length);
  const makeToken = async (name: string, owner: string | null) =>
    tokOf(
      await g.act(
        {
          type: 'token.create',
          sceneId,
          name,
          assetId: null,
          color: '#aa3333',
          x: 100,
          y: 100,
          size: 1,
          hidden: false,
          ownerPlayerId: owner,
        },
        (m) => tokOf(m)?.name === name,
      ),
    )!;
  const ada = await makeToken('Ada', a.state.me.playerId!);
  const orc = await makeToken('Ork', null);
  const save = async (region: Partial<Region> & { name: string }, points: number[]) => {
    const scene = sceneOf(
      await g.act(
        { type: 'region.save', sceneId, region: { ...newRegionInput(points, ''), ...region } },
        (m) => !!sceneOf(m)?.regions.some((r) => r.name === region.name),
      ),
    )!;
    return scene.regions.find((r) => r.name === region.name)!;
  };
  const move = (c: Client, t: Token, x: number, y = 100) =>
    c.act(
      { type: 'token.move', id: t.id, x, y },
      (m) => m.type === 'error' || (tokOf(m)?.id === t.id && tokOf(m)!.x === x),
    );
  return { g, a, ada, orc, sceneId, save, move };
}

describe('Regionen', () => {
  it('Spieler sehen nur sichtbare Regionen ohne Fallenwerte und dürfen nichts ändern', async () => {
    const { g, a, sceneId, save } = await setup();
    const pScene = a.next((m) => (sceneOf(m)?.regions.length ?? 0) === 1);
    await save({ name: 'Geröll' }, rect(0, 0, 50, 50));
    await save(
      { name: 'Grube', effect: 'trap', visible: false, trap: DEFAULT_TRAP },
      rect(200, 0, 300, 200),
    );
    await save({ name: 'Tor', effect: 'teleport', visible: true }, rect(400, 0, 450, 50));
    await a.settle(a.messages.length);
    expect(sceneOf(await pScene)!.regions.map((r) => r.name)).toEqual(['Geröll']);
    const last = [...a.messages].reverse().map(sceneOf).find(Boolean)!;
    expect(last.regions.map((r) => r.name)).toEqual(['Geröll', 'Tor']);
    expect(JSON.stringify(a.messages)).not.toContain('Grube');
    const gmScene = [...g.messages].reverse().map(sceneOf).find(Boolean)!;
    expect(gmScene.regions).toHaveLength(3);
    const err = await a.act(
      { type: 'region.save', sceneId, region: newRegionInput(rect(0, 0, 9, 9), 'x') },
      (m) => m.type === 'error',
    );
    expect(err.type === 'error' && err.code).toBe('forbidden');
  });

  it('Falle löst beim Betreten aus: Rettungswurf, einmalig, danach sichtbar', async () => {
    const { g, a, ada, orc, save, move } = await setup();
    const trap = await save(
      { name: 'Grube', effect: 'trap', visible: false, trap: { ...DEFAULT_TRAP, damage: '1d6' } },
      rect(200, 0, 300, 200),
    );
    const since = a.messages.length;
    // Durch die Falle hindurch (im Vorbeigehen).
    await move(a, ada, 400);
    const seen = await a.settle(since, 300);
    const trapMsg = seen.map(msgOf).find((m) => m?.i18n?.key === 'logTrap')!;
    expect(trapMsg.save!.targets[0]).toMatchObject({ tokenId: ada.id, outcome: 'pending' });
    expect(trapMsg.save!.dc).toBe(13);
    // Einmalig: jetzt sichtbar und entschärft.
    const pScene = seen.map(sceneOf).filter(Boolean).at(-1)!;
    expect(pScene.regions.map((r) => r.name)).toEqual(['Grube']);
    expect(pScene.regions[0]!.trap).toBeNull();
    const gScene = [...g.messages].reverse().map(sceneOf).find(Boolean)!;
    expect(gScene.regions.find((r) => r.id === trap.id)!.trap!.armed).toBe(false);
    // Entschärft: der Ork löst nichts mehr aus.
    const gSince = g.messages.length;
    await move(g, orc, 250);
    const after = (await g.settle(gSince)).map(msgOf).filter(Boolean);
    expect(after.some((m) => m!.i18n?.key === 'logTrap')).toBe(false);
  });

  it('NSC würfeln den Rettungswurf der Falle sofort', async () => {
    const { g, orc, save, move } = await setup();
    await save(
      { name: 'Nadel', effect: 'trap', trap: { ...DEFAULT_TRAP, once: false, damage: '' } },
      rect(200, 0, 300, 200),
    );
    const since = g.messages.length;
    await move(g, orc, 250);
    const msgs = (await g.settle(since, 300)).map(msgOf).filter(Boolean);
    const last = msgs.filter((m) => m!.i18n?.key === 'logTrap').at(-1)!;
    expect(last.save!.targets[0]!.outcome).not.toBe('pending');
  });

  it('Teleport setzt die Figur in die Ziel-Region', async () => {
    const { a, ada, save, move } = await setup();
    const exit = await save({ name: 'Ausgang' }, rect(1000, 1000, 1100, 1100));
    await save({ name: 'Treppe', effect: 'teleport', targetId: exit.id }, rect(300, 0, 400, 200));
    const since = a.messages.length;
    await move(a, ada, 350);
    const toks = (await a.settle(since, 300)).map(tokOf).filter(Boolean);
    expect(toks.at(-1)).toMatchObject({ x: 1050, y: 1050 });
  });

  it('Falle mit ungültigem Würfelausdruck wird abgelehnt', async () => {
    const { g, sceneId } = await setup();
    const err = await g.act(
      {
        type: 'region.save',
        sceneId,
        region: {
          ...newRegionInput(rect(0, 0, 50, 50), 'x'),
          effect: 'trap',
          trap: { ...DEFAULT_TRAP, damage: 'abc' },
        },
      },
      (m) => m.type === 'error',
    );
    expect(err.type === 'error' && err.code).toBe('diceExpression');
  });
});
