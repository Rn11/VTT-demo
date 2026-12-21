import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Message, ServerMessage, StatsResponse } from '@vtt/shared';
import {
  Agent,
  Client,
  createAdventure,
  joinPlayer,
  setupGm,
  startServer,
  type Server,
} from './helpers';

let srv: Server;
const open: Client[] = [];

beforeEach(async () => {
  srv = await startServer();
});
afterEach(async () => {
  open.splice(0).forEach((c) => c.close());
  await srv.close();
});

const msgOf = (m: ServerMessage): Message | null => (m.type === 'message' ? m.item : null);

async function setup() {
  const gm = await setupGm(srv.base);
  const adv = await createAdventure(gm);
  const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
  const g = await Client.connect(srv.base, adv.id, gm);
  const a = await Client.connect(srv.base, adv.id, alex);
  open.push(g, a);
  const url = `/api/adventures/${adv.id}/stats`;
  const stats = async (who: Agent) => (await who.get(url)).json as StatsResponse;
  const roll = (c: Client, hidden = false) =>
    c.act({ type: 'dice.roll', expression: 'd20', hidden }, (m) => msgOf(m)?.kind === 'roll');
  return { gm, alex, g, a, url, stats, roll };
}

const counts = (rows: StatsResponse['totalRolls']) => rows.map((r) => [r.name, r.rolls]);

describe('Würfelstatistik', () => {
  it('zeigt Spielern keine verdeckten Würfe der SL, der SL schon', async () => {
    const { gm, alex, g, a, stats, roll } = await setup();
    await roll(g);
    await roll(g, true);
    await roll(a);
    await roll(a, true);
    expect(counts((await stats(gm)).totalRolls)).toEqual([
      ['Alex', 2],
      ['Leitung', 2],
    ]);
    const mine = await stats(alex);
    expect(counts(mine.totalRolls)).toEqual([
      ['Alex', 2],
      ['Leitung', 1],
    ]);
    // Rückblick fürs gemeinsame Tagebuch: für beide gleich und ohne Verdecktes.
    const recap = (await stats(gm)).recap;
    expect(counts(recap.rolls)).toEqual([
      ['Alex', 1],
      ['Leitung', 1],
    ]);
    expect(mine.recap).toEqual(recap);
  });

  it('lässt Einträge einer Teilgruppe aus Rückblick und fremder Statistik', async () => {
    const { gm, alex, g, a, stats, roll } = await setup();
    await roll(a);
    const { session } = await stats(gm);
    await roll(g);
    srv.db
      .prepare(
        "UPDATE messages SET audience = '[]', created_at = created_at + 5000 WHERE author_id = 'gm'",
      )
      .run();
    const forGm = await stats(gm);
    expect(counts(forGm.totalRolls)).toEqual([
      ['Alex', 1],
      ['Leitung', 1],
    ]);
    expect(counts(forGm.recap.rolls)).toEqual([['Alex', 1]]);
    expect(forGm.session).toEqual(session);
    expect(counts((await stats(alex)).totalRolls)).toEqual([['Alex', 1]]);
  });

  it('trennt Sitzungen an langen Pausen', async () => {
    const { gm, g, a, stats, roll } = await setup();
    await roll(a);
    srv.db.prepare('UPDATE messages SET created_at = created_at - 86400000').run();
    await roll(a);
    // Vorbereitung der SL und Chat am Folgetag verschieben die Sitzung nicht.
    const { session } = await stats(gm);
    await roll(g, true);
    await g.act({ type: 'chat.send', text: 'Bis bald' }, (m) => msgOf(m)?.kind === 'chat');
    srv.db
      .prepare(
        "UPDATE messages SET created_at = created_at + 86400000 WHERE hidden = 1 OR kind = 'chat'",
      )
      .run();
    const s = await stats(gm);
    expect(s.session).toEqual(session);
    expect(counts(s.totalRolls)).toEqual([
      ['Alex', 2],
      ['Leitung', 1],
    ]);
    expect(counts(s.sessionRolls)[0]).toEqual(['Alex', 1]);
    expect(counts(s.recap.rolls)).toEqual([['Alex', 1]]);
  });

  it('meldet Kampfende; ein ganz verdeckter Kampf bleibt SL-Wissen', async () => {
    const { gm, g, a, stats } = await setup();
    const fight = async (hidden: boolean) => {
      await g.act(
        {
          type: 'combat.add',
          entries: [{ name: 'Ork', tokenId: null, characterId: null, initiative: 5, hidden }],
        },
        (m) => m.type === 'combat',
      );
      await g.act({ type: 'combat.start' }, (m) => m.type === 'combat' && m.state.active);
      await g.act({ type: 'combat.end' }, (m) => msgOf(m)?.i18n?.key === 'logCombatEnd');
    };
    await fight(true);
    await fight(false);
    expect((await stats(gm)).recap.combats).toEqual([1]);
    const seen = (await a.settle(0)).filter((m) => msgOf(m)?.i18n?.key === 'logCombatEnd');
    expect(seen).toHaveLength(1);
    // Ohne laufenden Kampf keine Meldung.
    const since = g.messages.length;
    g.send({ type: 'combat.end' });
    expect((await g.settle(since)).some((m) => msgOf(m) !== null)).toBe(false);
  });

  it('verweigert Fremden den Zugriff', async () => {
    const { url } = await setup();
    expect((await new Agent(srv.base).get(url)).status).toBe(404);
  });
});
