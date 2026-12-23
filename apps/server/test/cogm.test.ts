import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ServerMessage } from '@vtt/shared';
import { MAX_CO_GMS } from '../src/coGm';
import {
  Agent,
  Client,
  createAdventure,
  joinPlayer,
  setupGm,
  startServer,
  type Server,
} from './helpers';

/* Zweite Spielleitung (#130): Einmal-Link, alles am Tisch außer Löschen/Export/Einladen, entziehbar. */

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

async function invite(gm: Agent, advId: string) {
  const r = await gm.post(`/api/adventures/${advId}/cogms`);
  expect(r.status).toBe(200);
  return { id: r.json.id as string, code: (r.json.path as string).replace('/cogm/', '') };
}

async function setup(samples = false) {
  const gm = await setupGm(srv.base);
  const adv = await createAdventure(gm, samples);
  const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
  const link = await invite(gm, adv.id);
  const co = new Agent(srv.base);
  expect((await co.post(`/api/cogm/${link.code}`, { name: 'Mira' })).status).toBe(200);
  return { gm, adv, alex, co, coId: link.id, code: link.code };
}

describe('Einladung', () => {
  it('gilt genau einmal und zeigt vorher das Abenteuer', async () => {
    const gm = await setupGm(srv.base);
    const adv = await createAdventure(gm);
    const { code } = await invite(gm, adv.id);
    const mira = new Agent(srv.base);
    expect((await mira.get(`/api/cogm/${code}`)).json).toEqual({
      adventureId: adv.id,
      adventureName: 'Testabenteuer',
      leads: false,
    });
    const both = await Promise.all(
      [mira, new Agent(srv.base)].map((a) => a.post(`/api/cogm/${code}`, { name: 'Mira' })),
    );
    expect(both.map((r) => r.status).sort()).toEqual([200, 404]);
    expect((await new Agent(srv.base).get(`/api/cogm/${code}`)).json.code).toBe('coGmInvalid');
  });

  it('wird vom Besitzer beim Ausprobieren nicht verbraucht', async () => {
    const gm = await setupGm(srv.base);
    const adv = await createAdventure(gm);
    const { code } = await invite(gm, adv.id);
    expect((await gm.get(`/api/cogm/${code}`)).json.leads).toBe(true);
    expect((await gm.post(`/api/cogm/${code}`, { name: 'Ich' })).status).toBe(200);
    expect((await new Agent(srv.base).get(`/api/cogm/${code}`)).status).toBe(200);
  });

  it('läuft ab, ist zurückziehbar und in der Zahl begrenzt', async () => {
    const gm = await setupGm(srv.base);
    const adv = await createAdventure(gm);
    const url = `/api/adventures/${adv.id}/cogms`;
    const old = await invite(gm, adv.id);
    srv.db.prepare('UPDATE co_gms SET expires_at = 1 WHERE id = ?').run(old.id);
    const guest = new Agent(srv.base);
    expect((await guest.post(`/api/cogm/${old.code}`, { name: 'Mira' })).status).toBe(404);

    const links = [];
    for (let i = 0; i < MAX_CO_GMS; i++) links.push(await invite(gm, adv.id));
    const full = await gm.post(url);
    expect([full.status, full.json.code]).toEqual([409, 'tooManyCoGms']);
    expect((await gm.request('DELETE', `${url}/${links[0]!.id}`)).status).toBe(200);
    expect((await guest.get(`/api/cogm/${links[0]!.code}`)).status).toBe(404);
    expect((await gm.get(url)).json.coGms).toHaveLength(MAX_CO_GMS - 1);
  });
});

describe('Rechte', () => {
  it('sieht Geheimes und handelt als SL, aber ohne Einladungslink', async () => {
    const { adv, co, gm } = await setup(true);
    const g = await connect(adv.id, gm);
    const c = await connect(adv.id, co);
    expect(c.state.me).toEqual({ role: 'gm', playerId: null, name: 'Mira', coGm: true });
    expect(c.state.notes).toEqual(g.state.notes);
    expect(c.state.tokens).toEqual(g.state.tokens);
    expect(c.state.tokens.some((t) => t.hidden)).toBe(true);
    expect(c.state.adventure.inviteToken).toBeUndefined();
    expect(g.state.adventure.inviteToken).toBe(adv.inviteToken);

    // Auch spätere Änderungen am Abenteuer verraten ihn nicht.
    const heard = c.next(up('adventure'));
    await gm.post(`/api/adventures/${adv.id}/invite`);
    expect(JSON.stringify(await heard)).not.toContain('inviteToken');

    const made = g.next(up('scene'));
    c.send({ type: 'scene.create', name: 'Keller' });
    expect(await made).toMatchObject({ item: { name: 'Keller' } });
  });

  it('darf nicht löschen, exportieren, kopieren, umbenennen, einladen oder in die Bibliothek', async () => {
    const { adv, co, coId, gm } = await setup();
    const c = await connect(adv.id, co);
    const base = `/api/adventures/${adv.id}`;
    const playerId = c.state.players[0]!.id;
    const denied: [string, string, unknown?][] = [
      ['DELETE', base],
      ['PATCH', base, { name: 'Meins' }],
      ['GET', `${base}/export`],
      ['POST', `${base}/copy`, { name: 'Kopie' }],
      ['POST', `${base}/invite`, {}],
      ['POST', `${base}/players/${playerId}/link`, {}],
      ['GET', `${base}/cogms`],
      ['POST', `${base}/cogms`, {}],
      ['DELETE', `${base}/cogms/${coId}`],
      ['GET', `${base}/library`],
      ['POST', `${base}/library/x`, {}],
      ['GET', `${base}/library-prefabs`],
      ['POST', `${base}/library-prefabs/x`, {}],
      ['GET', '/api/adventures'],
    ];
    for (const [method, url, body] of denied)
      expect([method, url, (await co.request(method, url, body)).status]).toEqual([
        method,
        url,
        401,
      ]);
    expect((await gm.get(`${base}/cogms`)).json.coGms).toHaveLength(1);
  });

  it('darf Dateien anlegen und löschen, nur in diesem Abenteuer', async () => {
    const { adv, co, gm } = await setup();
    const other = await createAdventure(gm);
    const made = await co.post(`/api/adventures/${adv.id}/portraits/skeleton`);
    expect(made.status).toBe(200);
    const id = made.json.asset.id as string;
    expect((await co.get(`/api/assets/${id}`)).status).toBe(200);
    expect((await co.request('DELETE', `/api/adventures/${adv.id}/assets/${id}`)).status).toBe(200);
    expect((await co.post(`/api/adventures/${other.id}/portraits/skeleton`)).status).toBe(401);
    expect((await co.get(`/api/adventures/${other.id}/access`)).json.role).toBeNull();
    // Cookie eines Abenteuers öffnet kein anderes.
    const token = co.cookies.get(`vtt_c_${adv.id}`)!;
    co.cookies.set(`vtt_c_${other.id}`, token);
    expect((await co.get(`/api/adventures/${other.id}/access`)).json.role).toBeNull();
  });

  it('hat eine eigene Makroleiste und zählt für Spieler als Spielleitung', async () => {
    const { adv, co, gm, alex } = await setup();
    const a = await connect(adv.id, alex);
    const present = a.next((m) => m.type === 'presence');
    const c = await connect(adv.id, co);
    const online = ((await present) as { online: string[] }).online;
    expect(online).toHaveLength(2);
    expect(online).toContain('gm');
    const g = await connect(adv.id, gm);
    const since = g.messages.length;
    const macro = { kind: 'roll', label: 'W20', expression: '1W20' } as never;
    await c.act({ type: 'macro.set', slot: 0, macro }, (m) => m.type === 'macros' || isError(m));
    expect((await g.settle(since)).filter((m) => m.type === 'macros')).toEqual([]);
    expect(JSON.stringify(a.messages)).not.toContain('Mira');
  });

  it('nennt den Tisch auf der Startseite', async () => {
    const { adv, co, alex } = await setup();
    const table = { id: adv.id, name: 'Testabenteuer' };
    expect((await co.get('/api/me')).json.tables).toEqual([
      { ...table, playerName: 'Mira', coGm: true },
    ]);
    expect((await alex.get('/api/me')).json.tables).toEqual([{ ...table, playerName: 'Alex' }]);
  });

  it('verwaltet nur der Besitzer, Spieler nie', async () => {
    const { adv, alex, coId } = await setup();
    const url = `/api/adventures/${adv.id}/cogms`;
    expect((await alex.get(url)).status).toBe(401);
    expect((await alex.post(url)).status).toBe(401);
    expect((await alex.request('DELETE', `${url}/${coId}`)).status).toBe(401);
  });
});

describe('Entziehen', () => {
  it('beendet Verbindung und Spieleransicht sofort und sperrt jeden Zugang', async () => {
    const { adv, co, coId, gm } = await setup();
    const g = await connect(adv.id, gm);
    const c = await connect(adv.id, co);
    const view = await connect(adv.id, co, g.state.players[0]!.id);
    const own = await connect(adv.id, gm, g.state.players[0]!.id);
    const since = g.messages.length;
    const gone = gm.request('DELETE', `/api/adventures/${adv.id}/cogms/${coId}`);
    expect((await gone).status).toBe(200);
    expect(await c.closed).toBe(4403);
    expect(await view.closed).toBe(4403);
    expect((await co.get(`/api/adventures/${adv.id}/access`)).json.role).toBeNull();
    expect((await co.post(`/api/adventures/${adv.id}/portraits/skeleton`)).status).toBe(401);
    await expect(Client.connect(srv.base, adv.id, co)).rejects.toThrow('4401');
    // Besitzer samt seiner Ansicht bleibt.
    own.messages.length = 0;
    await g.act({ type: 'scene.create', name: 'Danach' }, up('scene'));
    expect((await g.settle(since)).some(up('scene'))).toBe(true);
  });

  it('nimmt nach dem Entzug keine Aktion mehr an, auch wenn der Browser offen lässt', async () => {
    const { adv, co, coId, gm } = await setup();
    const g = await connect(adv.id, gm);
    const c = await connect(adv.id, co);
    const conn = srv.rooms.connections(adv.id).find((x) => x.viewer.coGmId === coId)!;
    const since = g.messages.length;
    // Schließen begonnen, Bestätigung steht noch aus: Nachricht kommt trotzdem an.
    conn.ws.close(4403);
    conn.ws.emit('message', JSON.stringify({ type: 'scene.create', name: 'Zu spät' }), false);
    await c.closed;
    expect(JSON.stringify(await g.settle(since))).not.toContain('Zu spät');
  });

  it('verwirft einen Upload, der beim Entzug noch läuft', async () => {
    const { adv, co, coId, gm } = await setup();
    const head = '--x\r\nContent-Disposition: form-data; name="file"; filename="a.png"\r\n';
    const body = new ReadableStream<Uint8Array>({
      async start(ctl) {
        const put = (text: string) => ctl.enqueue(new TextEncoder().encode(text));
        put(`${head}Content-Type: image/png\r\n\r\nabc`);
        await new Promise((r) => setTimeout(r, 150));
        await gm.request('DELETE', `/api/adventures/${adv.id}/cogms/${coId}`);
        put('\r\n--x--\r\n');
        ctl.close();
      },
    });
    const res = await fetch(`${srv.base}/api/adventures/${adv.id}/assets`, {
      method: 'POST',
      headers: { cookie: co.cookieHeader, 'content-type': 'multipart/form-data; boundary=x' },
      body,
      duplex: 'half',
    } as RequestInit);
    expect(res.status).toBe(401);
  });

  it('lässt einen Spieler, der mitleitete, wieder Spieler sein', async () => {
    const { adv, gm, alex } = await setup();
    const { id, code } = await invite(gm, adv.id);
    await alex.post(`/api/cogm/${code}`, { name: 'Alex' });
    expect((await alex.get(`/api/adventures/${adv.id}/access`)).json.role).toBe('gm');
    await gm.request('DELETE', `/api/adventures/${adv.id}/cogms/${id}`);
    expect((await alex.get(`/api/adventures/${adv.id}/access`)).json.role).toBe('player');
  });

  it('löscht die Zugänge mit dem Abenteuer', async () => {
    const { adv, gm } = await setup();
    await gm.request('DELETE', `/api/adventures/${adv.id}`);
    expect(srv.db.prepare('SELECT COUNT(*) AS n FROM co_gms').get()).toEqual({ n: 0 });
  });
});
