import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { newPinInput, type Calendar, type Handout, type ServerMessage } from '@vtt/shared';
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

const calendar: Calendar = {
  months: [{ name: 'Eismond', days: 30 }],
  leap: null,
  weekdays: [],
  moons: [],
  start: { year: 1, month: 0, day: 1, weekday: 0 },
  suffix: '',
};

const handoutOf = (m: ServerMessage): Handout | null =>
  m.type === 'upsert' && m.kind === 'handout' ? (m.item as Handout) : null;
const lastBody = (c: Client, id: string) =>
  c.messages
    .map(handoutOf)
    .filter((h) => h?.id === id)
    .at(-1)?.body;

async function setup() {
  const gm = await setupGm(srv.base);
  const adv = await createAdventure(gm, true);
  const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
  const bea = await joinPlayer(srv.base, adv.inviteToken, 'Bea');
  const g = await Client.connect(srv.base, adv.id, gm);
  const a = await Client.connect(srv.base, adv.id, alex);
  const b = await Client.connect(srv.base, adv.id, bea);
  open.push(g, a, b);
  const alexId = a.state.me.playerId!;
  const handout = async (title: string, body = '') =>
    handoutOf(
      await g.act(
        { type: 'handout.create', title, body, assetId: null, folder: '' },
        (m) => handoutOf(m)?.title === title,
      ),
    )!.id;
  /** Freigeben und warten, bis alle fertig sind. */
  const show = async (id: string, playerIds?: string[]) => {
    g.send({
      type: 'handout.update',
      id,
      ...(playerIds ? { visibility: 'some', playerIds } : { visibility: 'all' }),
    });
    await g.settle(g.messages.length);
  };
  return { gm, adv, alex, g, a, b, alexId, handout, show };
}

describe('Verweise in Texten', () => {
  it('Spieler bekommen nur Verweise auf Sichtbares, die SL alle', async () => {
    const { g, a, adv, alex, handout, show } = await setup();
    await handout('Der Verrat des Barons');
    const scene = g.state.scenes[0]!.name;
    const id = await handout(
      'Aushang',
      `[[Der Verrat des Barons|Gerücht]] [[Gibt es nicht|Nichts]] [[${scene}|Ort]] [[Goblin|Wesen]] [[Feuerball]] [[2W6]]`,
    );
    await show(id);
    const expected = 'Gerücht Nichts Ort Wesen [[Feuerball]] [[2W6]]';
    expect(lastBody(a, id)).toBe(expected);
    expect(lastBody(g, id)).toContain('[[Der Verrat des Barons|Gerücht]]');
    expect(JSON.stringify(a.messages)).not.toContain('Verrat');

    // Auch im Gesamtzustand.
    const again = await Client.connect(srv.base, adv.id, alex);
    open.push(again);
    expect(again.state.handouts[0]!.body).toBe(expected);
    expect(JSON.stringify(again.state)).not.toContain('Verrat');
  });

  it('Freigabe des Ziels zieht den Verweis nach, nur für die Empfänger', async () => {
    const { g, a, b, alexId, handout, show } = await setup();
    const target = await handout('Geheimer Plan');
    const id = await handout('Brief', 'Siehe [[Geheimer Plan|Anhang]]');
    await show(id);
    expect(lastBody(a, id)).toBe('Siehe Anhang');

    const since = b.messages.length;
    await show(target, [alexId]);
    expect(lastBody(a, id)).toBe('Siehe [[Geheimer Plan|Anhang]]');
    // Bea erfährt nichts, auch nicht, dass sich etwas getan hat.
    expect(b.messages.slice(since).map(handoutOf).filter(Boolean)).toEqual([]);

    g.send({ type: 'handout.update', id: target, visibility: 'none' });
    await g.settle(g.messages.length);
    expect(lastBody(a, id)).toBe('Siehe Anhang');
  });

  it('gilt auch für Kartennotiz, Kalender und Bühne', async () => {
    const { g, a, handout } = await setup();
    await handout('Geheimer Plan');
    const id = await handout('Karte', '[[Geheimer Plan|Skizze]]');
    const sceneId = g.state.adventure.activeSceneId!;
    g.send({
      type: 'pin.save',
      sceneId,
      pin: { ...newPinInput(1, 1), title: 'Pult', text: '[[Geheimer Plan|Zettel]]', visible: true },
    });
    g.send({ type: 'calendar.set', calendar });
    g.send({ type: 'time.show', shown: true });
    g.send({
      type: 'calendar.saveEvent',
      event: { day: 1, title: 'Fest', text: '[[Geheimer Plan|Feier]]', yearly: false, shown: true },
    });
    g.send({ type: 'stage.show', handoutId: id, assetId: null, playerIds: null });
    await g.settle(g.messages.length);
    expect(g.messages.filter((m) => m.type === 'error')).toEqual([]);
    const seen = JSON.stringify(a.messages);
    expect(seen).toContain('Zettel');
    expect(seen).toContain('Feier');
    expect(seen).toContain('Skizze');
    expect(seen).not.toContain('Geheimer Plan');
  });

  it('Spieleransicht der SL filtert wie beim Spieler', async () => {
    const { gm, adv, alexId, handout, show } = await setup();
    await handout('Geheimer Plan');
    await show(await handout('Brief', '[[Geheimer Plan|Anhang]]'));
    const view = await Client.connect(srv.base, adv.id, gm, alexId);
    open.push(view);
    expect(view.state.handouts.map((h) => h.body)).toEqual(['Anhang']);
  });

  it('Namen hinter der Beschriftung lassen sich nicht per Tagebuch erraten', async () => {
    const { g, a, handout, show } = await setup();
    await g.act(
      { type: 'note.create', title: 'Kultführer', body: '', sceneId: null },
      (m) => m.type === 'upsert' && m.kind === 'note',
    );
    const id = await handout('Brief', 'Hütet euch vor [[Kultführer|dem Fremden]]');
    await show(id);
    const since = a.messages.length;
    a.send({ type: 'journal.create', title: 'Kultführer', body: '' });
    const after = await a.settle(since);
    expect(after.map(handoutOf).filter(Boolean)).toEqual([]);
    expect(lastBody(a, id)).toBe('Hütet euch vor dem Fremden');
  });

  it('das Tagebuch bleibt wörtlich', async () => {
    const { a } = await setup();
    const m = await a.act(
      { type: 'journal.create', title: 'Notiz', body: '[[Krypta]]' },
      (x) => x.type === 'upsert' && x.kind === 'journal',
    );
    expect(m).toMatchObject({ item: { body: '[[Krypta]]' } });
  });
});
