import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Boundary, ClientMessage, ServerMessage } from '@vtt/shared';
import { Client, createAdventure, joinPlayer, setupGm, startServer, type Server } from './helpers';

/* Sicherheitswerkzeuge (#164): X-Karte ohne Absender nur an die SL, Linien und Schleier für alle. */

let srv: Server;
const open: Client[] = [];

beforeEach(async () => {
  srv = await startServer();
});
afterEach(async () => {
  open.splice(0).forEach((c) => c.close());
  await srv.close();
});

const isCard = (m: ServerMessage) => m.type === 'safety.card';
const isSent = (m: ServerMessage) => m.type === 'safety.sent';
const cardOf = (list: ServerMessage[]) =>
  list.flatMap((m) => (m.type === 'safety.card' ? [m.card] : [])).at(-1);
const listOf = (m: ServerMessage): Boundary[] => (m.type === 'boundaries' ? m.state : []);

async function setup() {
  const gm = await setupGm(srv.base);
  const adv = await createAdventure(gm);
  const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
  const kim = await joinPlayer(srv.base, adv.inviteToken, 'Kim');
  const connect = async (agent: typeof gm, as?: string) => {
    const c = await Client.connect(srv.base, adv.id, agent, as);
    open.push(c);
    return c;
  };
  const g = await connect(gm);
  const a = await connect(alex);
  const k = await connect(kim);
  // Anwesenheitsmeldungen vom Verbinden abwarten.
  await g.settle(0);
  const fails = async (c: Client, msg: ClientMessage) => {
    const m = await c.act(msg, (x) => x.type === 'error');
    return m.type === 'error' ? m.code : null;
  };
  const list = async (c: Client, msg: ClientMessage) =>
    listOf(await c.act(msg, (m) => m.type === 'boundaries'));
  return { gm, adv, alex, g, a, k, connect, fails, list };
}

describe('X-Karte', () => {
  it('erreicht nur die SL und nennt nicht, von wem sie kommt', async () => {
    const { g, a, k } = await setup();
    const [gFrom, kFrom] = [g.messages.length, k.messages.length];
    const aFrom = a.messages.length;
    await a.act({ type: 'safety.card', pause: false }, isSent);
    const seen = await g.settle(gFrom);
    expect(seen).toEqual([
      { type: 'safety.card', card: { at: expect.any(Number) as number, pause: false } },
    ]);
    expect(await k.settle(kFrom)).toEqual([]);
    // Auch der Absender bekommt nur die Quittung.
    expect(a.messages.slice(aFrom)).toEqual([{ type: 'safety.sent' }]);
  });

  it('hält auf Wunsch an; für die Mitspieler eine Pause wie jede andere', async () => {
    const { g, a, k } = await setup();
    const from = k.messages.length;
    await a.act({ type: 'safety.card', pause: true }, isSent);
    const seen = await k.settle(from);
    expect(seen).toHaveLength(1);
    expect(seen[0]).toMatchObject({ type: 'upsert', kind: 'adventure', item: { paused: true } });
    expect(cardOf(g.messages)).toMatchObject({ pause: true });
    // Zweite Karte ohne Wunsch nach Pause hebt nichts auf.
    await a.act({ type: 'safety.card', pause: false }, isSent);
    await g.settle(0);
    expect(cardOf(g.messages)).toMatchObject({ pause: true });
  });

  it('schlägt bei Wiederholung nicht erneut Alarm, der Wunsch nach Pause zählt aber', async () => {
    const { g, a, k } = await setup();
    const from = g.messages.length;
    const cards = async () => (await g.settle(from)).filter(isCard).length;
    await a.act({ type: 'safety.card', pause: false }, isSent);
    await a.act({ type: 'safety.card', pause: false }, isSent);
    expect(await cards()).toBe(1);
    await k.act({ type: 'safety.card', pause: true }, isSent);
    expect(await cards()).toBe(2);
  });

  it('wartet auf eine abwesende SL, bis sie die Karte wegräumt', async () => {
    const { gm, g, a, connect } = await setup();
    g.close();
    await g.closed;
    await a.settle(0);
    // Eine Pause ohne SL am Tisch verriete die Karte.
    await a.act({ type: 'safety.card', pause: true }, isSent);
    const back = await connect(gm);
    await back.settle(0);
    expect(cardOf(back.messages)).toMatchObject({ pause: false });
    expect(back.state.adventure.paused).toBe(false);
    const cleared = await back.act({ type: 'safety.clear' }, isCard);
    expect(cleared).toEqual({ type: 'safety.card', card: null });
  });

  it('kommt auch in der Spieleransicht der SL an, steht aber nie im Zustand der Spieler', async () => {
    const { gm, alex, a, connect } = await setup();
    const view = await connect(gm, a.state.me.playerId!);
    await a.act({ type: 'safety.card', pause: false }, isSent);
    await view.settle(0);
    expect(cardOf(view.messages)).toMatchObject({ pause: false });
    const again = await connect(alex);
    await again.settle(0);
    expect(again.messages.some(isCard)).toBe(false);
    expect(JSON.stringify(again.state)).not.toContain('safety');
  });

  it('räumt nur die SL weg; Zuschauer zeigen keine', async () => {
    const { g, a, fails } = await setup();
    expect(await fails(a, { type: 'safety.clear' })).toBe('forbidden');
    expect(await fails(g, { type: 'safety.card', pause: false })).toBe('forbidden');
    await g.act(
      { type: 'player.update', id: a.state.me.playerId!, spectator: true },
      (m) => m.type === 'upsert' && m.kind === 'player',
    );
    await a.settle(0);
    expect(await fails(a, { type: 'safety.card', pause: false })).toBe('spectatorReadOnly');
  });

  it('steht auch im ausführlichen Serverprotokoll nicht', async () => {
    const { a, fails } = await setup();
    const lines: unknown[] = [];
    srv.app.log.debug = ((...args: unknown[]) => void lines.push(args)) as never;
    await a.act({ type: 'chat.send', text: 'Hallo' }, (m) => m.type === 'message');
    await a.act({ type: 'safety.card', pause: true }, isSent);
    expect(await fails(a, { type: 'safety.clear' })).toBe('forbidden');
    expect(await fails(a, { type: 'safety.add', kind: 'line', text: ' ' })).toBe('invalidInput');
    await a.settle(0);
    expect(lines).toHaveLength(1);
    expect(JSON.stringify(lines)).toContain('chat.send');
    expect(JSON.stringify(lines)).not.toContain('safety');
  });
});

describe('Linien und Schleier', () => {
  it('alle ergänzen ohne Namen und sehen dasselbe, nur die SL ändert und löscht', async () => {
    const { g, a, k, fails, list } = await setup();
    const told = k.next((m) => m.type === 'boundaries');
    const [entry] = await list(a, { type: 'safety.add', kind: 'line', text: '  Spinnen ' });
    expect(entry).toEqual({ id: expect.any(String) as string, kind: 'line', text: 'Spinnen' });
    expect(listOf(await told)).toEqual([entry]);
    const id = entry!.id;
    expect(await fails(a, { type: 'safety.set', id, text: 'x' })).toBe('forbidden');
    expect(await fails(a, { type: 'safety.remove', id })).toBe('forbidden');
    expect(await list(g, { type: 'safety.set', id, text: 'Große Spinnen' })).toEqual([
      { id, kind: 'line', text: 'Große Spinnen' },
    ]);
    expect(await list(g, { type: 'safety.remove', id })).toEqual([]);
    expect(await fails(g, { type: 'safety.remove', id })).toBe('notFound');
  });

  it('bleibt über Export und Import erhalten, die Kopie für eine neue Runde beginnt leer', async () => {
    const { gm, adv, a, alex, connect, list } = await setup();
    await list(a, { type: 'safety.add', kind: 'veil', text: 'Folter' });
    const again = await connect(alex);
    expect(again.state.boundaries).toMatchObject([{ kind: 'veil', text: 'Folter' }]);

    const zip = await fetch(`${srv.base}/api/adventures/${adv.id}/export`, {
      headers: { cookie: gm.cookieHeader },
    });
    const form = new FormData();
    form.append('file', await zip.blob(), 'export.zip');
    const imported = await gm.request('POST', '/api/import', form);
    const copied = await gm.post(`/api/adventures/${adv.id}/copy`, { name: 'Neue Runde' });
    const stateOf = async (id: string) => {
      const c = await Client.connect(srv.base, id, gm);
      open.push(c);
      return c.state.boundaries;
    };
    expect(await stateOf(imported.json.adventure.id as string)).toMatchObject([{ text: 'Folter' }]);
    expect(await stateOf(copied.json.adventure.id as string)).toEqual([]);
  });
});
