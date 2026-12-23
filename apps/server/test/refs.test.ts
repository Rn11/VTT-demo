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

  it('Aufgaben und Kartennotizen sind Ziele, sobald der Spieler sie sieht', async () => {
    const { g, a, b, alexId, handout, show } = await setup();
    const sceneId = g.state.adventure.activeSceneId!;
    const quests = (await g.act(
      { type: 'quest.add', title: 'Rettet Mia', text: '', shown: false },
      (m) => m.type === 'quests',
    )) as Extract<ServerMessage, { type: 'quests' }>;
    const pin = { ...newPinInput(1, 1), title: 'Loser Stein', visible: false };
    const placed = await g.act(
      { type: 'pin.save', sceneId, pin },
      (m) => m.type === 'upsert' && m.kind === 'scene',
    );
    const pinId = (placed as unknown as { item: { pins: { id: string }[] } }).item.pins.at(-1)!.id;
    const id = await handout('Brief', '[[Rettet Mia|Auftrag]] [[Loser Stein|Hinweis]] [[Deckung]]');
    await show(id);
    expect(lastBody(a, id)).toBe('Auftrag Hinweis [[Deckung]]');

    g.send({ type: 'quest.set', id: quests.state[0]!.id, shown: true });
    g.send({ type: 'pin.save', sceneId, pin: { ...pin, id: pinId, visible: true } });
    await g.settle(g.messages.length);
    expect(lastBody(a, id)).toBe('[[Rettet Mia|Auftrag]] [[Loser Stein|Hinweis]] [[Deckung]]');

    // Alex geht allein weiter: Die Notiz liegt nicht mehr auf seiner Szene.
    const next = await g.act(
      { type: 'scene.create', name: 'Keller' },
      (m) => m.type === 'upsert' && m.kind === 'scene',
    );
    const keller = (next as unknown as { item: { id: string } }).item.id;
    const since = a.messages.length;
    g.send({ type: 'player.scene', id: alexId, sceneId: keller });
    await a.settle(since);
    expect(g.messages.filter((m) => m.type === 'error')).toEqual([]);
    const snap = a.messages.filter((m) => m.type === 'snapshot').at(-1)!;
    expect(snap.state.handouts.find((h) => h.id === id)?.body).toBe(
      '[[Rettet Mia|Auftrag]] Hinweis [[Deckung]]',
    );
    expect(lastBody(b, id)).toContain('[[Loser Stein|Hinweis]]');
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

describe('Verweise im Chat', () => {
  const chats = (c: Client) =>
    c.messages.flatMap((m) =>
      m.type === 'message' && m.item.kind === 'chat' ? [m.item.text] : [],
    );

  it('nennt anderen nur Ziele, die sie sehen', async () => {
    const { g, a, b, adv, alex, alexId, handout, show } = await setup();
    await show(await handout('Brief für Alex'), [alexId]);
    await handout('Geheimer Plan');
    g.send({
      type: 'chat.send',
      text: '*Lies* [[Brief für Alex|das]], [[Geheimer Plan|nie]] [[2W6]]',
    });
    await g.settle(g.messages.length);
    a.send({ type: 'chat.send', text: 'Ich habe [[Brief für Alex|Post]] und [[Feuerball]]' });
    await a.settle(a.messages.length);
    expect(chats(g)[0]).toContain('[[Geheimer Plan|nie]]');
    // Ohne Maskierung: Der Chat kennt keine Formatierung.
    expect(chats(a)).toEqual([
      '*Lies* [[Brief für Alex|das]], nie [[2W6]]',
      'Ich habe [[Brief für Alex|Post]] und [[Feuerball]]',
    ]);
    expect(chats(b)).toEqual(['*Lies* das, nie [[2W6]]', 'Ich habe Post und [[Feuerball]]']);
    expect(JSON.stringify(b.messages)).not.toContain('Brief für Alex');

    // Nach dem Neuladen genauso.
    const again = await Client.connect(srv.base, adv.id, alex);
    open.push(again);
    expect(again.state.messages.map((m) => m.text)).toEqual(chats(a));
  });

  it('verrät Spielern nicht, ob etwas Verborgenes so heißt', async () => {
    const { g, a, b } = await setup();
    await g.act(
      { type: 'note.create', title: 'Kultführer', body: '', sceneId: null },
      (m) => m.type === 'upsert' && m.kind === 'note',
    );
    for (const title of ['Kultführer', 'Harmlos'])
      a.send({ type: 'journal.create', title, body: '' });
    a.send({ type: 'chat.send', text: '[[Kultführer|x]] [[Harmlos|y]]' });
    await a.settle(a.messages.length);
    await b.settle(0);
    expect(chats(b)).toEqual(['[[Kultführer|x]] [[Harmlos|y]]']);
  });
});

describe('Umbenennen zieht Verweise nach', () => {
  const last = <T>(c: Client, pick: (m: ServerMessage) => T | null | undefined): T | undefined =>
    c.messages.map(pick).findLast((x) => x != null) ?? undefined;
  const bodyOf = (c: Client, kind: 'note' | 'journal') =>
    last(c, (m) =>
      m.type === 'upsert' && m.kind === kind ? (m.item as { body: string }).body : null,
    );

  it('in Notiz, Handout, Aufgabe, Kalender und Kartennotiz; der neue Name bleibt geheim', async () => {
    const { g, a, handout, show } = await setup();
    const scene = g.state.scenes[0]!;
    const old = `[[${scene.name}]] [[${scene.name.toUpperCase()}|dort]]`;
    await g.act(
      { type: 'note.create', title: 'Plan', body: old, sceneId: null },
      (m) => m.type === 'upsert' && m.kind === 'note',
    );
    const id = await handout('Brief', old);
    await show(id);
    g.send({ type: 'quest.add', title: 'Suche', text: old, shown: true });
    g.send({ type: 'calendar.set', calendar });
    g.send({ type: 'time.show', shown: true });
    g.send({
      type: 'calendar.saveEvent',
      event: { day: 1, title: 'Fest', text: old, yearly: false, shown: true },
    });
    g.send({
      type: 'pin.save',
      sceneId: scene.id,
      pin: { ...newPinInput(1, 1), title: 'Tür', text: old, visible: true },
    });
    await g.settle(g.messages.length);
    const before = lastBody(a, id);
    const since = a.messages.length;

    g.send({ type: 'scene.update', id: scene.id, name: 'Grab des Verräters' });
    await g.settle(g.messages.length);
    await a.settle(a.messages.length);
    expect(g.messages.filter((m) => m.type === 'error')).toEqual([]);
    const shown = `[[Grab des Verräters|${scene.name}]] [[Grab des Verräters|dort]]`;
    expect(bodyOf(g, 'note')).toBe('[[Grab des Verräters]] [[Grab des Verräters|dort]]');
    expect(lastBody(g, id)).toBe(shown);
    expect(last(g, (m) => (m.type === 'quests' ? m.state[0]!.text : null))).toBe(shown);
    expect(last(g, (m) => (m.type === 'calendar' ? m.state?.events[0]?.text : null))).toBe(shown);
    const pins = last(g, (m) =>
      m.type === 'upsert' && m.kind === 'scene' ? (m.item as typeof scene).pins : null,
    );
    expect(pins).toMatchObject([{ text: shown }]);
    // Spieler lesen dasselbe wie zuvor, die Szene selbst kommt ohne Rückschluss auf Verweise.
    expect(lastBody(a, id)).toBe(before);
    const news = a.messages
      .slice(since)
      .filter((m) => !(m.type === 'upsert' && m.kind === 'scene'));
    expect(JSON.stringify(news)).not.toContain('Verräter');

    g.send({ type: 'history.undo' });
    await g.settle(g.messages.length);
    expect(lastBody(g, id)).toBe(old.replace(scene.name.toUpperCase(), scene.name));
  });

  it('offene Ziele überall, verborgene nicht im gemeinsamen Tagebuch', async () => {
    const { g, a, handout, show } = await setup();
    const open = await handout('Aushang');
    const secret = await handout('Fremder');
    await show(open);
    await a.act(
      { type: 'journal.create', title: 'Log', body: '[[Aushang]] [[Fremder]]' },
      (m) => m.type === 'upsert' && m.kind === 'journal',
    );
    g.send({ type: 'handout.update', id: open, title: 'Steckbrief' });
    g.send({ type: 'handout.update', id: secret, title: 'Baron Kult' });
    await g.settle(g.messages.length);
    await a.settle(a.messages.length);
    expect(bodyOf(a, 'journal')).toBe('[[Steckbrief]] [[Fremder]]');
    expect(JSON.stringify(a.messages)).not.toContain('Baron');
  });

  it('lässt Mehrdeutiges und nicht Schreibbares stehen', async () => {
    const { g, handout } = await setup();
    const one = await handout('Tor');
    await handout('Turm');
    const id = await handout('Brief', '[[Tor]]');
    for (const title of ['Turm', 'Tor', 'Tor [alt]', 'Tor', '2W6'])
      g.send({ type: 'handout.update', id: one, title });
    await g.settle(g.messages.length);
    expect(lastBody(g, id)).toBe('[[Tor]]');
  });

  it('Spieler ändern über das Tagebuch keine Texte der SL', async () => {
    const { g, a, handout, show } = await setup();
    const made = await a.act(
      { type: 'journal.create', title: 'Alt', body: '[[Alt]]' },
      (m) => m.type === 'upsert' && m.kind === 'journal',
    );
    const entry = (made as unknown as { item: { id: string } }).item.id;
    const id = await handout('Brief', '[[Alt]]');
    await show(id);
    a.send({ type: 'journal.update', id: entry, title: 'Neu' });
    await a.settle(a.messages.length);
    await g.settle(0);
    expect(bodyOf(a, 'journal')).toBe('[[Neu]]');
    expect(lastBody(g, id)).toBe('[[Alt]]');
  });

  it('Rückgängig bringt in Kartennotizen keinen alten Namen zurück', async () => {
    const { g, handout } = await setup();
    const sceneId = g.state.scenes[0]!.id;
    const id = await handout('Alt');
    const pin = { ...newPinInput(1, 1), title: 'Tür', text: '[[Alt|dort]]', visible: false };
    g.send({ type: 'pin.save', sceneId, pin });
    g.send({ type: 'scene.update', id: sceneId, gridSize: 90 });
    g.send({ type: 'handout.update', id, title: 'Neu' });
    g.send({ type: 'history.undo' });
    await g.settle(g.messages.length);
    expect(g.messages.filter((m) => m.type === 'error')).toEqual([]);
    const scene = last(g, (m) =>
      m.type === 'upsert' && m.kind === 'scene' ? (m.item as (typeof g.state.scenes)[0]) : null,
    );
    expect(scene?.gridSize).not.toBe(90);
    expect(scene?.pins).toMatchObject([{ text: '[[Neu|dort]]' }]);
  });

  it('Spieler erraten über den Namen ihres Charakters nichts Verborgenes', async () => {
    const { g, a, alexId, handout, show } = await setup();
    const made = await g.act(
      { type: 'character.create', name: 'Aria', templateId: 'dnd5e', ownerPlayerId: alexId },
      (m) => m.type === 'upsert' && m.kind === 'character',
    );
    const aria = (made as unknown as { item: { id: string } }).item.id;
    await handout('Baron Vex');
    const id = await handout('Brief', '[[Aria]]');
    await show(id);
    const seen: (string | undefined)[] = [];
    for (const name of ['Baron Vex', 'Aria', 'Niemand']) {
      a.send({ type: 'character.update', id: aria, name });
      await a.settle(a.messages.length);
      seen.push(lastBody(a, id));
    }
    expect(seen).toEqual(['Aria', '[[Aria]]', 'Aria']);
  });

  it('verborgener Namensvetter einer Regel: Spieler behalten ihren Verweis', async () => {
    const { g, a, handout, show } = await setup();
    const hidden = await handout('Deckung');
    const id = await handout('Brief', '[[Deckung]]');
    await show(id);
    g.send({ type: 'handout.update', id: hidden, title: 'Falle' });
    await g.settle(g.messages.length);
    await a.settle(a.messages.length);
    expect(lastBody(a, id)).toBe('[[Deckung]]');
  });
});
