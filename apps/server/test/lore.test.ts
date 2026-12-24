import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ClientMessage, LoreEntry, ServerMessage } from '@vtt/shared';
import { adventureJson } from '../src/exporter';
import {
  Agent,
  Client,
  createAdventure,
  joinPlayer,
  setupGm,
  startServer,
  type Server,
} from './helpers';

const SECRET = 'Ist in Wahrheit ein Vampir';

let srv: Server;
const open: Client[] = [];

beforeEach(async () => {
  srv = await startServer();
});
afterEach(async () => {
  open.splice(0).forEach((c) => c.close());
  await srv.close();
});

const isLore = (m: ServerMessage) => m.type === 'upsert' && m.kind === 'lore';
const isGone = (m: ServerMessage) => m.type === 'remove' && m.kind === 'lore';
const isError = (m: ServerMessage) => m.type === 'error';
const itemOf = (m: ServerMessage) => (m as unknown as { item: LoreEntry }).item;
const heard = (c: Client) => JSON.stringify(c.messages);

type Create = Extract<ClientMessage, { type: 'lore.create' }>;
const person = (patch: Partial<Create> = {}): Create => ({
  type: 'lore.create',
  kind: 'person',
  name: 'Graf Orlok',
  line: 'Blass und höflich.',
  assetId: null,
  placeId: null,
  day: null,
  gmText: SECRET,
  shown: false,
  ...patch,
});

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
  const add = async (patch?: Partial<Create>) => itemOf(await g.act(person(patch), isLore));
  return { gm, adv, alexSeat, beaSeat, connect, g, a, b, pid, add };
}

describe('Personen und Orte', () => {
  it('Verdecktes erreicht Spieler gar nicht, auch nicht als leere Meldung', async () => {
    const { gm, alexSeat, connect, g, a, b, pid, add } = await setup();
    const preview = await connect(gm, pid('Alex'));
    const since = [a, b, preview].map((c) => c.messages.length);

    const e = await add();
    expect(e).toMatchObject({ name: 'Graf Orlok', gmText: SECRET, shown: false });
    await g.act({ type: 'lore.update', id: e.id, name: 'Nosferatu' }, isLore);
    await g.act({ type: 'lore.remark', id: e.id, text: 'Nur für mich' }, isLore);
    await g.act({ type: 'lore.delete', id: e.id }, isGone);

    for (const [i, c] of [a, b, preview].entries())
      expect((await c.settle(since[i]!)).filter((m) => m.type !== 'presence')).toEqual([]);
    await add({ name: 'Zweiter' });
    expect((await connect(alexSeat)).state.lore).toEqual([]);
    expect((await connect(gm)).state.lore).toHaveLength(1);
  });

  it('Aufdecken zeigt den Eintrag ohne den Teil der SL, Verdecken nimmt ihn weg', async () => {
    const { alexSeat, connect, g, a, add } = await setup();
    const { id } = await add();
    const told = a.next(isLore);
    g.send({ type: 'lore.update', id, shown: true });
    expect(itemOf(await told)).toMatchObject({ id, name: 'Graf Orlok', gmText: '' });
    expect((await connect(alexSeat)).state.lore).toMatchObject([{ id, gmText: '' }]);

    // Arbeit am Teil der SL bemerkt niemand.
    const since = a.messages.length;
    await g.act({ type: 'lore.update', id, gmText: `${SECRET}!` }, isLore);
    expect((await a.settle(since)).filter((m) => m.type !== 'presence')).toEqual([]);

    const gone = a.next(isGone);
    g.send({ type: 'lore.update', id, shown: false });
    expect(await gone).toMatchObject({ id });
    expect(heard(a)).not.toContain(SECRET);
  });

  it('Ort und Tag erfahren Spieler erst, wenn sie beide kennen dürfen', async () => {
    const { g, a, add } = await setup();
    const place = await add({ kind: 'place', name: 'Schloss' });
    const told = a.next(isLore);
    const { id } = await add({ placeId: place.id, day: 12, shown: true });
    expect(itemOf(await told)).toMatchObject({ id, placeId: null, day: null });
    expect(heard(a)).not.toContain(place.id);

    const withDay = a.next((m) => isLore(m) && itemOf(m).day === 12);
    g.send({ type: 'time.show', shown: true });
    expect(itemOf(await withDay).placeId).toBeNull();
    const withPlace = a.next((m) => isLore(m) && itemOf(m).placeId === place.id);
    g.send({ type: 'lore.update', id: place.id, shown: true });
    expect(itemOf(await withPlace)).toMatchObject({ id });

    const freed = a.next((m) => isLore(m) && itemOf(m).placeId === null);
    const freedGm = g.next((m) => isLore(m) && itemOf(m).placeId === null);
    g.send({ type: 'lore.delete', id: place.id });
    expect(itemOf(await freed).id).toBe(id);
    expect(itemOf(await freedGm).id).toBe(id);
    const noDay = a.next((m) => isLore(m) && itemOf(m).day === null);
    g.send({ type: 'time.show', shown: false });
    expect(itemOf(await noDay).id).toBe(id);
  });

  it('Verknüpfungen: nur eigene Bilder und Orte, nie sich selbst', async () => {
    const { g, add } = await setup();
    const p = await add();
    const o = await add({ kind: 'place', name: 'Schloss' });
    for (const msg of [
      person({ placeId: p.id }),
      person({ placeId: 'nix' }),
      person({ assetId: 'nix' }),
      { type: 'lore.update', id: o.id, placeId: o.id },
    ] as const)
      expect(await g.act(msg, isError)).toMatchObject({ code: 'notFound' });
    // Wird der Ort zur Person, löst sich die Verknüpfung.
    await g.act({ type: 'lore.update', id: p.id, placeId: o.id }, isLore);
    const freed = g.next((m) => isLore(m) && itemOf(m).id === p.id);
    g.send({ type: 'lore.update', id: o.id, kind: 'person' });
    expect(itemOf(await freed).placeId).toBeNull();
  });

  it('Spieler pflegen keine Einträge und merken nur an Aufgedecktem an', async () => {
    const { a, add } = await setup();
    const { id } = await add();
    for (const msg of [
      person(),
      { type: 'lore.update', id, shown: true },
      { type: 'lore.delete', id },
    ] as const)
      expect(await a.act(msg, isError)).toMatchObject({ code: 'forbidden' });
    const hidden = await a.act({ type: 'lore.remark', id, text: 'x' }, isError);
    expect(hidden).toEqual(await a.act({ type: 'lore.remark', id: 'nix', text: 'x' }, isError));
    expect(await a.act({ type: 'lore.unremark', id, remarkId: 'nix' }, isError)).toEqual(hidden);
  });

  it('Anmerkungen: gemeinsam lesen, nur eigene ändern, SL löscht jede', async () => {
    const { g, a, b, pid, add } = await setup();
    const { id } = await add({ shown: true });
    const read = b.next((m) => isLore(m) && itemOf(m).remarks.length === 1);
    a.send({ type: 'lore.remark', id, text: 'Hat kein Spiegelbild' });
    const [mine] = itemOf(await read).remarks;
    expect(mine).toMatchObject({ author: 'Alex', authorId: pid('Alex') });
    const remarkId = mine!.id;

    for (const c of [b, g])
      expect(
        await c.act({ type: 'lore.remark', id, remarkId, text: 'gefälscht' }, isError),
      ).toMatchObject({ code: 'notFound' });
    expect(await b.act({ type: 'lore.unremark', id, remarkId }, isError)).toMatchObject({
      code: 'notFound',
    });
    const edited = await a.act(
      { type: 'lore.remark', id, remarkId, text: 'Kein Schatten' },
      isLore,
    );
    expect(itemOf(edited).remarks).toMatchObject([{ id: remarkId, text: 'Kein Schatten' }]);
    expect(itemOf(await g.act({ type: 'lore.unremark', id, remarkId }, isLore)).remarks).toEqual(
      [],
    );
  });

  it('das Tagebuch-Recht gilt auch für Anmerkungen', async () => {
    const { g, a, add } = await setup();
    const { id } = await add({ shown: true });
    g.send({ type: 'rights.update', rights: { journal: false } });
    await a.next((m) => m.type === 'upsert' && m.kind === 'adventure');
    a.send({ type: 'lore.remark', id, text: 'x' });
    expect(await a.next(isError)).toBeDefined();
  });

  it('Verweise auf Verdecktes bleiben für Spieler bloßer Text, bis es aufgedeckt ist', async () => {
    const { g, a, add } = await setup();
    const { id } = await add();
    const line = 'Dient [[Graf Orlok|jemandem]] und [[Graf Orlok]].';
    const told = a.next(isLore);
    const servant = await add({ name: 'Knock', line, shown: true });
    expect(itemOf(await told).line).toBe('Dient jemandem und Graf Orlok.');
    await g.act({ type: 'lore.remark', id: servant.id, text: 'Siehe [[Graf Orlok|ihn]]' }, isLore);
    expect(heard(a)).not.toContain('[[Graf Orlok');

    const linked = a.next((m) => isLore(m) && itemOf(m).line === line);
    g.send({ type: 'lore.update', id, shown: true });
    expect(itemOf(await linked).id).toBe(servant.id);
  });

  it('Umbenennen zieht Verweise nach, ohne den neuen Namen zu verraten', async () => {
    const { g, a, connect, gm, add } = await setup();
    const { id } = await add();
    const servant = await add({
      name: 'Knock',
      line: 'Dient [[Graf Orlok]].',
      gmText: '[[Graf Orlok]]',
      shown: true,
    });
    await g.act({ type: 'lore.remark', id: servant.id, text: '[[Graf Orlok]]' }, isLore);
    await g.act({ type: 'lore.update', id, name: 'Nosferatu' }, isLore);
    await a.settle(a.messages.length);
    const after = (await connect(gm)).state.lore.find((e) => e.id === servant.id)!;
    expect(after).toMatchObject({
      line: 'Dient [[Nosferatu|Graf Orlok]].',
      gmText: '[[Nosferatu]]',
    });
    expect(after.remarks[0]!.text).toBe('[[Nosferatu|Graf Orlok]]');
    expect(heard(a)).not.toContain('Nosferatu');
  });

  it('Kopie und Export nehmen alles mit; Anmerkungen der SL bleiben gefiltert', async () => {
    const { gm, adv, g, a, pid, add } = await setup();
    const servant = await add({ name: 'Knock', shown: true });
    // Der Ort steht hinter dem Eintrag, der auf ihn zeigt.
    const place = await add({ kind: 'place', name: 'Schloss' });
    await g.act({ type: 'lore.update', id: servant.id, placeId: place.id, day: 3 }, isLore);
    await g.act({ type: 'lore.remark', id: servant.id, text: 'Siehe [[Schloss|dort]]' }, isLore);
    await a.act({ type: 'lore.remark', id: servant.id, text: 'Lügt' }, isLore);
    const json = JSON.stringify(adventureJson(srv.db, adv.id)!.lore);
    expect(json).toContain(SECRET);
    expect(json).not.toContain(pid('Alex'));

    const res = await gm.post(`/api/adventures/${adv.id}/copy`, { name: 'Kopie' });
    const copy = res.json.adventure as { id: string };
    const c = await Client.connect(srv.base, copy.id, gm);
    open.push(c);
    const byName = (name: string) => c.state.lore.find((e) => e.name === name)!;
    expect(byName('Knock')).toMatchObject({
      placeId: byName('Schloss').id,
      day: 3,
      shown: true,
      remarks: [
        { authorId: 'gm', text: 'Siehe [[Schloss|dort]]' },
        { authorId: '', author: 'Alex', text: 'Lügt' },
      ],
    });
    expect(byName('Schloss').id).not.toBe(place.id);
  });
});
