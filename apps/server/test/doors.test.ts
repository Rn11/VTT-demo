import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  MAX_WALLS,
  type ClientMessage,
  type DoorSettings,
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

const isError = (m: ServerMessage) => m.type === 'error';
const up = (kind: string) => (m: ServerMessage) => m.type === 'upsert' && m.kind === kind;
const itemOf = <T>(m: ServerMessage) => (m as unknown as { item: T }).item;

/** Szene mit Figur von Alex bei (30, 35); Türen stehen bei x = 50. */
async function setup() {
  const gm = await setupGm(srv.base);
  const adv = await createAdventure(gm);
  const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
  const g = await Client.connect(srv.base, adv.id, gm);
  const active = g.next(up('adventure'));
  const made = await g.act({ type: 'scene.create', name: 'Gruft' }, up('scene'));
  const sceneId = itemOf<Scene>(made).id;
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
        x: 30,
        y: 35,
        size: 1,
        hidden: false,
        ownerPlayerId: a.state.me.playerId,
      },
      up('token'),
    ),
  );
  await seen;
  /** Aktion der SL; liefert die Szene, wie SL und Spieler sie danach bekommen. */
  const run = async (msg: ClientMessage) => {
    const [forGm, forPlayer] = [g.next(up('scene')), a.next(up('scene'))];
    g.send(msg);
    return { gm: itemOf<Scene>(await forGm), player: itemOf<Scene>(await forPlayer) };
  };
  const addDoor = (extra: {
    doorKind?: 'secret' | 'window';
    doorLocked?: boolean;
    doorSettings?: DoorSettings;
  }) => run({ type: 'walls.update', sceneId, addDoor: [50, 10, 50, 60], ...extra });
  const refused = async (msg: ClientMessage) => {
    const m = await a.act(msg, isError);
    return m.type === 'error' ? m.code : null;
  };
  const step: ClientMessage = { type: 'token.move', id: token.id, x: 80, y: 35 };
  return { gm, alex, adv, g, a, sceneId, token, run, addDoor, refused, step };
}

describe('Geheimtüren', () => {
  it('sind für Spieler eine Wand, bis die SL sie aufdeckt', async () => {
    const { alex, adv, a, sceneId, run, addDoor, refused, step } = await setup();
    const from = a.messages.length;
    const made = await addDoor({ doorKind: 'secret', doorLocked: true });
    const door = made.gm.doors[0]!;
    expect(door).toMatchObject({ kind: 'secret', locked: true, open: false });
    expect(made.player).toMatchObject({ doors: [], walls: [[50, 10, 50, 60]] });

    // Weder ID noch Art tauchen beim Spieler auf, auch nicht nach dem Neuverbinden.
    const again = await Client.connect(srv.base, adv.id, alex);
    open.push(again);
    const traffic = JSON.stringify([a.messages.slice(from), again.state]);
    expect(traffic).not.toContain(door.id);
    expect(traffic).not.toContain('secret"');

    const toggle: ClientMessage = { type: 'door.toggle', sceneId, id: door.id, open: true };
    expect(await refused(toggle)).toBe('notFound');
    expect(await refused(step)).toBe('blockedByWall');
    expect(await refused({ type: 'door.update', sceneId, id: door.id, kind: 'door' })).toBe(
      'forbidden',
    );

    const shown = await run({ type: 'door.update', sceneId, id: door.id, kind: 'door' });
    expect(shown.player.walls).toEqual([]);
    expect(shown.player.doors).toEqual([
      { id: door.id, x1: 50, y1: 10, x2: 50, y2: 60, open: false },
    ]);
    expect(shown.gm.doors[0]!.locked).toBe(true);
  });
});

describe('Schlösser', () => {
  it('Spieler scheitern an der verschlossenen Tür, die SL schließt durch Öffnen auf', async () => {
    const { sceneId, run, addDoor, refused, g, token } = await setup();
    const made = await addDoor({ doorLocked: true });
    const id = made.gm.doors[0]!.id;
    expect(made.player.doors[0]).not.toHaveProperty('locked');
    const toggle: ClientMessage = { type: 'door.toggle', sceneId, id, open: true };
    expect(await refused(toggle)).toBe('doorLocked');

    // Aus der Ferne erfährt man nichts vom Schloss.
    await g.act({ type: 'token.move', id: token.id, x: 900, y: 900 }, up('token'));
    expect(await refused(toggle)).toBe('doorTooFar');

    const opened = await run(toggle);
    expect(opened.gm.doors[0]).toMatchObject({ open: true });
    expect(opened.gm.doors[0]).not.toHaveProperty('locked');
    const shut = await run({ type: 'door.update', sceneId, id, locked: true });
    expect(shut.gm.doors[0]).toMatchObject({ open: false, locked: true });
  });
});

describe('Fenster', () => {
  it('halten Figuren auf und lassen sich ohne Erlaubnis nicht öffnen', async () => {
    const { sceneId, addDoor, refused, step } = await setup();
    const made = await addDoor({ doorKind: 'window' });
    expect(made.player.doors[0]).toMatchObject({ kind: 'window', open: false });
    const id = made.gm.doors[0]!.id;
    expect(await refused({ type: 'door.toggle', sceneId, id, open: true })).toBe('windowFixed');
    expect(await refused(step)).toBe('blockedByWall');
  });
});

it('Export und Import behalten Art und Schloss', async () => {
  const { gm, adv, addDoor } = await setup();
  await addDoor({ doorKind: 'window' });
  await addDoor({
    doorKind: 'secret',
    doorLocked: true,
    doorSettings: { pickDc: 12, findDc: 18 },
  });
  const exp = await gm.get(`/api/adventures/${adv.id}/export`);
  const form = new FormData();
  form.append(
    'file',
    new Blob([await exp.raw.arrayBuffer()], { type: 'application/zip' }),
    'x.zip',
  );
  const imp = await gm.request('POST', '/api/import', form);
  const c = await Client.connect(srv.base, imp.json.adventure.id, gm);
  open.push(c);
  expect(c.state.scenes[0]!.doors).toMatchObject([
    { kind: 'window' },
    { kind: 'secret', locked: true, pickDc: 12, findDc: 18 },
  ]);
});

describe('Wände aus dem Kartenbild', () => {
  it('kommen in einem Schritt dazu und gehen in einem Schritt zurück', async () => {
    const { a, sceneId, run } = await setup();
    await run({ type: 'walls.update', sceneId, add: [0, 0, 100, 0] });
    const addWalls: [number, number, number, number][] = [
      [0, 0, 0, 100],
      [5, 5, 5, 5],
      [0, 100, 100, 100],
    ];
    const made = await run({ type: 'walls.update', sceneId, addWalls });
    // Strecken ohne Länge fallen weg.
    const walls = [[0, 0, 100, 0], addWalls[0], addWalls[2]];
    expect(made.gm.walls).toEqual(walls);
    // Reihenfolge verrät Spielern nichts, sie ist für sie eine andere.
    expect(made.player.walls).toHaveLength(3);
    const back = await run({ type: 'history.undo' });
    expect(back.gm.walls).toEqual([[0, 0, 100, 0]]);
    a.send({ type: 'walls.update', sceneId, addWalls });
    expect(await a.next(isError)).toMatchObject({ type: 'error' });
  });

  it('nur bis zur Höchstzahl der Szene', async () => {
    const { g, sceneId, run } = await setup();
    const many = Array.from({ length: MAX_WALLS }, (_, i): [number, number, number, number] => [
      i,
      0,
      i,
      9,
    ]);
    const full = await run({ type: 'walls.update', sceneId, addWalls: many });
    expect(full.gm.walls).toHaveLength(MAX_WALLS);
    const m = await g.act({ type: 'walls.update', sceneId, addWalls: [[0, 0, 9, 9]] }, isError);
    expect(m.type === 'error' && m.code).toBe('tooManyWalls');
  });
});
