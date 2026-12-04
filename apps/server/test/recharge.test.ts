import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  DAY,
  HOUR,
  type Character,
  type Message,
  type ServerMessage,
  type SheetItem,
} from '@vtt/shared';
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
const dawnLog = (m: ServerMessage) => msgOf(m)?.i18n?.key === 'logDawnRecharge';

const wand = (uses: number): SheetItem => ({
  kind: 'item',
  name: 'Zauberstab',
  qty: 1,
  note: 'Zauberstab · 7 Ladungen – Erhält täglich 1W6+1 Ladungen zurück.',
  roll: '3d4+3',
  uses,
  usesMax: 7,
});

async function sheet(g: Client, name: string, owner: string | null, items: SheetItem[]) {
  const c = charOf(
    await g.act(
      { type: 'character.create', name, templateId: 'dnd5e', ownerPlayerId: owner },
      (m) => charOf(m)?.name === name,
    ),
  )!;
  await g.act(
    { type: 'character.update', id: c.id, items },
    (m) => charOf(m)?.id === c.id && charOf(m)?.items.length === items.length,
  );
  return c.id;
}

async function setup() {
  const gm = await setupGm(srv.base);
  const adv = await createAdventure(gm);
  const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
  const bo = await joinPlayer(srv.base, adv.inviteToken, 'Bo');
  const g = await Client.connect(srv.base, adv.id, gm);
  const a = await Client.connect(srv.base, adv.id, alex);
  const b = await Client.connect(srv.base, adv.id, bo);
  open.push(g, a, b);
  const alexId = g.state.players.find((p) => p.name === 'Alex')!.id;
  const ada = await sheet(g, 'Ada', alexId, [wand(0)]);
  const npc = await sheet(g, 'Hexer', null, [wand(1)]);
  return { g, a, b, ada, npc };
}

describe('Morgendämmerung lädt Gegenstände auf', () => {
  it('Vorstellen über 06:00 würfelt Ladungen; Protokoll nur Besitzer + SL', async () => {
    const { g, a, b, ada, npc } = await setup();
    const sinceB = b.messages.length;
    const sinceA = a.messages.length;
    const mine = a.next((m) => charOf(m)?.id === ada && charOf(m)!.items[0]!.uses! > 0);
    const npcLog = g.next((m) => dawnLog(m) && msgOf(m)!.i18n!.params!['name'] === 'Hexer');
    g.send({ type: 'time.advance', seconds: DAY });
    const uses = charOf(await mine)!.items[0]!.uses!;
    expect(uses).toBeGreaterThanOrEqual(2);
    expect(uses).toBeLessThanOrEqual(7);
    await npcLog;
    const seenA = await a.settle(sinceA);
    expect(seenA.filter(dawnLog).map((m) => msgOf(m)!.i18n!.params!['name'])).toEqual(['Ada']);
    const seenB = await b.settle(sinceB);
    expect(seenB.some(dawnLog)).toBe(false);
    expect(seenB.some((m) => charOf(m)?.id === npc)).toBe(false);
  });

  it('ohne Morgendämmerung (08:00 → 16:00) und bei langer Einzelrast keine Ladungen', async () => {
    const { g, ada } = await setup();
    await g.act({ type: 'time.advance', seconds: 8 * HOUR }, (m) => m.type === 'time');
    const rested = await g.act({ type: 'character.rest', id: ada, kind: 'long' }, (m) =>
      Boolean(charOf(m)?.id === ada),
    );
    expect(charOf(rested)!.items[0]!.uses).toBe(0);
  });
});
