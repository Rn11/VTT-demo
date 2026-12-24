import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  catalogItem,
  type Character,
  type ClientMessage,
  type Message,
  type ServerMessage,
} from '@vtt/shared';
import { getOne, toCharacter } from '../src/repo';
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
const SCROLL = catalogItem('Schriftrolle: Feuerball')!;

/** Ada (Alex, Magierin Stufe 1, IN 16) mit zwei Feuerball-Rollen; Bea schaut zu. */
async function setup(values: Character['values'] = {}) {
  const gm = await setupGm(srv.base);
  const adv = await createAdventure(gm);
  const join = async (name: string) =>
    Client.connect(srv.base, adv.id, await joinPlayer(srv.base, adv.inviteToken, name));
  const g = await Client.connect(srv.base, adv.id, gm);
  const a = await join('Alex');
  const b = await join('Bea');
  open.push(g, a, b);
  const run = async (c: Client, msg: ClientMessage) => {
    const since = c.messages.length;
    c.send(msg);
    return c.settle(since, 0);
  };
  const made = await run(g, {
    type: 'character.create',
    name: 'Ada',
    templateId: 'dnd5e',
    ownerPlayerId: a.state.me.playerId!,
  });
  const { id } = made.flatMap((m) =>
    m.type === 'upsert' && m.kind === 'character' ? [m.item as Character] : [],
  )[0]!;
  await run(g, {
    type: 'character.update',
    id,
    values: { class: 'Magier 1', int: 16, ...values },
    items: [{ ...SCROLL, qty: 2 }],
  });
  const scroll = () => getOne(srv.db, 'characters', toCharacter, id, adv.id)!.items[0]!;
  const read = (c = a) => run(c, { type: 'scroll.read', as: id, item: SCROLL.name });
  const cast = () =>
    run(a, {
      type: 'spell.cast',
      label: 'Feuerball (Schriftrolle) (Grad 3)',
      as: id,
      ability: 'dex',
      dc: 15,
      half: true,
      damage: '8d6',
      targetIds: [],
      use: { item: SCROLL.name, spell: 'Feuerball', slot: 3 },
    });
  return { g, a, b, id, run, scroll, read, cast };
}

describe('Schriftrolle zu hohen Grades (D&D 5e)', () => {
  it('wirkt erst nach gelungener Probe, und die gilt nur einmal', async () => {
    const t = await setup();
    expect(errors(await t.cast())).toEqual(['scrollCheck']);
    dice.push(10);
    const [m] = messages(await t.read());
    expect(m!.check).toMatchObject({
      dc: 13,
      scroll: { name: 'Feuerball', level: 3 },
      targets: [{ name: 'Ada', outcome: 'success', roll: { total: 13 } }],
    });
    expect(t.scroll()).toMatchObject({ qty: 2, read: true });
    expect(errors(await t.read())).toEqual(['notFound']);
    expect(errors(await t.cast())).toEqual([]);
    expect(t.scroll().qty).toBe(1);
    expect(t.scroll().read).toBeUndefined();
    expect(errors(await t.cast())).toEqual(['scrollCheck']);
  });

  it('misslungen ist die Rolle weg; Inspiration holt sie entziffert zurück', async () => {
    const t = await setup({ inspiration: true });
    dice.push(2);
    const failed = messages(await t.read()).at(-1)!;
    expect(t.scroll()).toMatchObject({ qty: 1 });
    expect(failed.reroll).toEqual([t.id]);
    dice.push(18);
    const again = await t.run(t.a, {
      type: 'luck.spend',
      messageId: failed.id,
      characterId: t.id,
    });
    expect(messages(again).at(-1)!.check!.targets[0]!.outcome).toBe('success');
    expect(t.scroll()).toMatchObject({ qty: 2, read: true });
  });

  it('nur am eigenen Bogen; wer den Grad selbst wirkt, braucht keine Probe', async () => {
    const t = await setup({ class: 'Magier 5' });
    expect(errors(await t.read(t.b))).toHaveLength(1);
    expect(errors(await t.read())).toEqual(['notFound']);
    expect(errors(await t.cast())).toEqual([]);
    expect(t.scroll().qty).toBe(1);
  });

  it('echte Würfel: fragt erst nach den Augen, bevor etwas gebucht ist', async () => {
    const t = await setup();
    await t.run(t.g, { type: 'rights.update', rights: { ownDice: true } });
    const asked = (await t.read()).find((m) => m.type === 'dice.ask');
    expect(asked).toMatchObject({ parts: [{ expression: '1d20+3' }] });
    expect(t.scroll()).toMatchObject({ qty: 2 });
    await t.run(t.a, { type: 'scroll.read', as: t.id, item: SCROLL.name, hand: [12] });
    expect(t.scroll().read).toBe(true);
  });
});
