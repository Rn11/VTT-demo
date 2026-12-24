import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { AttackResult, ClientMessage, ServerMessage } from '@vtt/shared';
import { startServer, type Client, type Server } from './helpers';
import { heroFight, item, latest } from './heroFight';

let srv: Server;
const open: Client[] = [];

beforeEach(async () => {
  srv = await startServer();
});
afterEach(async () => {
  open.splice(0).forEach((c) => c.close());
  await srv.close();
});

type Ask = Extract<ServerMessage, { type: 'dice.ask' }>;
type Table = Awaited<ReturnType<typeof heroFight>>;

const setup = async (
  hero: Parameters<typeof heroFight>[2],
  opts?: Parameters<typeof heroFight>[3],
): Promise<Table> => {
  const x = await heroFight(srv, open, hero, { edition: '2024', ...opts });
  await x.run(x.g, { type: 'rights.update', rights: { ownDice: true } });
  return x;
};
/** Schicken und die Frage nach den Augen liefern. */
const askOf = async (x: Table, msg: ClientMessage): Promise<Ask> => {
  const since = x.a.messages.length;
  expect(await x.run(x.a, msg)).toBeNull();
  return x.a.messages.slice(since).find((m): m is Ask => m.type === 'dice.ask')!;
};
const attackOf = (c: Client, id: string): AttackResult => latest(c).message(id)!.attack!;

const PALADIN = { class: 'Paladin 5', prof: 3, slotMax1: 2 };
const sword = item({ name: 'Schwert', roll: '1d8', weapon: 'str', equipped: true });

const halberd = item({
  name: 'Hellebarde',
  note: 'Nahkampf, 3 m',
  roll: '1d8',
  weapon: 'str',
  equipped: true,
});

describe('Echte Würfel: Merkmale am Treffer', { timeout: 30_000 }, () => {
  it('Niederstrecken: Die Frage verrät keinen Untoten und kostet nichts', async () => {
    const x = await setup({ values: PALADIN, items: [sword] }, { foe: { species: 'Untoter' } });
    const hit = await x.attack(x.g, x.held, x.orc, { label: 'Schwert' });
    const smite: ClientMessage = {
      type: 'feature.strike',
      messageId: hit.id,
      feature: 'smite',
      slot: 1,
    };
    const asked = await askOf(x, smite);
    expect(asked).toMatchObject({ name: 'Held', parts: [{ part: 'roll', expression: '2d8' }] });
    expect(attackOf(x.g, hit.id).extras).toBeUndefined();
    expect(await x.run(x.a, { ...smite, hand: [9, 1] })).toBe('handDice');
    expect(await x.run(x.a, { ...smite, hand: [8, 7] })).toBeNull();
    const [extra] = attackOf(x.g, hit.id).extras!;
    expect(extra).toMatchObject({ feature: 'smite', dice: '3d8', roll: { hand: true } });
    expect(extra!.roll.total).toBeGreaterThan(15);
  });

  it('Spalten: fragt nach Angriff und Schaden, erst dann ist es verbraucht', async () => {
    const x = await setup(
      {
        values: { class: 'Kämpfer 5' },
        items: [halberd],
      },
      { friendCell: 4 },
    );
    const hit = await x.attack(x.g, x.held, x.orc, { label: 'Hellebarde' });
    const cleave: ClientMessage = {
      type: 'feature.mastery',
      messageId: hit.id,
      effect: 'cleave',
      targetId: x.friend.token,
    };
    const asked = await askOf(x, cleave);
    expect(asked.msg.type).toBe('feature.mastery');
    expect(asked.parts.map((p) => p.part)).toEqual(['attack', 'damage']);
    expect(x.me().cleaved).toBeUndefined();
    const from = x.g.messages.length;
    expect(await x.run(x.a, { ...cleave, hand: [15, 6] })).toBeNull();
    await x.g.settle(from);
    const second = x.g.messages
      .slice(from)
      .flatMap((m) => (m.type === 'message' && m.item.attack ? [m.item] : []))
      .find((m) => m.attack!.targets[0]!.tokenId === x.friend.token)!;
    expect(second).toMatchObject({ roll: { hand: true }, attack: { damage: { total: 6 } } });
    expect(x.me().cleaved).toBe(true);
  });
  it('Spalten der SL auf einer nicht aktiven Szene: Frage passt zur Lage am Ziel', async () => {
    const x = await setup({ values: { class: 'Kämpfer 5' }, items: [halberd] }, { friendCell: 4 });
    const hit = await x.attack(x.g, x.held, x.orc, { label: 'Hellebarde' });
    const prone: ClientMessage = {
      type: 'character.update',
      id: x.friend.id,
      conditions: ['prone'],
    };
    expect(await x.run(x.g, prone)).toBeNull();
    const made = await x.g.act(
      { type: 'scene.create', name: 'Anderswo' },
      (m) => m.type === 'upsert' && m.kind === 'scene',
    );
    const id = (made as { item: { id: string } }).item.id;
    expect(await x.run(x.g, { type: 'scene.activate', id })).toBeNull();
    const cleave: ClientMessage = {
      type: 'feature.mastery',
      messageId: hit.id,
      effect: 'cleave',
      targetId: x.friend.token,
    };
    const since = x.g.messages.length;
    expect(await x.run(x.g, { ...cleave, hand: 'ask' })).toBeNull();
    const asked = x.g.messages.slice(since).find((m): m is Ask => m.type === 'dice.ask')!;
    expect(asked.parts[0]!.expression).toContain('2d20');
    expect(x.me().cleaved).toBeUndefined();
    expect(await x.run(x.g, { ...cleave, hand: [15, 14, 6] })).toBeNull();
    expect(x.me().cleaved).toBe(true);
  });
});
