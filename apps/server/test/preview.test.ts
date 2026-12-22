import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ServerMessage, Snapshot } from '@vtt/shared';
import { WS_MAX_PER_VIEWER } from '../src/rooms';
import {
  Client,
  createAdventure,
  joinPlayer,
  setupGm,
  startServer,
  type Agent,
  type Server,
} from './helpers';

/* Spieleransicht der SL (#104): gleicher Filter wie beim Spieler, nur lesen, nur für die SL. */

let srv: Server;
const open: Client[] = [];

beforeEach(async () => {
  srv = await startServer();
});
afterEach(async () => {
  open.splice(0).forEach((c) => c.close());
  await srv.close();
});

const up = (kind: string) => (m: ServerMessage) => m.type === 'upsert' && m.kind === kind;
const isError = (m: ServerMessage) => m.type === 'error';

async function connect(advId: string, agent: Agent, as?: string): Promise<Client> {
  const c = await Client.connect(srv.base, advId, agent, as);
  open.push(c);
  return c;
}

async function setup() {
  const gm = await setupGm(srv.base);
  // Beispielinhalte: verstecktes Monster, Notizen, Handouts.
  const adv = await createAdventure(gm, true);
  const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
  const kim = await joinPlayer(srv.base, adv.inviteToken, 'Kim');
  const g = await connect(adv.id, gm);
  const idOf = (name: string) => g.state.players.find((p) => p.name === name)!.id;
  return { gm, adv, alex, kim, g, alexId: idOf('Alex'), kimId: idOf('Kim') };
}

/** Alles, was sich zwischen zwei Verbindungen derselben Sicht unterscheiden darf. */
function comparable({ me: _me, serverTime: _t, online: _o, macros: _m, ...rest }: Snapshot) {
  return rest;
}

describe('Spieleransicht der Spielleitung', () => {
  it('zeigt der SL genau den Zustand, den der Spieler bekommt', async () => {
    const { gm, adv, alex, alexId } = await setup();
    const a = await connect(adv.id, alex);
    const view = await connect(adv.id, gm, alexId);
    expect(comparable(view.state)).toEqual(comparable(a.state));
    expect(view.state.me).toEqual({
      role: 'player',
      playerId: alexId,
      name: 'Alex',
      preview: alexId,
    });
    expect(view.state.adventure.inviteToken).toBeUndefined();
    expect(view.state.notes).toEqual([]);
    expect(view.state.tokens.some((t) => t.hidden)).toBe(false);
  });

  it('bekommt Änderungen live nach dem Filter dieses Spielers', async () => {
    const { gm, adv, g, alexId, kimId } = await setup();
    const view = await connect(adv.id, gm, alexId);
    const handout = (title: string, playerId: string) => async () => {
      const made = (await g.act(
        { type: 'handout.create', title, body: 'x', assetId: null },
        up('handout'),
      )) as unknown as { item: { id: string } };
      await g.act(
        {
          type: 'handout.update',
          id: made.item.id,
          visibility: 'some',
          playerIds: [playerId],
        },
        up('handout'),
      );
    };
    const since = view.messages.length;
    await handout('Nur für Kim', kimId)();
    await handout('Nur für Alex', alexId)();
    g.send({ type: 'dice.roll', expression: '1W20', hidden: true });
    const got = JSON.stringify(await view.settle(since));
    expect(got).toContain('Nur für Alex');
    expect(got).not.toContain('Nur für Kim');
    expect(got).not.toContain('"type":"message"');
  });

  it('nimmt keine Aktion an, auch keine sonst erlaubte', async () => {
    const { gm, adv, g, alexId } = await setup();
    const view = await connect(adv.id, gm, alexId);
    const since = g.messages.length;
    for (const msg of [
      { type: 'dice.roll', expression: '1W20', hidden: false },
      { type: 'history.undo' },
      { type: 'rights.update', rights: { draw: false } },
    ] as const)
      expect(await view.act(msg, isError)).toMatchObject({ code: 'previewReadOnly' });
    const after = await g.settle(since);
    expect(after.filter((m) => m.type === 'message' || m.type === 'upsert')).toEqual([]);
  });

  it('steht nur der SL des Abenteuers offen und nur für dessen Spieler', async () => {
    const { gm, adv, alex, kimId, alexId } = await setup();
    const other = await createAdventure(gm);
    await expect(connect(adv.id, alex, kimId)).rejects.toThrow('closed 4401');
    await expect(connect(adv.id, alex, alexId)).rejects.toThrow('closed 4401');
    await expect(connect(adv.id, gm, 'unbekannt')).rejects.toThrow('closed 4401');
    await expect(connect(adv.id, gm, '')).rejects.toThrow('closed 4401');
    await expect(connect(other.id, gm, alexId)).rejects.toThrow('closed 4401');
    expect((await alex.get(`/api/adventures/${adv.id}/log?as=${kimId}`)).status).toBe(404);
    expect((await gm.get(`/api/adventures/${adv.id}/log?as=unbekannt`)).status).toBe(404);
  });

  it('meldet den Spieler nicht als anwesend und belegt keinen seiner Plätze', async () => {
    const { gm, adv, alex, g, alexId } = await setup();
    const views = await Promise.all(
      Array.from({ length: WS_MAX_PER_VIEWER }, () => connect(adv.id, gm, alexId)),
    );
    expect(views[0]!.state.online).toEqual(['gm']);
    const here = g.next((m) => m.type === 'presence' && m.online.includes(alexId));
    await connect(adv.id, alex);
    await here;
  });

  it('gibt die Makroleiste des Spielers nicht heraus', async () => {
    const { gm, adv, alex, alexId } = await setup();
    const a = await connect(adv.id, alex);
    const view = await connect(adv.id, gm, alexId);
    const macro = { kind: 'command' as const, label: 'Geheimes Makro', text: 'Hallo' };
    const since = view.messages.length;
    await a.act(
      { type: 'macro.set', slot: 0, macro },
      (m) => m.type === 'macros' || m.type === 'error',
    );
    expect(a.messages.at(-1)!.type).toBe('macros');
    expect(JSON.stringify(await view.settle(since))).not.toContain('Geheimes Makro');
    expect(JSON.stringify((await connect(adv.id, gm, alexId)).state)).not.toContain(
      'Geheimes Makro',
    );
  });

  it('filtert Kartenbild und Protokoll-Export wie beim Spieler', async () => {
    const { gm, adv, alex, g, alexId } = await setup();
    const active = g.state.scenes.find((s) => s.id === g.state.adventure.activeSceneId)!;
    g.send({ type: 'fog.update', sceneId: active.id, enabled: true });
    g.send({ type: 'dice.roll', expression: '1W20', hidden: true });
    await g.settle(0);
    const bytes = async (agent: Agent, query = '') => {
      const r = await agent.get(`/api/assets/${active.mapAssetId}${query}`);
      expect(r.status).toBe(200);
      return Buffer.from(await r.raw.arrayBuffer());
    };
    const seen = await bytes(gm, `?as=${alexId}`);
    expect(seen.equals(await bytes(alex))).toBe(true);
    expect(seen.equals(await bytes(gm))).toBe(false);

    const log = async (agent: Agent, query = '') =>
      (await agent.get(`/api/adventures/${adv.id}/log${query}`)).json.messages;
    expect(await log(gm, `?as=${alexId}`)).toEqual(await log(alex));
    expect((await log(gm)).length).toBeGreaterThan((await log(alex)).length);
  });

  it('endet, wenn die SL den Spieler entfernt', async () => {
    const { gm, adv, g, alexId } = await setup();
    const view = await connect(adv.id, gm, alexId);
    g.send({ type: 'player.remove', id: alexId });
    expect(await view.closed).toBe(4403);
  });
});
