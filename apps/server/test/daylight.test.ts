import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DAY, HOUR, type Calendar, type Scene, type ServerMessage } from '@vtt/shared';
import { adventureJson } from '../src/exporter';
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
const NIGHT = 0.75;

async function setup() {
  const gm = await setupGm(srv.base);
  const adv = await createAdventure(gm, false);
  const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
  const connect = async (who: typeof gm) => {
    const c = await Client.connect(srv.base, adv.id, who);
    open.push(c);
    return c;
  };
  const g = await connect(gm);
  const a = await connect(alex);
  const create = async (name: string) =>
    sceneOf(await g.act({ type: 'scene.create', name }, (m) => sceneOf(m)?.name === name))!.id;
  const wood = await create('Wald');
  const cellar = await create('Keller');
  await g.act({ type: 'scene.activate', id: wood }, (m) => m.type === 'upsert');
  const update = async (
    id: string,
    change: Partial<Pick<Scene, 'darkness' | 'gridSize'>> | 'sun',
  ) =>
    sceneOf(
      await g.act(
        { type: 'scene.update', id, ...(change === 'sun' ? { daylight: true } : change) },
        (m) => sceneOf(m)?.id === id,
      ),
    )!;
  const dark = (id: string) =>
    (srv.db.prepare('SELECT darkness FROM scenes WHERE id = ?').get(id) as { darkness: number })
      .darkness;
  const setHour = (h: number) =>
    g.act({ type: 'time.set', seconds: h * HOUR }, (m) => m.type === 'time');
  return { g, gm, a, adv, alex, connect, wood, cellar, update, dark, setHour };
}

describe('Tageslicht', () => {
  it('nur Szenen mit Tageslicht folgen der Uhr; Spieler erfahren den Grund nicht', async () => {
    const { g, a, alex, connect, wood, cellar, update, dark } = await setup();
    await update(cellar, { darkness: 1 });
    expect(await update(wood, 'sun')).toMatchObject({ daylight: true, darkness: 0 });

    const since = a.messages.length;
    const seen = a.next((m) => sceneOf(m)?.darkness === NIGHT);
    g.send({ type: 'time.advance', seconds: 15 * HOUR });
    expect(sceneOf(await seen)).not.toHaveProperty('daylight');
    expect(dark(cellar)).toBe(1);
    const got = await a.settle(since);
    expect(got.some((m) => sceneOf(m)?.id === cellar)).toBe(false);
    expect(got.some((m) => m.type === 'time' && m.state !== null)).toBe(false);
    expect(JSON.stringify((await connect(alex)).state)).not.toContain('daylight');
  });

  it('von Hand gestellte Dunkelheit löst die Szene von der Uhr', async () => {
    const { wood, update, dark, setHour } = await setup();
    await update(wood, 'sun');
    expect(await update(wood, { darkness: 0.4 })).not.toHaveProperty('daylight');
    await setHour(23);
    expect(dark(wood)).toBe(0.4);
  });

  it('Kalender mit Neumond macht die laufende Nacht schwarz', async () => {
    const { g, wood, update, dark, setHour } = await setup();
    await setHour(1);
    await update(wood, 'sun');
    expect(dark(wood)).toBe(NIGHT);
    const calendar: Calendar = {
      months: [{ name: 'Mond', days: 28 }],
      weekdays: [],
      leap: null,
      moons: [{ name: 'Silber', cycle: 28, age: 0 }],
      start: { year: 1, month: 0, day: 1, weekday: 0 },
      suffix: '',
    };
    await g.act({ type: 'calendar.set', calendar }, (m) => sceneOf(m)?.darkness === 0.95);
    // Halber Umlauf später: Vollmond.
    await g.act({ type: 'time.advance', seconds: 14 * DAY }, (m) => sceneOf(m)?.darkness === 0.6);
  });

  it('eine inzwischen erloschene Fackel zeigt in der neuen Nacht nichts mehr', async () => {
    const { g, wood, update, dark } = await setup();
    await update(wood, 'sun');
    const player = srv.db.prepare('SELECT id FROM players').get() as { id: string };
    const isToken = (m: ServerMessage) => m.type === 'upsert' && m.kind === 'token';
    const made = await g.act(
      {
        type: 'token.create',
        sceneId: wood,
        name: 'Alrik',
        color: '#ffffff',
        size: 1,
        hidden: false,
        ownerPlayerId: player.id,
        assetId: null,
        x: 300,
        y: 300,
      },
      isToken,
    );
    const { id } = (made as { item: { id: string } }).item;
    await g.act({ type: 'torch.light', id, source: 'torch' }, isToken);
    await g.act({ type: 'time.advance', seconds: 15 * HOUR }, (m) => sceneOf(m) !== null);
    expect(dark(wood)).toBe(NIGHT);
    expect(srv.db.prepare('SELECT * FROM explored').all()).toEqual([]);
  });

  it('Rückgängig holt nicht das Licht von damals zurück', async () => {
    const { g, wood, update, dark, setHour } = await setup();
    await update(wood, 'sun');
    await update(wood, { gridSize: 90 });
    await setHour(23);
    const undone = await g.act({ type: 'history.undo' }, (m) => sceneOf(m)?.id === wood);
    expect(sceneOf(undone)).toMatchObject({ gridSize: 70, daylight: true, darkness: NIGHT });
    expect(dark(wood)).toBe(NIGHT);
    // Einen Schritt weiter: Tageslicht war noch aus, die Dunkelheit wieder von Hand.
    const off = await g.act({ type: 'history.undo' }, (m) => sceneOf(m)?.id === wood);
    expect(sceneOf(off)).not.toHaveProperty('daylight');
    expect(dark(wood)).toBe(0);
  });

  it('Kopie und Export behalten das Tageslicht', async () => {
    const { g, gm, adv, wood, update } = await setup();
    await update(wood, 'sun');
    const copy = await g.act(
      { type: 'scene.copy', id: wood, name: 'Wald 2', npcs: false },
      (m) => sceneOf(m)?.name === 'Wald 2',
    );
    expect(sceneOf(copy)).toMatchObject({ daylight: true });
    const file = adventureJson(srv.db, adv.id)!;
    expect(file.scenes.filter((s) => s.daylight).map((s) => s.name)).toEqual(['Wald', 'Wald 2']);
    const twin = await gm.post(`/api/adventures/${adv.id}/copy`, { name: 'Kopie' });
    const again = adventureJson(srv.db, twin.json.adventure.id as string)!;
    expect(again.scenes.filter((s) => s.daylight)).toHaveLength(2);
  });
});
