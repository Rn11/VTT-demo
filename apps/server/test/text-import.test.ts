import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  MAX_LORE,
  TEXT_IMPORT_BYTES,
  TEXT_IMPORT_MAX,
  TEXTS_PER_ADVENTURE,
  type ServerMessage,
  type TextEntry,
} from '@vtt/shared';
import {
  Agent,
  Client,
  createAdventure,
  joinPlayer,
  setupGm,
  startServer,
  type Server,
} from './helpers';

const SECRET = 'Der Wirt ist der Mörder';

let srv: Server;
const open: Client[] = [];

beforeEach(async () => {
  srv = await startServer();
});
afterEach(async () => {
  open.splice(0).forEach((c) => c.close());
  await srv.close();
});

const entry = (patch: Partial<TextEntry> = {}): TextEntry => ({
  target: 'note',
  title: 'Geheimnis',
  folder: '',
  body: SECRET,
  ...patch,
});
const many = (n: number, patch: Partial<TextEntry> = {}) =>
  Array.from({ length: n }, (_, i) => entry({ title: `Nr. ${i}`, body: '', ...patch }));

async function setup() {
  const gm = await setupGm(srv.base);
  const adv = await createAdventure(gm);
  const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
  const connect = async (agent: Agent) => {
    const c = await Client.connect(srv.base, adv.id, agent);
    open.push(c);
    return c;
  };
  const url = `/api/adventures/${adv.id}/texts`;
  const send = (entries: unknown, agent = gm) => agent.post(url, { entries });
  return { gm, adv, alex, connect, url, send, g: await connect(gm), a: await connect(alex) };
}

const isSnapshot = (m: ServerMessage) => m.type === 'snapshot';

describe('Texte einlesen', () => {
  it('legt alles verdeckt an; Spieler bemerken nichts', async () => {
    const { alex, connect, send, g, a } = await setup();
    const since = a.messages.length;
    const told = g.next(isSnapshot);
    const r = await send([
      entry({ folder: 'Kapitel 1' }),
      entry({ target: 'handout', title: 'Brief', folder: 'Post' }),
      entry({ target: 'person', title: 'Wirt', folder: 'egal' }),
      entry({ target: 'place', title: 'Schenke' }),
    ]);
    expect(r).toMatchObject({ status: 200, json: { created: 4 } });
    const { state } = (await told) as Extract<ServerMessage, { type: 'snapshot' }>;
    expect(state.notes).toMatchObject([
      { title: 'Geheimnis', folder: 'Kapitel 1', body: SECRET, sceneId: null },
    ]);
    expect(state.handouts).toMatchObject([
      { title: 'Brief', folder: 'Post', visibility: 'none', assetId: null, playerIds: [] },
    ]);
    const lore = [...state.lore].sort((x, y) => x.name.localeCompare(y.name));
    expect(lore).toMatchObject([
      { kind: 'place', name: 'Schenke', line: '', gmText: SECRET, shown: false },
      { kind: 'person', name: 'Wirt', folder: 'egal', line: '', gmText: SECRET, shown: false },
    ]);

    expect((await a.settle(since)).filter((m) => m.type !== 'presence')).toEqual([]);
    const late = JSON.stringify((await connect(alex)).state);
    for (const word of [SECRET, 'Brief', 'Wirt', 'Schenke']) expect(late).not.toContain(word);
  });

  it('nur die Spielleitung dieses Abenteuers', async () => {
    const { alex, send, url, g } = await setup();
    expect((await send([entry()], alex)).status).toBe(401);
    expect((await send([entry()], new Agent(srv.base))).status).toBe(401);
    // Schon vor dem Einlesen der Anfrage abgewiesen, nicht erst wegen ihrer Größe.
    const big = 'x'.repeat(TEXT_IMPORT_BYTES + 1);
    expect((await new Agent(srv.base).post(url, { big })).status).toBe(401);
    expect((await g.settle(0)).some((m) => m.type === 'upsert')).toBe(false);
  });

  it('weist Ungültiges und zu Großes ab', async () => {
    const { send, gm, url } = await setup();
    for (const bad of [
      [],
      [entry({ title: '  ' })],
      [entry({ title: 'x'.repeat(121) })],
      [entry({ folder: 'x'.repeat(61) })],
      [entry({ body: 'x'.repeat(20_001) })],
      [{ ...entry(), target: 'scene' }],
      many(TEXT_IMPORT_MAX + 1),
    ])
      expect((await send(bad)).status).toBe(400);
    expect((await gm.post(url, { big: 'x'.repeat(TEXT_IMPORT_BYTES) })).status).toBe(413);
  });

  it('passt nicht alles hinein, entsteht nichts', async () => {
    const { send, connect, gm } = await setup();
    for (let n = 0; n < TEXTS_PER_ADVENTURE; n += TEXT_IMPORT_MAX)
      expect((await send(many(TEXT_IMPORT_MAX))).status).toBe(200);
    for (let n = 0; n < MAX_LORE; n += TEXT_IMPORT_MAX)
      expect((await send(many(TEXT_IMPORT_MAX, { target: 'person' }))).status).toBe(200);
    const full = await send([entry({ target: 'handout', title: 'Rest' }), entry()]);
    expect(full).toMatchObject({ status: 400, json: { code: 'tooManyTexts' } });
    const lore = await send([entry({ target: 'handout' }), entry({ target: 'place' })]);
    expect(lore).toMatchObject({ status: 400, json: { code: 'tooManyLore' } });
    expect((await connect(gm)).state.handouts).toEqual([]);
  });

  it('SQL und HTML im Text bleiben Text', async () => {
    const { send, connect, gm } = await setup();
    const title = `'); DROP TABLE notes; --`;
    const body = '<img src=x onerror=alert(1)>';
    await send([entry({ title, body })]);
    expect((await connect(gm)).state.notes).toMatchObject([{ title, body }]);
  });
});
