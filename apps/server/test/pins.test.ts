import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { newPinInput, type Scene, type ServerMessage } from '@vtt/shared';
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

const sceneOf = (m: ServerMessage): Scene | null =>
  m.type === 'upsert' && m.kind === 'scene' ? (m.item as Scene) : null;
const lastScene = (c: Client): Scene => [...c.messages].reverse().map(sceneOf).find(Boolean)!;

async function setup() {
  const gm = await setupGm(srv.base);
  const adv = await createAdventure(gm, true);
  const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
  const g = await Client.connect(srv.base, adv.id, gm);
  const a = await Client.connect(srv.base, adv.id, alex);
  open.push(g, a);
  const sceneId = g.state.adventure.activeSceneId!;
  const save = async (title: string, extra: Partial<ReturnType<typeof newPinInput>> = {}) => {
    const scene = sceneOf(
      await g.act(
        { type: 'pin.save', sceneId, pin: { ...newPinInput(10.4, 20.6), title, ...extra } },
        (m) => !!sceneOf(m)?.pins.some((p) => p.title === title),
      ),
    )!;
    return scene.pins.find((p) => p.title === title)!;
  };
  return { gm, adv, g, a, sceneId, save, srvAlex: alex };
}

describe('Kartennotizen', () => {
  it('verborgene Pins bleiben SL-Wissen, aufgedeckte sehen Spieler samt Text', async () => {
    const { g, a, save } = await setup();
    const secret = await save('Geheimtür', { text: 'Hinter dem Regal', icon: 'secret' });
    expect(secret).toMatchObject({ x: 10, y: 21, visible: false });
    await save('Halle', { text: 'Staubige Säulen', visible: true });
    await a.settle(a.messages.length);
    expect(lastScene(a).pins.map((p) => p.title)).toEqual(['Halle']);
    expect(JSON.stringify(a.messages)).not.toContain('Hinter dem Regal');
    expect(lastScene(g).pins).toHaveLength(2);

    // Aufdecken: jetzt sehen Spieler auch die Geheimtür.
    const since = a.messages.length;
    g.send({ type: 'pin.save', sceneId: lastScene(g).id, pin: { ...secret, visible: true } });
    await a.settle(since);
    expect(lastScene(a).pins.find((p) => p.id === secret.id)?.text).toBe('Hinter dem Regal');
  });

  it('nur die SL darf Pins ändern; Löschen und unbekannte IDs', async () => {
    const { g, a, sceneId, save } = await setup();
    const err = await a.act(
      { type: 'pin.save', sceneId, pin: newPinInput(0, 0) },
      (m) => m.type === 'error',
    );
    expect(err.type === 'error' && err.code).toBe('forbidden');
    const pin = await save('Altar');
    const gone = await g.act(
      { type: 'pin.remove', sceneId, id: pin.id },
      (m) => sceneOf(m)?.pins.length === 0,
    );
    expect(sceneOf(gone)!.pins).toEqual([]);
    const missing = await g.act(
      { type: 'pin.save', sceneId, pin: { ...newPinInput(0, 0), id: 'nope' } },
      (m) => m.type === 'error',
    );
    expect(missing.type === 'error' && missing.code).toBe('notFound');
  });

  it('Rückgängig nimmt einen neuen Pin wieder weg', async () => {
    const { g, save } = await setup();
    await save('Brunnen');
    const since = g.messages.length;
    g.send({ type: 'history.undo' });
    await g.settle(since);
    expect(lastScene(g).pins).toEqual([]);
  });

  it('Export/Import übernimmt Pins mit neuen IDs', async () => {
    const { gm, adv, save } = await setup();
    const pin = await save('Thron', { visible: true, text: 'Golden' });
    const exp = await gm.get(`/api/adventures/${adv.id}/export`);
    const form = new FormData();
    form.append(
      'file',
      new Blob([new Uint8Array(await exp.raw.arrayBuffer())], { type: 'application/zip' }),
      'x.zip',
    );
    const imp = await gm.request('POST', '/api/import', form);
    expect(imp.status).toBe(200);
    const g2 = await Client.connect(srv.base, imp.json.adventure.id, gm);
    open.push(g2);
    const pins = g2.state.scenes.flatMap((s) => s.pins);
    expect(pins).toHaveLength(1);
    expect(pins[0]).toMatchObject({ title: 'Thron', text: 'Golden', visible: true });
    expect(pins[0]!.id).not.toBe(pin.id);
  });

  const isHandout = (m: ServerMessage) => m.type === 'upsert' && m.kind === 'handout';
  async function withHandout() {
    const s = await setup();
    const made = await s.g.act(
      { type: 'handout.create', title: 'Geheimbrief', body: 'Unter der Brücke', assetId: null },
      isHandout,
    );
    const handoutId = (made as unknown as { item: { id: string } }).item.id;
    const pin = await s.save('Briefkasten', { visible: true, handoutId });
    await s.a.settle(0);
    return { ...s, handoutId, pin };
  }

  it('aufgedeckter Pin verrät ein Handout erst, wenn der Spieler es sehen darf', async () => {
    const { adv, g, a, handoutId, srvAlex } = await withHandout();
    expect(lastScene(a).pins).toMatchObject([{ title: 'Briefkasten', handoutId: null }]);
    expect(JSON.stringify(a.messages)).not.toContain(handoutId);
    // Auch der Gesamtzustand beim Verbinden verrät nichts.
    const again = await Client.connect(srv.base, adv.id, srvAlex);
    open.push(again);
    expect(JSON.stringify(again.state)).not.toContain(handoutId);

    const set = async (patch: object) => {
      const since = a.messages.length;
      g.send({ type: 'handout.update', id: handoutId, ...patch });
      await a.settle(since);
      return lastScene(a).pins[0]!.handoutId;
    };
    expect(await set({ visibility: 'all' })).toBe(handoutId);
    expect(await set({ visibility: 'none' })).toBeNull();
    expect(await set({ visibility: 'some', playerIds: [a.state.me.playerId!] })).toBe(handoutId);
    expect(await set({ visibility: 'some', playerIds: [] })).toBeNull();
  });

  it('gelöschtes Handout löst die Verknüpfung, auch nach Rückgängig', async () => {
    const { g, sceneId, handoutId, pin } = await withHandout();
    await g.act(
      { type: 'pin.save', sceneId, pin: { ...pin, title: 'Kasten' } },
      (m) => !!sceneOf(m),
    );
    await g.act({ type: 'handout.delete', id: handoutId }, (m) => !!sceneOf(m));
    expect(lastScene(g).pins[0]!.handoutId).toBeNull();
    await g.act({ type: 'history.undo' }, (m) => !!sceneOf(m));
    expect(lastScene(g).pins[0]).toMatchObject({ title: 'Briefkasten', handoutId: null });
    const err = await g.act(
      { type: 'pin.save', sceneId, pin: { ...newPinInput(0, 0), handoutId } },
      (m) => m.type === 'error',
    );
    expect(err.type === 'error' && err.code).toBe('notFound');
  });

  it('gesammelt aufdecken: je Symbol, mit Rückgängig, nur SL', async () => {
    const { g, a, sceneId, save } = await setup();
    await save('Tür', { icon: 'door' });
    await save('Falle', { icon: 'secret' });
    const reveal = { type: 'pin.reveal', sceneId, visible: true, icon: 'door' } as const;
    const err = await a.act(reveal, (m) => m.type === 'error');
    expect(err.type === 'error' && err.code).toBe('forbidden');
    const since = a.messages.length;
    g.send(reveal);
    await a.settle(since);
    expect(lastScene(a).pins.map((p) => p.title)).toEqual(['Tür']);
    await g.act({ ...reveal, icon: null }, (m) => !!sceneOf(m));
    expect(lastScene(g).pins.every((p) => p.visible)).toBe(true);
    await g.act({ type: 'history.undo' }, (m) => !!sceneOf(m));
    expect(lastScene(g).pins.map((p) => p.visible)).toEqual([true, false]);
  });

  it('Export/Import führt die Verknüpfung auf das neue Handout', async () => {
    const { gm, adv, handoutId } = await withHandout();
    const exp = await gm.get(`/api/adventures/${adv.id}/export`);
    const form = new FormData();
    const zip = new Blob([new Uint8Array(await exp.raw.arrayBuffer())], {
      type: 'application/zip',
    });
    form.append('file', zip, 'x.zip');
    const imp = await gm.request('POST', '/api/import', form);
    const g2 = await Client.connect(srv.base, imp.json.adventure.id, gm);
    open.push(g2);
    const pin = g2.state.scenes.flatMap((s) => s.pins)[0]!;
    expect(pin.handoutId).not.toBe(handoutId);
    expect(g2.state.handouts.find((h) => h.id === pin.handoutId)?.title).toBe('Geheimbrief');
  });
});
