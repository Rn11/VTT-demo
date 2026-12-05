import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Character, Message, PartyStash, ServerMessage } from '@vtt/shared';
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
const partyOf = (m: ServerMessage): PartyStash | null => (m.type === 'party' ? m.state : null);
const msgOf = (m: ServerMessage): Message | null => (m.type === 'message' ? m.item : null);
const errCode = (m: ServerMessage) => (m.type === 'error' ? m.code : null);

async function setup() {
  const gm = await setupGm(srv.base);
  const adv = await createAdventure(gm);
  const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
  const bea = await joinPlayer(srv.base, adv.inviteToken, 'Bea');
  const g = await Client.connect(srv.base, adv.id, gm);
  const a = await Client.connect(srv.base, adv.id, alex);
  const b = await Client.connect(srv.base, adv.id, bea);
  open.push(g, a, b);
  const pid = (name: string) => g.state.players.find((p) => p.name === name)!.id;
  const make = async (name: string, templateId: string, owner: string | null, gold = 0) => {
    const c = charOf(
      await g.act(
        { type: 'character.create', name, templateId, ownerPlayerId: owner },
        (m) => charOf(m)?.name === name,
      ),
    )!;
    if (gold)
      await g.act(
        { type: 'character.update', id: c.id, values: { gold } },
        (m) => charOf(m)?.id === c.id && charOf(m)?.values['gold'] === gold,
      );
    return c;
  };
  return { gm, adv, g, a, b, pid, make };
}

describe('Gruppenkasse und Gruppeninventar', () => {
  it('Spieler zahlt aus eigenem Bogen ein, alle sehen Kasse und Protokoll', async () => {
    const { g, a, b, pid, make } = await setup();
    expect(a.state.party).toEqual({ coins: 0, items: [] });
    const ada = await make('Ada', 'dnd5e', pid('Alex'), 50);
    const seen = b.next((m) => partyOf(m)?.coins === 20);
    const sheet = a.next((m) => charOf(m)?.id === ada.id && charOf(m)?.values['gold'] === 30);
    const logged = g.next((m) => msgOf(m)?.i18n?.key === 'logPartyFrom');
    a.send({ type: 'party.coins', delta: 20, characterId: ada.id });
    await seen;
    await sheet;
    const log = msgOf(await logged)!;
    expect(log.i18n?.params).toMatchObject({ name: 'Ada', n: '20', total: '20' });
    // Zu viel entnehmen geht nicht.
    const err = await a.act({ type: 'party.coins', delta: -21 }, (m) => m.type === 'error');
    expect(errCode(err)).toBe('partyCoinsShort');
  });

  it('Spieler darf keinen fremden Charakter belasten', async () => {
    const { b, pid, make } = await setup();
    const ada = await make('Ada', 'dnd5e', pid('Alex'), 50);
    const npc = await make('Wirt', 'dnd5e', null, 50);
    for (const characterId of [ada.id, npc.id]) {
      const err = await b.act(
        { type: 'party.coins', delta: 5, characterId },
        (m) => m.type === 'error',
      );
      expect(errCode(err)).toBe('forbidden');
    }
    expect(b.state.party.coins).toBe(0);
  });

  it('Freitext im Münzfeld bleibt unangetastet', async () => {
    const { g, a, pid, make } = await setup();
    const ada = await make('Ada', 'dnd5e', pid('Alex'));
    await g.act(
      { type: 'character.update', id: ada.id, values: { gold: '12 GM' } },
      (m) => charOf(m)?.values['gold'] === '12 GM',
    );
    await g.act({ type: 'party.coins', delta: 5 }, (m) => partyOf(m)?.coins === 5);
    const err = await a.act(
      { type: 'party.coins', delta: -5, characterId: ada.id },
      (m) => m.type === 'error',
    );
    expect(errCode(err)).toBe('invalidInput');
  });

  it('nur die SL verteilt die Kasse gleichmäßig auf Spielercharaktere', async () => {
    const { g, a, pid, make } = await setup();
    const ada = await make('Ada', 'dnd5e', pid('Alex'), 0);
    const bo = await make('Bo', 'shadowdark', pid('Bea'), 0);
    await make('Wirt', 'dnd5e', null, 0);
    await g.act({ type: 'party.coins', delta: 11 }, (m) => partyOf(m)?.coins === 11);
    expect(errCode(await a.act({ type: 'party.split' }, (m) => m.type === 'error'))).toBe(
      'forbidden',
    );
    await g.act({ type: 'party.split' }, (m) => partyOf(m)?.coins === 0);
    const frames = await g.settle(0);
    const gold = (id: string) =>
      frames
        .map(charOf)
        .filter((c) => c?.id === id)
        .at(-1)!.values['gold'];
    expect([gold(ada.id), gold(bo.id)]).toEqual([6, 5]);
    expect(errCode(await g.act({ type: 'party.split' }, (m) => m.type === 'error'))).toBe(
      'partyEmpty',
    );
  });

  it('Gegenstände anlegen, ändern, in den eigenen Bogen nehmen, löschen', async () => {
    const { a, b, pid, make } = await setup();
    const ada = await make('Ada', 'dnd5e', pid('Alex'));
    const added = partyOf(
      await a.act(
        { type: 'party.item.save', item: { name: 'Seil', qty: 3, note: '15 m' } },
        (m) => (partyOf(m)?.items.length ?? 0) === 1,
      ),
    )!.items[0]!;
    expect(added).toMatchObject({ name: 'Seil', qty: 3, note: '15 m' });
    await b.act(
      { type: 'party.item.save', item: { ...added, qty: 4 } },
      (m) => partyOf(m)?.items[0]?.qty === 4,
    );
    const sheet = a.next((m) => charOf(m)?.id === ada.id);
    await a.act(
      { type: 'party.item.give', id: added.id, characterId: ada.id, qty: 1 },
      (m) => partyOf(m)?.items[0]?.qty === 3,
    );
    expect(charOf(await sheet)!.items).toMatchObject([{ name: 'Seil', qty: 1, note: '15 m' }]);
    // Bea darf nicht in Adas Bogen legen.
    const err = await b.act(
      { type: 'party.item.give', id: added.id, characterId: ada.id },
      (m) => m.type === 'error',
    );
    expect(errCode(err)).toBe('forbidden');
    await b.act({ type: 'party.item.remove', id: added.id }, (m) => partyOf(m)?.items.length === 0);
    const missing = await b.act(
      { type: 'party.item.remove', id: added.id },
      (m) => m.type === 'error',
    );
    expect(errCode(missing)).toBe('notFound');
  });

  it('Export/Import nimmt Kasse und Inventar mit', async () => {
    const { gm, adv, g } = await setup();
    await g.act({ type: 'party.coins', delta: 42 }, (m) => partyOf(m)?.coins === 42);
    await g.act(
      { type: 'party.item.save', item: { name: 'Fackel', qty: 5, note: '' } },
      (m) => (partyOf(m)?.items.length ?? 0) === 1,
    );
    const exp = await gm.get(`/api/adventures/${adv.id}/export`);
    const zip = new Uint8Array(await exp.raw.arrayBuffer());
    const form = new FormData();
    form.append('file', new Blob([zip], { type: 'application/zip' }), 'export.zip');
    const imp = await gm.request('POST', '/api/import', form);
    expect(imp.status).toBe(200);
    const after = await Client.connect(srv.base, imp.json.adventure.id, gm);
    open.push(after);
    expect(after.state.party).toMatchObject({ coins: 42, items: [{ name: 'Fackel', qty: 5 }] });
  });
});
