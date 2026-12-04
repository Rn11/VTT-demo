import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Character, ClientMessage, Message, ServerMessage } from '@vtt/shared';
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
const errOf = (m: ServerMessage): string | null => (m.type === 'error' ? (m.code ?? '') : null);

/** SL, Spieler Alex (Ada) und Bea (Bo), dazu NSC-Bogen „Nox“ – alle D&D 5e. */
async function setup() {
  const gm = await setupGm(srv.base);
  const adv = await createAdventure(gm);
  const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
  const bea = await joinPlayer(srv.base, adv.inviteToken, 'Bea');
  const g = await Client.connect(srv.base, adv.id, gm);
  const a = await Client.connect(srv.base, adv.id, alex);
  const b = await Client.connect(srv.base, adv.id, bea);
  open.push(g, a, b);
  const sheet = async (
    name: string,
    owner: string | null,
    values: Record<string, number>,
    templateId = 'dnd5e',
  ) => {
    const c = charOf(
      await g.act(
        { type: 'character.create', name, templateId, ownerPlayerId: owner },
        (m) => charOf(m)?.name === name,
      ),
    )!;
    await g.act(
      { type: 'character.update', id: c.id, values },
      (m) =>
        charOf(m)?.id === c.id &&
        Object.keys(values).every((k) => charOf(m)!.values[k] === values[k]),
    );
    return c;
  };
  const ada = await sheet('Ada', a.state.me.playerId, { wis: 14, perception: 5 });
  const bo = await sheet('Bo', b.state.me.playerId, { wis: 8 });
  const nox = await sheet('Nox', null, { wis: 12 });
  return { g, a, b, ada, bo, nox, sheet };
}

const request = (c: Client, msg: Omit<Extract<ClientMessage, { type: 'check.request' }>, 'type'>) =>
  c.act({ type: 'check.request', ...msg }, (m) => !!msgOf(m)?.check);

describe('Proben anfordern', () => {
  it('SL fordert an, Spieler würfeln eigene Probe vom Bogen gegen den SG', async () => {
    const { g, a, ada, bo } = await setup();
    const pending = a.next((m) => !!msgOf(m)?.check);
    const sent = msgOf(
      await request(g, { field: 'perception', characterIds: [ada.id, bo.id], dc: 12 }),
    )!;
    expect(sent.text).toBe('Wahrnehmung');
    expect(sent.check!.targets.map((x) => x.outcome)).toEqual(['pending', 'pending']);
    const seen = msgOf(await pending)!;
    expect(seen.check!.dc).toBe(12);

    const rolled = msgOf(
      await a.act(
        { type: 'check.roll', messageId: sent.id, characterIds: [ada.id] },
        (m) => msgOf(m)?.id === sent.id && msgOf(m)!.check!.targets[0]!.outcome !== 'pending',
      ),
    )!;
    const t = rolled.check!.targets[0]!;
    expect(t.roll!.expression).toBe('d20+5');
    expect(t.outcome).toBe(t.roll!.total >= 12 ? 'success' : 'fail');
    expect(rolled.check!.targets[1]!.outcome).toBe('pending');
  });

  it('Spieler darf nicht für fremde Bögen würfeln und nichts anfordern', async () => {
    const { g, a, ada, bo } = await setup();
    const sent = msgOf(await request(g, { field: 'perception', characterIds: [ada.id, bo.id] }))!;
    const err = await a.act(
      { type: 'check.roll', messageId: sent.id, characterIds: [bo.id] },
      (m) => m.type === 'error',
    );
    expect(errOf(err)).toBe('forbidden');
    const denied = await a.act(
      { type: 'check.request', field: 'perception', characterIds: [ada.id] },
      (m) => m.type === 'error',
    );
    expect(errOf(denied)).toBe('forbidden');
  });

  it('verdeckter SG und NSC bleiben SL-Wissen', async () => {
    const { g, a, ada, nox } = await setup();
    const pending = a.next((m) => !!msgOf(m)?.check);
    const sent = msgOf(
      await request(g, {
        field: 'insight',
        characterIds: [ada.id, nox.id],
        dc: 15,
        dcHidden: true,
      }),
    )!;
    expect(sent.check!.targets).toHaveLength(2);
    const seen = msgOf(await pending)!;
    expect(seen.check!.dc).toBeUndefined();
    expect(seen.check!.dcHidden).toBe(true);
    expect(seen.check!.targets.map((x) => x.name)).toEqual(['Ada']);
    // Spieler kennen den NSC-Eintrag nicht.
    const err = await a.act(
      { type: 'check.roll', messageId: sent.id, characterIds: [nox.id] },
      (m) => m.type === 'error',
    );
    expect(errOf(err)).toBe('notFound');
    // SL würfelt für den NSC.
    const rolled = msgOf(
      await g.act(
        { type: 'check.roll', messageId: sent.id, characterIds: [nox.id] },
        (m) => msgOf(m)?.id === sent.id && msgOf(m)!.check!.targets[1]!.outcome !== 'pending',
      ),
    )!;
    expect(rolled.check!.targets[1]!.roll!.expression).toBe('d20+1');
  });

  it('verdeckte Probe: Spieler sehen nur, dass gewürfelt wurde', async () => {
    const { g, a, ada } = await setup();
    const sent = msgOf(
      await request(g, { field: 'perception', characterIds: [ada.id], dc: 10, blind: true }),
    )!;
    const gmSees = g.next(
      (m) => msgOf(m)?.id === sent.id && msgOf(m)!.check!.targets[0]!.outcome !== 'pending',
    );
    const mine = msgOf(
      await a.act(
        { type: 'check.roll', messageId: sent.id, characterIds: [ada.id], advantage: 'advantage' },
        (m) => msgOf(m)?.id === sent.id && msgOf(m)!.check!.targets[0]!.outcome !== 'pending',
      ),
    )!;
    expect(mine.check!.targets[0]).toMatchObject({ outcome: 'rolled', roll: null });
    expect(mine.check!.dc).toBeUndefined();
    const full = msgOf(await gmSees)!.check!.targets[0]!;
    expect(full.roll!.expression).toBe('2d20kh1+5');
    expect(['success', 'fail']).toContain(full.outcome);
  });

  it('Prozentprobe (Call of Cthulhu) ohne SG gegen den Bogenwert', async () => {
    const { g, a, sheet } = await setup();
    const inv = await sheet('Ivy', a.state.me.playerId, { dex: 55 }, 'coc7');
    const sent = msgOf(await request(g, { field: 'dex', characterIds: [inv.id], dc: 10 }))!;
    expect(sent.check!.dc).toBeUndefined();
    const t = msgOf(
      await a.act(
        { type: 'check.roll', messageId: sent.id, characterIds: [inv.id] },
        (m) => msgOf(m)?.id === sent.id && msgOf(m)!.check!.targets[0]!.outcome !== 'pending',
      ),
    )!.check!.targets[0]!;
    expect(t.target).toBe(55);
    expect(t.outcome).toBe(t.roll!.total <= 55 ? 'success' : 'fail');
  });

  it('lehnt gemischte Vorlagen oder unbekannte Felder ab', async () => {
    const { g, a, ada, sheet } = await setup();
    const inv = await sheet('Ivy', a.state.me.playerId, { dex: 55 }, 'coc7');
    const mixed = await g.act(
      { type: 'check.request', field: 'dex', characterIds: [ada.id, inv.id] },
      (m) => m.type === 'error',
    );
    expect(errOf(mixed)).toBe('checkField');
    const unknown = await g.act(
      { type: 'check.request', field: 'hp', characterIds: [ada.id] },
      (m) => m.type === 'error',
    );
    expect(errOf(unknown)).toBe('checkField');
  });

  it('Gruppenprobe nur mit Spielercharakteren', async () => {
    const { g, ada, nox } = await setup();
    const err = await g.act(
      { type: 'check.request', field: 'stealth', characterIds: [ada.id, nox.id], group: true },
      (m) => m.type === 'error',
    );
    expect(errOf(err)).toBe('checkGroupNpc');
  });

  it('zweiter Wurf ändert nichts mehr', async () => {
    const { g, a, ada } = await setup();
    const sent = msgOf(await request(g, { field: 'perception', characterIds: [ada.id] }))!;
    const first = msgOf(
      await a.act(
        { type: 'check.roll', messageId: sent.id, characterIds: [ada.id] },
        (m) => msgOf(m)?.id === sent.id && msgOf(m)!.check!.targets[0]!.outcome !== 'pending',
      ),
    )!;
    expect(first.check!.targets[0]!.outcome).toBe('rolled');
    const since = a.messages.length;
    a.send({ type: 'check.roll', messageId: sent.id, characterIds: [ada.id] });
    const later = await a.settle(since);
    expect(later.filter((m) => msgOf(m)?.id === sent.id)).toHaveLength(0);
  });
});
