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
  return { gm, adv, g, a, sceneId, save };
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
});
