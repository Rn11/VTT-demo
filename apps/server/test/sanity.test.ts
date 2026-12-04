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
const errOf = (m: ServerMessage): string | null => (m.type === 'error' ? (m.code ?? '') : null);

/** SL + Spielerin Alex mit Bogen der Vorlage. */
async function setup(templateId: string, values: Record<string, number>) {
  const gm = await setupGm(srv.base);
  const adv = await createAdventure(gm);
  const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
  const g = await Client.connect(srv.base, adv.id, gm);
  const a = await Client.connect(srv.base, adv.id, alex);
  open.push(g, a);
  const c = charOf(
    await g.act(
      { type: 'character.create', name: 'Ivy', templateId, ownerPlayerId: a.state.me.playerId },
      (m) => charOf(m)?.name === 'Ivy',
    ),
  )!;
  await g.act(
    { type: 'character.update', id: c.id, values },
    (m) => charOf(m)?.id === c.id && charOf(m)!.values['san'] === values['san'],
  );
  return { g, a, c };
}

const rolled = (id: string) => (m: ServerMessage) =>
  msgOf(m)?.id === id && msgOf(m)!.check!.targets[0]!.outcome !== 'pending';

describe('Stabilitätswürfe', () => {
  it('CoC: Verlust je nach Ergebnis vom Bogen abziehen', async () => {
    const { g, a, c } = await setup('coc7', { san: 50 });
    const sent = msgOf(
      await g.act(
        {
          type: 'check.request',
          field: 'san',
          characterIds: [c.id],
          sanity: { success: '1', fail: '1W6+5' },
        },
        (m) => !!msgOf(m)?.check,
      ),
    )!;
    expect(sent.check!.sanity).toEqual({ success: '1', fail: '1W6+5' });
    const sheet = a.next((m) => charOf(m)?.id === c.id && charOf(m)!.values['san'] !== 50);
    const t = msgOf(
      await a.act(
        { type: 'check.roll', messageId: sent.id, characterIds: [c.id] },
        rolled(sent.id),
      ),
    )!.check!.targets[0]!;
    const s = t.sanity!;
    if (t.outcome === 'success') expect(s.loss).toBe(1);
    else {
      expect(s.loss).toBeGreaterThanOrEqual(6);
      expect(s.notes).toContain('temporary');
    }
    expect(s.sanAfter).toBe(50 - s.loss);
    expect(charOf(await sheet)!.values['san']).toBe(s.sanAfter);
  });

  it('Delta Green: Bruchpunkt erreicht setzt neuen Bruchpunkt', async () => {
    const { g, a, c } = await setup('deltagreen', { san: 40, bp: 39, pow: 10 });
    const sent = msgOf(
      await g.act(
        {
          type: 'check.request',
          field: 'san',
          characterIds: [c.id],
          sanity: { success: '2', fail: '2' },
        },
        (m) => !!msgOf(m)?.check,
      ),
    )!;
    const sheet = a.next((m) => charOf(m)?.id === c.id && charOf(m)!.values['san'] === 38);
    const t = msgOf(
      await a.act(
        { type: 'check.roll', messageId: sent.id, characterIds: [c.id] },
        rolled(sent.id),
      ),
    )!.check!.targets[0]!;
    expect(t.sanity).toMatchObject({ loss: 2, sanAfter: 38, breakingPoint: 28 });
    expect(t.sanity!.notes).toEqual(['breakingPoint']);
    expect(charOf(await sheet)!.values['bp']).toBe(28);
  });

  it('verdeckter Stabilitätswurf verrät Spielern keinen Verlust im Protokoll', async () => {
    const { g, a, c } = await setup('coc7', { san: 50 });
    const sent = msgOf(
      await g.act(
        {
          type: 'check.request',
          field: 'san',
          characterIds: [c.id],
          blind: true,
          sanity: { success: '0', fail: '1' },
        },
        (m) => !!msgOf(m)?.check,
      ),
    )!;
    const gmSees = g.next(rolled(sent.id));
    const mine = msgOf(
      await a.act(
        { type: 'check.roll', messageId: sent.id, characterIds: [c.id] },
        rolled(sent.id),
      ),
    )!.check!.targets[0]!;
    expect(mine.sanity).toBeUndefined();
    expect(msgOf(await gmSees)!.check!.targets[0]!.sanity).toBeDefined();
  });

  it('lehnt Verlust bei anderen Feldern oder ungültigem Ausdruck ab', async () => {
    const { g, c } = await setup('coc7', { san: 50 });
    const wrongField = await g.act(
      {
        type: 'check.request',
        field: 'dex',
        characterIds: [c.id],
        sanity: { success: '0', fail: '1' },
      },
      (m) => m.type === 'error',
    );
    expect(errOf(wrongField)).toBe('sanityLoss');
    const bad = await g.act(
      {
        type: 'check.request',
        field: 'san',
        characterIds: [c.id],
        sanity: { success: '0', fail: 'x' },
      },
      (m) => m.type === 'error',
    );
    expect(errOf(bad)).toBe('sanityLoss');
  });
});
