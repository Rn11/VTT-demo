import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { PlayerNote, ServerMessage } from '@vtt/shared';
import { adventureJson } from '../src/exporter';
import { debugState } from '../src/debug';
import { usedAssets } from '../src/storage';
import {
  Agent,
  Client,
  createAdventure,
  joinPlayer,
  setupGm,
  startServer,
  type Server,
} from './helpers';

const SECRET = 'Der Graf ist mein Vater';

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
const isNote = up('playerNote');
const isError = (m: ServerMessage) => m.type === 'error';
const noteOf = (m: ServerMessage) => (m as unknown as { item: PlayerNote }).item;
/** Alles, was dieser Empfänger je bekommen hat. */
const heard = (c: Client) => JSON.stringify(c.messages);

async function setup() {
  const gm = await setupGm(srv.base);
  const adv = await createAdventure(gm);
  const alexSeat = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
  const beaSeat = await joinPlayer(srv.base, adv.inviteToken, 'Bea');
  const connect = async (agent: Agent, as?: string) => {
    const c = await Client.connect(srv.base, adv.id, agent, as);
    open.push(c);
    return c;
  };
  const g = await connect(gm);
  const a = await connect(alexSeat);
  const b = await connect(beaSeat);
  const pid = (name: string) => g.state.players.find((p) => p.name === name)!.id;
  const write = async (body = SECRET) =>
    noteOf(await a.act({ type: 'playerNote.create', title: 'Verdacht', body }, isNote));
  return { gm, adv, alexSeat, beaSeat, connect, g, a, b, pid, write };
}

describe('Eigene Notizen der Spieler', () => {
  it('beginnen privat: SL, Mitspieler und Spieleransicht erfahren nichts', async () => {
    const { gm, alexSeat, beaSeat, connect, g, a, b, pid, write } = await setup();
    const preview = await connect(gm, pid('Alex'));
    const since = [g, b, preview].map((c) => c.messages.length);

    const note = await write();
    expect(note).toMatchObject({ playerId: pid('Alex'), body: SECRET, shared: false });
    await a.act({ type: 'playerNote.update', id: note.id, title: 'Geheimnis' }, isNote);
    a.send({
      type: 'playerNote.delete',
      id: noteOf(await a.act({ type: 'playerNote.create', title: 'x', body: '' }, isNote)).id,
    });

    // Kein Inhalt, keine ID und überhaupt keine Nachricht.
    for (const [i, c] of [g, b, preview].entries())
      expect((await c.settle(since[i]!)).filter((m) => m.type !== 'presence')).toEqual([]);
    for (const agent of [gm, beaSeat]) {
      const again = await connect(agent);
      expect(again.state.playerNotes).toEqual([]);
      expect(heard(again)).not.toContain(note.id);
    }
    expect((await connect(gm, pid('Alex'))).state.playerNotes).toEqual([]);
    expect((await connect(alexSeat)).state.playerNotes).toMatchObject([
      { id: note.id, title: 'Geheimnis' },
    ]);
  });

  it('teilen zeigt sie nur der SL, zurückziehen nimmt sie wieder weg', async () => {
    const { gm, connect, g, a, b, pid, write } = await setup();
    const preview = await connect(gm, pid('Alex'));
    const { id } = await write();

    const told = g.next(isNote);
    a.send({ type: 'playerNote.update', id, shared: true });
    expect(noteOf(await told)).toMatchObject({ id, body: SECRET, shared: true });
    expect((await connect(gm)).state.playerNotes).toHaveLength(1);

    const gone = g.next((m) => m.type === 'remove' && m.kind === 'playerNote');
    a.send({ type: 'playerNote.update', id, shared: false });
    expect(await gone).toMatchObject({ id });
    const since = g.messages.length;
    await a.act({ type: 'playerNote.update', id, body: 'Neues' }, isNote);
    expect(await g.settle(since)).toEqual([]);
    for (const c of [b, preview]) expect(heard(c)).not.toContain(id);
  });

  it('nur der Verfasser schreibt; fremde IDs enden wie unbekannte', async () => {
    const { gm, connect, g, a, b, write } = await setup();
    const { id } = await write();
    await a.act({ type: 'playerNote.update', id, shared: true }, isNote);

    const foreign = await b.act({ type: 'playerNote.update', id, body: 'x' }, isError);
    const unknown = await b.act({ type: 'playerNote.update', id: 'nix', body: 'x' }, isError);
    expect(foreign).toEqual(unknown);
    expect(await b.act({ type: 'playerNote.delete', id }, isError)).toEqual(unknown);
    for (const msg of [
      { type: 'playerNote.update', id, body: 'x' },
      { type: 'playerNote.delete', id },
      { type: 'playerNote.create', title: 'x', body: '' },
    ] as const)
      expect(await g.act(msg, isError)).toMatchObject({ code: 'forbidden' });
    expect((await connect(gm)).state.playerNotes[0]!.body).toBe(SECRET);
  });

  it('Vertreter kommen nicht heran', async () => {
    const { beaSeat, connect, g, b, pid, write } = await setup();
    const { id } = await write();
    const resync = b.next((m) => m.type === 'snapshot');
    g.send({ type: 'player.absence', id: pid('Alex'), absence: pid('Bea') });
    await resync;
    expect(b.state.playerNotes).toEqual([]);
    expect(await b.act({ type: 'playerNote.delete', id }, isError)).toMatchObject({
      code: 'notFound',
    });
    expect((await connect(beaSeat)).state.playerNotes).toEqual([]);
    expect(heard(b)).not.toContain(SECRET);
  });

  it('Zuschauer lesen Eigenes, schreiben aber nicht', async () => {
    const { g, a, pid, write } = await setup();
    const { id } = await write();
    const resync = a.next((m) => m.type === 'snapshot');
    g.send({ type: 'player.update', id: pid('Alex'), spectator: true });
    await resync;
    expect(a.state.playerNotes).toHaveLength(1);
    expect(await a.act({ type: 'playerNote.delete', id }, isError)).toMatchObject({
      code: 'spectatorReadOnly',
    });
  });

  it('fehlen in Export, Kopie und Zustandsbericht, auch geteilt', async () => {
    const { adv, a, write } = await setup();
    await write();
    const shared = await write('Offenes Wort');
    await a.act({ type: 'playerNote.update', id: shared.id, shared: true }, isNote);

    const json = JSON.stringify(adventureJson(srv.db, adv.id));
    for (const text of [SECRET, 'Offenes Wort', 'playerNote']) expect(json).not.toContain(text);
    expect(JSON.stringify(debugState(srv.db, srv.rooms, adv.id))).not.toContain('playerNote');
  });

  it('halten in der Speicherübersicht keine Datei „in Gebrauch“', async () => {
    const { adv, write } = await setup();
    const file = 'abcdefghijklmnop1234';
    await write(`Siehe ${file}`);
    expect([...usedAssets({ db: srv.db, rooms: srv.rooms, advId: adv.id }, [file])]).toEqual([]);
  });

  it('Verweise folgen nur Zielen, die alle sehen', async () => {
    const { g, a, write } = await setup();
    const make = async (title: string) =>
      noteOf(await g.act({ type: 'handout.create', title, body: '', assetId: null }, up('handout')))
        .id;
    const brief = await make('Brief');
    const hidden = await make('Verborgen');
    await g.act({ type: 'handout.update', id: brief, visibility: 'all' }, up('handout'));
    await write('[[Brief]] [[Verborgen]]');

    const since = g.messages.length;
    await g.act({ type: 'handout.update', id: hidden, title: 'Falle' }, up('handout'));
    const followed = a.next(isNote);
    g.send({ type: 'handout.update', id: brief, title: 'Testament' });
    expect(noteOf(await followed).body).toBe('[[Testament]] [[Verborgen]]');
    expect((await g.settle(since)).filter(isNote)).toEqual([]);
  });

  it('gehen mit dem entfernten Spieler', async () => {
    const { g, a, pid, write } = await setup();
    const { id } = await write();
    const told = g.next(isNote);
    a.send({ type: 'playerNote.update', id, shared: true });
    await told;
    const gone = g.next((m) => m.type === 'remove' && m.kind === 'playerNote');
    await g.act(
      { type: 'player.remove', id: pid('Alex') },
      (m) => m.type === 'remove' && m.kind === 'player',
    );
    expect(await gone).toMatchObject({ id });
    expect(srv.db.prepare('SELECT COUNT(*) AS n FROM player_notes').get()).toEqual({ n: 0 });
  });
});
