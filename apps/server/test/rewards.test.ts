import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Character, Message, ServerMessage } from '@vtt/shared';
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

const charOf = (m: ServerMessage): Character | null =>
  m.type === 'upsert' && m.kind === 'character' ? (m.item as Character) : null;
const msgOf = (m: ServerMessage): Message | null => (m.type === 'message' ? m.item : null);
const isError = (m: ServerMessage) => m.type === 'error';
const errCode = (m: ServerMessage) => (m.type === 'error' ? m.code : null);

async function setup() {
  const gm = await setupGm(srv.base);
  const adv = await createAdventure(gm);
  const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
  const g = await Client.connect(srv.base, adv.id, gm);
  const a = await Client.connect(srv.base, adv.id, alex);
  open.push(g, a);
  const alexId = g.state.players.find((p) => p.name === 'Alex')!.id;
  const make = async (name: string, templateId: string, owner: string | null) =>
    charOf(
      await g.act(
        { type: 'character.create', name, templateId, ownerPlayerId: owner },
        (m) => charOf(m)?.name === name,
      ),
    )!;
  return { g, a, alexId, make };
}

describe('Belohnung nach dem Kampf', () => {
  it('teilt EP und Münzen, vergibt Beute und meldet Stufenaufstieg', async () => {
    const { g, a, alexId, make } = await setup();
    const ada = await make('Ada', 'dnd5e', alexId);
    const cthu = await make('Cthu', 'coc7', alexId);
    const done = a.next((m) => msgOf(m)?.i18n?.key === 'logLevelUp');
    g.send({
      type: 'reward.grant',
      recipients: [ada.id, cthu.id],
      xp: 450,
      coins: 31,
      items: [{ to: ada.id, name: 'Heiltrank', qty: 2, note: '2W4+2' }],
    });
    const level = msgOf(await done)!;
    expect(level.i18n?.params).toMatchObject({ name: 'Ada', level: '2' });
    const frames = await a.settle(0);
    const latest = (id: string) =>
      frames
        .map(charOf)
        .filter((c) => c?.id === id)
        .at(-1)!;
    // Nur D&D kennt EP: Ada bekommt alles; Münzen gleich geteilt, Rest an die erste.
    expect(latest(ada.id).values).toMatchObject({ xp: 450, gold: 16 });
    expect(latest(ada.id).items).toEqual([
      expect.objectContaining({ name: 'Heiltrank', qty: 2, note: '2W4+2' }),
    ]);
    // Ohne Münzfeld landen Münzen im Inventar.
    expect(latest(cthu.id).items).toEqual([expect.objectContaining({ name: 'Münzen', qty: 15 })]);
    expect(latest(cthu.id).values['xp']).toBeUndefined();
    const keys = frames.map((m) => msgOf(m)?.i18n?.key).filter(Boolean);
    expect(keys).toEqual(['logRewardXp', 'logRewardCoins', 'logRewardLoot', 'logLevelUp']);

    // Gleichnamige Beute stockt auf.
    await g.act(
      {
        type: 'reward.grant',
        recipients: [ada.id],
        xp: 0,
        coins: 0,
        items: [{ to: ada.id, name: 'heiltrank', qty: 1, note: '' }],
      },
      (m) => msgOf(m)?.i18n?.key === 'logRewardLoot',
    );
    const after = (await g.settle(0))
      .map(charOf)
      .filter((c) => c?.id === ada.id)
      .at(-1)!;
    expect(after.items).toEqual([expect.objectContaining({ name: 'Heiltrank', qty: 3 })]);
  });

  it('nur SL, nur an Spielercharaktere, nichts Leeres', async () => {
    const { g, a, alexId, make } = await setup();
    const ada = await make('Ada', 'dnd5e', alexId);
    const npc = await make('Geheimer Spion', 'dnd5e', null);
    const base = { type: 'reward.grant' as const, xp: 100, coins: 0, items: [] };
    const since = a.messages.length;

    const denied = await a.act({ ...base, recipients: [ada.id] }, isError);
    expect(errCode(denied)).toBe('forbidden');
    const toNpc = await g.act({ ...base, recipients: [ada.id, npc.id] }, isError);
    expect(errCode(toNpc)).toBe('rewardNotPlayer');
    const lootNpc = await g.act(
      { ...base, recipients: [ada.id], items: [{ to: npc.id, name: 'Dolch', qty: 1, note: '' }] },
      isError,
    );
    expect(errCode(lootNpc)).toBe('rewardNotPlayer');
    const empty = await g.act({ ...base, xp: 0, recipients: [ada.id] }, isError);
    expect(errCode(empty)).toBe('rewardEmpty');

    // Abgelehnt = nichts geändert, nichts verraten.
    const frames = await a.settle(since);
    expect(frames.some((m) => charOf(m)?.id === ada.id)).toBe(false);
    expect(JSON.stringify(a.messages)).not.toContain('Geheimer Spion');
  });
});
