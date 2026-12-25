import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  Character,
  ClientMessage,
  Door,
  Message,
  Scene,
  ServerMessage,
  Token,
} from '@vtt/shared';
import { getOne, toCharacter, toScene } from '../src/repo';
import { Client, createAdventure, joinPlayer, setupGm, startServer, type Server } from './helpers';

/** Nächste Würfel des Servers; leer = Zufall. */
const dice = vi.hoisted(() => [] as number[]);
vi.mock('node:crypto', async (load) => {
  const real = await load<typeof import('node:crypto')>();
  const randomInt = (min: number, max: number) => dice.shift() ?? real.randomInt(min, max);
  return { ...real, randomInt };
});

let srv: Server;
const open: Client[] = [];

beforeEach(async () => {
  srv = await startServer();
});
afterEach(async () => {
  dice.length = 0;
  open.splice(0).forEach((c) => c.close());
  await srv.close();
});

const messages = (list: ServerMessage[]): Message[] =>
  list.flatMap((m) => (m.type === 'message' ? [m.item] : []));
const errors = (list: ServerMessage[]) => list.flatMap((m) => (m.type === 'error' ? [m.code] : []));
const created = <T>(list: ServerMessage[], kind: string): T =>
  list.flatMap((m) => (m.type === 'upsert' && m.kind === kind ? [m.item as T] : [])).at(-1)!;

/** Alrik (Spieler Alex) bei (30, 35); Türen stehen bei x = 50. */
async function setup(templateId = 'dnd5e', values: Character['values'] = {}) {
  const gm = await setupGm(srv.base);
  const adv = await createAdventure(gm);
  const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
  const g = await Client.connect(srv.base, adv.id, gm);
  const a = await Client.connect(srv.base, adv.id, alex);
  open.push(g, a);
  const run = async (c: Client, msg: ClientMessage) => {
    const since = c.messages.length;
    c.send(msg);
    return c.settle(since, 0);
  };
  const playerId = a.state.me.playerId!;
  const sceneId = created<Scene>(await run(g, { type: 'scene.create', name: 'Gruft' }), 'scene').id;
  const sheet = created<Character>(
    await run(g, {
      type: 'character.create',
      name: 'Alrik',
      templateId,
      ownerPlayerId: playerId,
    }),
    'character',
  ).id;
  await run(g, { type: 'character.update', id: sheet, values });
  const token = created<Token>(
    await run(g, {
      type: 'token.create',
      sceneId,
      name: 'Alrik',
      assetId: null,
      color: '#666666',
      x: 30,
      y: 35,
      size: 1,
      hidden: false,
      ownerPlayerId: playerId,
    }),
    'token',
  ).id;
  await run(g, { type: 'token.update', id: token, characterId: sheet });
  const doors = (): Door[] => getOne(srv.db, 'scenes', toScene, sceneId, adv.id)!.doors;
  const addDoor = async (extra: Partial<Extract<ClientMessage, { type: 'walls.update' }>>) => {
    await run(g, { type: 'walls.update', sceneId, addDoor: [50, 10, 50, 60], ...extra });
    return doors().at(-1)!.id;
  };
  const character = () => getOne(srv.db, 'characters', toCharacter, sheet, adv.id)!;
  const toggle = (id: string, to = true) => run(a, { type: 'door.toggle', sceneId, id, open: to });
  const attempt = (id: string, way: 'pick' | 'force') =>
    run(a, { type: 'door.try', sceneId, id, way });
  const search = () => run(a, { type: 'door.search', tokenId: token });
  return {
    gm,
    adv,
    g,
    a,
    run,
    sceneId,
    sheet,
    token,
    doors,
    addDoor,
    character,
    toggle,
    attempt,
    search,
  };
}

const locked = (pickDc: number | null, forceDc: number | null) => ({
  doorLocked: true,
  doorSettings: { pickDc, forceDc },
});

describe('Schloss knacken und aufbrechen', () => {
  it('erst nach dem Rütteln weiß der Spieler vom Schloss, nie vom SG', async () => {
    const { a, addDoor, toggle, attempt, doors } = await setup();
    const from = a.messages.length;
    const id = await addDoor(locked(17, null));
    // Versuch ohne Rütteln verrät nicht mehr als das Rütteln selbst.
    expect(errors(await attempt(id, 'pick'))).toEqual(['doorLocked']);
    expect(errors(await toggle(id))).toEqual(['doorLocked']);
    const seen = created<Scene>(a.messages.slice(from), 'scene').doors;
    expect(seen).toEqual([
      { id, x1: 50, y1: 10, x2: 50, y2: 60, open: false, locked: true, ways: ['pick'] },
    ]);
    expect(errors(await attempt(id, 'force'))).toEqual(['doorNoWay']);
    dice.push(3);
    const failed = messages(await attempt(id, 'pick')).at(-1)!;
    expect(failed.check).toMatchObject({
      deed: 'pick',
      dcHidden: true,
      targets: [{ outcome: 'fail' }],
    });
    expect(JSON.stringify(a.messages.slice(from))).not.toMatch(/pickDc|"dc":|"known"/);
    expect(doors()[0]).toMatchObject({ open: false, locked: true });
  });

  it('Erfolg öffnet; Übung mit Diebeswerkzeug zählt mit', async () => {
    const { addDoor, toggle, attempt, doors } = await setup('dnd5e', {
      dex: 16,
      prof: 2,
      skills: 'Werkzeug: Diebeswerkzeug',
    });
    const id = await addDoor(locked(15, null));
    await toggle(id);
    dice.push(10);
    const m = messages(await attempt(id, 'pick')).at(-1)!;
    expect(m.check!.targets[0]).toMatchObject({ outcome: 'success', roll: { total: 15 } });
    expect(doors()[0]).toMatchObject({ open: true });
    expect(doors()[0]).not.toHaveProperty('locked');
  });

  it('aufgebrochen steht die Tür offen, bis die SL sie schließt', async () => {
    const { g, run, sceneId, addDoor, toggle, attempt, doors } = await setup();
    const id = await addDoor(locked(null, 10));
    await toggle(id);
    dice.push(12);
    await attempt(id, 'force');
    expect(doors()[0]).toMatchObject({ open: true, broken: true });
    expect(errors(await toggle(id, false))).toEqual(['doorBroken']);
    await run(g, { type: 'door.toggle', sceneId, id, open: false });
    expect(doors()[0]).not.toHaveProperty('broken');
    expect(doors()[0]!.open).toBe(false);
  });

  it('nur mit eigener Figur an der Tür und nicht, solange das Spiel ruht', async () => {
    const { g, run, token, sceneId, addDoor, toggle, attempt } = await setup();
    const id = await addDoor(locked(1, 1));
    await toggle(id);
    expect(errors(await run(g, { type: 'door.try', sceneId, id, way: 'pick' }))).toEqual([
      'forbidden',
    ]);
    await run(g, { type: 'game.pause', paused: true });
    expect(errors(await attempt(id, 'pick'))).toEqual(['gamePaused']);
    await run(g, { type: 'game.pause', paused: false });
    await run(g, { type: 'token.move', id: token, x: 900, y: 900 });
    expect(errors(await attempt(id, 'pick'))).toEqual(['doorTooFar']);
  });

  it('kostet im Kampf die Aktion', async () => {
    const { g, run, token, sheet, addDoor, toggle, attempt } = await setup();
    const id = await addDoor(locked(30, null));
    await toggle(id);
    await run(g, {
      type: 'combat.add',
      entries: [
        { name: 'Alrik', tokenId: token, characterId: sheet, hidden: false, initiative: 9 },
      ],
    });
    await run(g, { type: 'combat.start' });
    expect(messages(await attempt(id, 'pick'))).toHaveLength(1);
    expect(errors(await attempt(id, 'pick'))).toEqual(['actionSpent']);
  });

  it('Prozentsystem: Wert im Bogen statt SG', async () => {
    const { addDoor, toggle, attempt, doors } = await setup('coc7', { str: 60 });
    const id = await addDoor(locked(null, 40));
    await toggle(id);
    dice.push(61);
    expect(messages(await attempt(id, 'force')).at(-1)!.check!.targets[0]!.outcome).toBe('fail');
    dice.push(60);
    await attempt(id, 'force');
    expect(doors()[0]!.open).toBe(true);
  });

  it('Inspiration: der neue Wurf öffnet die Tür', async () => {
    const { a, run, sheet, addDoor, toggle, attempt, doors, character } = await setup('dnd5e', {
      inspiration: true,
    });
    const id = await addDoor(locked(15, null));
    await toggle(id);
    dice.push(4);
    const m = messages(await attempt(id, 'pick')).at(-1)!;
    expect(m.reroll).toEqual([sheet]);
    dice.push(18);
    await run(a, { type: 'luck.spend', messageId: m.id, characterId: sheet });
    expect(doors()[0]!.open).toBe(true);
    expect(character().values['inspiration']).toBe(false);
  });

  it('Inspiration wirkt nicht aus der Ferne und nicht auf eine nun geheime Tür', async () => {
    const { a, g, run, sceneId, sheet, token, addDoor, toggle, attempt, doors, character } =
      await setup('dnd5e', { inspiration: true });
    const id = await addDoor(locked(15, null));
    await toggle(id);
    dice.push(4);
    const m = messages(await attempt(id, 'pick')).at(-1)!;
    const spend = () => run(a, { type: 'luck.spend', messageId: m.id, characterId: sheet });
    await run(g, { type: 'token.move', id: token, x: 900, y: 900 });
    dice.push(20);
    expect(errors(await spend())).toEqual(['rerollGone']);
    await run(g, { type: 'token.move', id: token, x: 30, y: 35 });
    await run(g, { type: 'door.update', sceneId, id, kind: 'secret' });
    dice.push(20);
    expect(errors(await spend())).toEqual(['rerollGone']);
    expect(doors()[0]).toMatchObject({ kind: 'secret', open: false });
    expect(character().values['inspiration']).toBe(true);
  });
});

describe('Fenster', () => {
  it('lässt sich öffnen, wenn die SL es erlaubt, sonst einschlagen', async () => {
    const { a, g, run, sceneId, token, addDoor, toggle, attempt, doors } = await setup();
    const id = await addDoor({ doorKind: 'window', doorSettings: { forceDc: 10 } });
    expect(errors(await toggle(id))).toEqual(['windowFixed']);
    dice.push(11);
    await attempt(id, 'force');
    expect(doors()[0]).toMatchObject({ kind: 'window', open: true, broken: true });
    expect(errors(await run(a, { type: 'token.move', id: token, x: 80, y: 35 }))).toEqual([]);

    await run(g, { type: 'door.toggle', sceneId, id, open: false });
    await run(g, { type: 'door.update', sceneId, id, opens: true, forceDc: null });
    await toggle(id);
    expect(doors()[0]).toMatchObject({ open: true, opens: true });
    await toggle(id, false);
    expect(doors()[0]!.open).toBe(false);
  });
});

describe('Suchen', () => {
  const secret = (findDc: number | null) => ({
    doorKind: 'secret' as const,
    doorSettings: { findDc },
  });

  it('findet die Geheimtür ab dem SG; Fehlschlag verrät nichts', async () => {
    const { a, addDoor, search, doors } = await setup('dnd5e', { perception: 3 });
    const from = a.messages.length;
    const id = await addDoor(secret(15));
    dice.push(11);
    const miss = messages(await search()).at(-1)!;
    expect(miss.check).toMatchObject({ deed: 'search', targets: [{ outcome: 'fail' }] });
    expect(miss.check).not.toHaveProperty('dcHidden');
    expect(JSON.stringify(a.messages.slice(from))).not.toContain(id);
    dice.push(12);
    const hit = await search();
    expect(messages(hit).at(-1)!.check!.targets[0]!.outcome).toBe('success');
    expect(created<Scene>(hit, 'scene').doors.map((d) => d.id)).toEqual([id]);
    expect(doors()[0]).not.toHaveProperty('kind');
  });

  it('findet nichts ohne SG, außer Reichweite oder hinter einer Wand', async () => {
    const { g, run, sceneId, token, addDoor, search, doors } = await setup();
    const outcome = async () => {
      dice.push(20);
      return messages(await search()).at(-1)!.check!.targets[0]!.outcome;
    };
    const id = await addDoor(secret(null));
    expect(await outcome()).toBe('fail');
    await run(g, { type: 'door.update', sceneId, id, findDc: 5 });
    await run(g, { type: 'walls.update', sceneId, add: [40, 0, 40, 200] });
    expect(await outcome()).toBe('fail');
    await run(g, { type: 'walls.update', sceneId, undo: 1 });
    await run(g, { type: 'token.move', id: token, x: 900, y: 900 });
    expect(await outcome()).toBe('fail');
    expect(doors()[0]!.kind).toBe('secret');
    await run(g, { type: 'token.move', id: token, x: 30, y: 35 });
    expect(await outcome()).toBe('success');
  });

  it('fremde Figuren suchen nicht', async () => {
    const { g, a, run, sceneId } = await setup();
    const orc = created<Token>(
      await run(g, {
        type: 'token.create',
        sceneId,
        name: 'Ork',
        assetId: null,
        color: '#aa3333',
        x: 30,
        y: 100,
        size: 1,
        hidden: false,
        ownerPlayerId: null,
      }),
      'token',
    ).id;
    expect(errors(await run(a, { type: 'door.search', tokenId: orc }))).toEqual(['notFound']);
  });
});

describe('Echte Würfel an Schlössern und beim Suchen', () => {
  const asks = (list: ServerMessage[]) => list.flatMap((m) => (m.type === 'dice.ask' ? [m] : []));

  it('fragt ohne SG, öffnet erst mit den Augen', async () => {
    const { a, g, run, addDoor, toggle, attempt, doors, sceneId } = await setup();
    await run(g, { type: 'rights.update', rights: { ownDice: true } });
    const id = await addDoor(locked(17, null));
    // Vor dem Rütteln verrät auch die Frage nichts.
    expect(asks(await attempt(id, 'pick'))).toEqual([]);
    await toggle(id);
    const [ask] = asks(await attempt(id, 'pick'));
    expect(ask).toMatchObject({ name: 'Alrik', parts: [{ part: 'roll' }] });
    // Kennungen sind zufällig und können selbst „17“ enthalten.
    const shown = JSON.stringify(ask).replaceAll(sceneId, '').replaceAll(id, '');
    expect(shown).not.toContain('17');
    expect(doors()[0]!.open).toBe(false);
    const pick: ClientMessage = { type: 'door.try', sceneId, id, way: 'pick' };
    const done = messages(await run(a, { ...pick, hand: [20] })).at(-1)!;
    expect(done.check!.targets[0]).toMatchObject({ outcome: 'success', roll: { hand: true } });
    expect(doors()[0]!.open).toBe(true);
  });

  it('Suchen fragt gleich, ob es etwas zu finden gibt oder nicht', async () => {
    const { g, run, addDoor, search } = await setup();
    await run(g, { type: 'rights.update', rights: { ownDice: true } });
    const [before] = asks(await search());
    await addDoor({ doorKind: 'secret', doorSettings: { findDc: 5 } });
    const [after] = asks(await search());
    expect(before).toBeDefined();
    expect(after).toEqual(before);
  });
});
