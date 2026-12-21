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

const tokenOf = (m: ServerMessage): Token | null =>
  m.type === 'upsert' && m.kind === 'token' ? (m.item as Token) : null;

async function setup() {
  const gm = await setupGm(srv.base);
  const adv = await createAdventure(gm, true);
  const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
  const g = await Client.connect(srv.base, adv.id, gm);
  const a = await Client.connect(srv.base, adv.id, alex);
  open.push(g, a);
  const sceneId = g.state.adventure.activeSceneId!;
  const create = async (name: string, extra: { stance?: Token['stance']; hidden?: boolean }) =>
    tokenOf(
      await g.act(
        {
          type: 'token.create',
          sceneId,
          name,
          assetId: null,
          color: '#445566',
          x: 175,
          y: 175,
          size: 1,
          hidden: false,
          ownerPlayerId: null,
          ...extra,
        },
        (m) => tokenOf(m)?.name === name,
      ),
    )!;
  return { gm, adv, g, a, create };
}

describe('Haltung (Ringfarbe)', () => {
  it('ist ohne Angabe „none“ und lässt sich ändern, Spieler sehen sie', async () => {
    const { g, a, create } = await setup();
    const tok = await create('Wache', {});
    expect(tok.stance).toBe('none');
    const seen = a.next((m) => tokenOf(m)?.id === tok.id && tokenOf(m)?.stance === 'friend');
    g.send({ type: 'token.update', id: tok.id, stance: 'friend' });
    await expect(seen).resolves.toBeTruthy();
  });

  it('versteckte Feinde bleiben den Spielern verborgen', async () => {
    const { g, a, create } = await setup();
    const tok = await create('Meuchler', { stance: 'foe', hidden: true });
    expect(tok.stance).toBe('foe');
    await g.settle(g.messages.length - 1);
    expect(a.messages.some((m) => tokenOf(m)?.id === tok.id)).toBe(false);
  });

  it('Spieler dürfen sie nicht setzen', async () => {
    const { a, create } = await setup();
    const tok = await create('Wache', {});
    const res = await a.act(
      { type: 'token.update', id: tok.id, stance: 'foe' },
      (m) => m.type === 'error',
    );
    expect(res.type).toBe('error');
  });

  it('übersteht Export und Import', async () => {
    const { gm, adv, create } = await setup();
    await create('Räuber', { stance: 'foe' });
    const exp = await gm.get(`/api/adventures/${adv.id}/export`);
    const form = new FormData();
    form.append(
      'file',
      new Blob([new Uint8Array(await exp.raw.arrayBuffer())], { type: 'application/zip' }),
      'x.zip',
    );
    const imp = await gm.request('POST', '/api/import', form);
    const g2 = await Client.connect(srv.base, imp.json.adventure.id, gm);
    open.push(g2);
    expect(g2.state.tokens.find((t) => t.name === 'Räuber')?.stance).toBe('foe');
  });
});
