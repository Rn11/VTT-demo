import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ClientMessage, ServerMessage, Speech } from '@vtt/shared';
import { Client, createAdventure, joinPlayer, setupGm, startServer, type Server } from './helpers';

/* NSC im Gespräch (#210): Wer bekommt Sprechblase oder Porträt, und was verrät es? */

let srv: Server;
const open: Client[] = [];
beforeEach(async () => {
  srv = await startServer();
});
afterEach(async () => {
  open.splice(0).forEach((c) => c.close());
  await srv.close();
});

const isUpsert = (kind: string) => (m: ServerMessage) => m.type === 'upsert' && m.kind === kind;
const isError = (m: ServerMessage) => m.type === 'error';
const idOf = (m: ServerMessage) => (m as unknown as { item: { id: string } }).item.id;
const speeches = (ms: ServerMessage[]): Speech[] =>
  ms.flatMap((m) => (m.type === 'speech' ? [m.speech] : []));

async function setup() {
  const gm = await setupGm(srv.base);
  const adv = await createAdventure(gm);
  const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
  const bea = await joinPlayer(srv.base, adv.inviteToken, 'Bea');
  const g = await Client.connect(srv.base, adv.id, gm);
  const a = await Client.connect(srv.base, adv.id, alex);
  const b = await Client.connect(srv.base, adv.id, bea);
  open.push(g, a, b);
  const sceneId = idOf(await g.act({ type: 'scene.create', name: 'Markt' }, isUpsert('scene')));
  const token = async (name: string, extra: Partial<ClientMessage> = {}) =>
    idOf(
      await g.act(
        {
          type: 'token.create',
          sceneId,
          name,
          assetId: null,
          color: '#666666',
          x: 100,
          y: 100,
          size: 1,
          hidden: false,
          ownerPlayerId: null,
          ...extra,
        } as ClientMessage,
        isUpsert('token'),
      ),
    );
  /** Sprechen und abwarten, was jeder Empfänger davon bekommt. */
  const say = async (from: Client, msg: Omit<ClientMessage & { type: 'chat.send' }, 'type'>) => {
    const all = [g, a, b];
    const since = all.map((c) => c.messages.length);
    from.send({ type: 'chat.send', ...msg });
    const got = [];
    for (const [i, c] of all.entries()) got.push(await c.settle(since[i]!));
    return { gm: got[0]!, a: got[1]!, b: got[2]! };
  };
  return { g, a, b, sceneId, token, say };
}

describe('Sprechblasen', () => {
  it('steht bei allen über der sichtbaren Figur, nach der Nachricht', async () => {
    const { g, token, say } = await setup();
    const smith = await token('Schmied');
    const got = await say(g, { text: 'Willkommen!', as: smith });
    for (const ms of [got.gm, got.a, got.b]) {
      expect(speeches(ms)).toEqual([
        { messageId: expect.any(String), tokenIds: [smith], big: false, image: null },
      ]);
      const kinds = ms.map((m) => m.type).filter((x) => x === 'message' || x === 'speech');
      expect(kinds).toEqual(['message', 'speech']);
    }
  });

  it('verrät verborgene Figuren nicht und schweigt ohne Sprecher', async () => {
    const { g, token, say } = await setup();
    const spy = await token('Spitzel', { hidden: true } as Partial<ClientMessage>);
    const got = await say(g, { text: 'Psst', as: spy });
    expect(speeches(got.gm)).toHaveLength(1);
    expect(speeches(got.a)).toEqual([]);
    expect(JSON.stringify(got.a)).not.toContain(spy);
    expect(speeches((await say(g, { text: 'Es regnet' })).a)).toEqual([]);
  });

  it('folgt dem Flüstern: Wer die Zeile nicht liest, sieht keine Blase', async () => {
    const { g, a, token, say } = await setup();
    const smith = await token('Schmied');
    const got = await say(g, { text: 'Nur für dich', as: smith, to: [a.state.me.playerId!] });
    expect(speeches(got.a)).toHaveLength(1);
    expect(got.b.filter((m) => m.type === 'speech' || m.type === 'message')).toEqual([]);
  });

  it('gilt auch für Charaktere der Spieler', async () => {
    const { g, a, token, say } = await setup();
    const owner = a.state.me.playerId!;
    const hero = idOf(
      await g.act(
        { type: 'character.create', name: 'Elandra', templateId: 'free', ownerPlayerId: owner },
        isUpsert('character'),
      ),
    );
    const figure = await token('Elandra', { ownerPlayerId: owner } as Partial<ClientMessage>);
    const got = await say(a, { text: 'Hallo', as: hero });
    expect(speeches(got.b)[0]?.tokenIds).toEqual([figure]);
  });
});

describe('Großes Porträt', () => {
  it('zeigt nur die Spielleitung', async () => {
    const { a, token } = await setup();
    await token('Schmied');
    const err = await a.act({ type: 'chat.send', text: 'Ich!', big: true }, isError);
    expect(err).toMatchObject({ type: 'error' });
  });

  it('erreicht alle Leser, bei verborgener Figur ohne Figur und Bild', async () => {
    const { g, token, say } = await setup();
    const ghost = await token('Geist', { hidden: true } as Partial<ClientMessage>);
    const got = await say(g, { text: 'Buh', as: ghost, big: true });
    expect(speeches(got.a)).toEqual([
      { messageId: expect.any(String), tokenIds: [], big: true, image: null },
    ]);
  });
});

describe('NSC aus der Tabelle', () => {
  it('legt Bogen mit Notiz und verborgene Figur an; Spieler erfahren nichts', async () => {
    const { g, a, sceneId } = await setup();
    const since = [g.messages.length, a.messages.length];
    g.send({
      type: 'npc.create',
      name: 'Mara Holt',
      templateId: 'dnd5e',
      note: { label: 'Notiz', value: 'Mara Holt, braut Bier' },
      place: { sceneId, x: 99_999, y: 50, hidden: true },
    });
    const got = await g.settle(since[0]!);
    const item = (kind: string) =>
      got.flatMap((m) => (m.type === 'upsert' && m.kind === kind ? [m.item] : [])).at(-1);
    const sheet = item('character') as unknown as { id: string };
    expect(sheet).toMatchObject({
      name: 'Mara Holt',
      templateId: 'dnd5e',
      ownerPlayerId: null,
      custom: [{ label: 'Notiz', value: 'Mara Holt, braut Bier' }],
    });
    expect(item('token')).toMatchObject({ characterId: sheet.id, hidden: true, sceneId });
    expect((item('token') as unknown as { x: number }).x).toBeLessThan(99_999);
    expect(JSON.stringify(await a.settle(since[1]!))).not.toContain('Mara');
  });

  it('dürfen Spieler nicht', async () => {
    const { a } = await setup();
    const msg: ClientMessage = {
      type: 'npc.create',
      name: 'X',
      templateId: 'free',
      note: { label: '', value: '' },
      place: null,
    };
    expect(await a.act(msg, isError)).toMatchObject({ type: 'error' });
  });
});
