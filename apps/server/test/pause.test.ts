import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ServerMessage, Token } from '@vtt/shared';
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

const isError = (m: ServerMessage) => m.type === 'error';
const up = (kind: string) => (m: ServerMessage) => m.type === 'upsert' && m.kind === kind;
const itemOf = <T>(m: ServerMessage) => (m as unknown as { item: T }).item;

async function setup() {
  const gm = await setupGm(srv.base);
  const adv = await createAdventure(gm);
  const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
  const g = await Client.connect(srv.base, adv.id, gm);
  const active = g.next(up('adventure'));
  const sceneId = itemOf<{ id: string }>(
    await g.act({ type: 'scene.create', name: 'Gruft' }, up('scene')),
  ).id;
  await active;
  const a = await Client.connect(srv.base, adv.id, alex);
  open.push(g, a);
  const seen = a.next(up('token'));
  const token = itemOf<Token>(
    await g.act(
      {
        type: 'token.create',
        sceneId,
        name: 'Alrik',
        assetId: null,
        color: '#666666',
        x: 100,
        y: 100,
        size: 1,
        hidden: false,
        ownerPlayerId: g.state.players.find((p) => p.name === 'Alex')!.id,
      },
      up('token'),
    ),
  );
  await seen;
  const pause = async (paused: boolean) => {
    const told = a.next(up('adventure'));
    g.send({ type: 'game.pause', paused });
    return itemOf<{ paused: boolean }>(await told).paused;
  };
  return { alex, adv, g, a, token, pause };
}

describe('Spiel anhalten', () => {
  it('lehnt Züge der Spieler ab, setzt die Figur zurück und lässt Würfeln und Chat laufen', async () => {
    const { a, token, pause } = await setup();
    expect(a.state.adventure.paused).toBe(false);
    expect(await pause(true)).toBe(true);

    const reset = a.next(up('token'));
    expect(
      await a.act({ type: 'token.move', id: token.id, x: 300, y: 300 }, isError),
    ).toMatchObject({ code: 'gamePaused' });
    expect(itemOf<Token>(await reset)).toMatchObject({ x: 100, y: 100 });
    expect(
      await a.act({ type: 'token.moveMany', moves: [{ id: token.id, x: 300, y: 300 }] }, isError),
    ).toMatchObject({ code: 'gamePaused' });
    expect(await a.act({ type: 'token.undoMove', id: token.id }, isError)).toMatchObject({
      code: 'gamePaused',
    });

    const isMessage = (m: ServerMessage) => m.type === 'message';
    await a.act({ type: 'dice.roll', expression: '1W20', hidden: false }, isMessage);
    await a.act({ type: 'chat.send', text: 'Bin gleich da' }, isMessage);

    expect(await pause(false)).toBe(false);
    const moved = await a.act({ type: 'token.move', id: token.id, x: 300, y: 300 }, up('token'));
    expect(itemOf<Token>(moved)).toMatchObject({ x: 300, y: 300 });
  });

  it('SL bewegt weiter; Stand gilt auch für später Verbundene', async () => {
    const { alex, adv, g, token, pause } = await setup();
    await pause(true);
    const moved = await g.act({ type: 'token.move', id: token.id, x: 250, y: 250 }, up('token'));
    expect(itemOf<Token>(moved)).toMatchObject({ x: 250, y: 250 });
    const again = await Client.connect(srv.base, adv.id, alex);
    open.push(again);
    expect(again.state.adventure.paused).toBe(true);
  });

  it('Spieler können das Spiel weder anhalten noch fortsetzen', async () => {
    const { a, pause } = await setup();
    await pause(true);
    expect(await a.act({ type: 'game.pause', paused: false }, isError)).toMatchObject({
      code: 'forbidden',
    });
  });
});
