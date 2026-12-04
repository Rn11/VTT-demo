import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DAY, HOUR, type Message, type ServerMessage, type Token } from '@vtt/shared';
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

const timeOf = (m: ServerMessage) => (m.type === 'time' ? m : null);
const msgOf = (m: ServerMessage): Message | null => (m.type === 'message' ? m.item : null);
const tokOf = (m: ServerMessage): Token | null =>
  m.type === 'upsert' && m.kind === 'token' ? (m.item as Token) : null;

async function setup() {
  const gm = await setupGm(srv.base);
  const adv = await createAdventure(gm, true);
  const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
  const g = await Client.connect(srv.base, adv.id, gm);
  const a = await Client.connect(srv.base, adv.id, alex);
  open.push(g, a);
  return { g, a };
}

describe('Spielzeit', () => {
  it('startet verdeckt: SL sieht Tag 1, 08:00, Spieler nichts', async () => {
    const { g, a } = await setup();
    expect(g.state.time).toEqual({ seconds: 8 * HOUR, shown: false });
    expect(a.state.time).toBeNull();

    // Verdeckt vorstellen: Spieler bekommen weder Zeit noch Protokoll.
    const since = a.messages.length;
    const log = g.next((m) => msgOf(m)?.i18n?.key === 'logTimeHours');
    await g.act({ type: 'time.advance', seconds: HOUR }, (m) => !!timeOf(m));
    expect((await log).type).toBe('message');
    const seen = await a.settle(since);
    expect(seen.filter((m) => timeOf(m)?.state)).toEqual([]);
    expect(seen.some((m) => msgOf(m)?.i18n?.key?.startsWith('logTime'))).toBe(false);
  });

  it('eingeblendet: alle sehen Vorstellen und Setzen', async () => {
    const { g, a } = await setup();
    const shown = a.next((m) => timeOf(m)?.state?.shown === true);
    g.send({ type: 'time.show', shown: true });
    expect(timeOf(await shown)!.state).toEqual({ seconds: 8 * HOUR, shown: true });

    const days = a.next((m) => msgOf(m)?.i18n?.key === 'logTimeDays');
    g.send({ type: 'time.advance', seconds: 2 * DAY });
    expect(msgOf(await days)!.i18n!.params).toEqual({ n: 2, day: 3, clock: '08:00' });

    const set = a.next((m) => timeOf(m)?.state?.seconds === 5 * DAY + 21 * HOUR);
    g.send({ type: 'time.set', seconds: 5 * DAY + 21 * HOUR });
    await set;

    // Ausblenden: Spieler bekommen null.
    const hidden = a.next((m) => !!timeOf(m) && timeOf(m)!.state === null);
    g.send({ type: 'time.show', shown: false });
    await hidden;
  });

  it('Spieler dürfen die Zeit nicht stellen', async () => {
    const { a } = await setup();
    const err = await a.act({ type: 'time.advance', seconds: HOUR }, (m) => m.type === 'error');
    expect(err.type === 'error' && err.code).toBe('forbidden');
  });

  it('Gruppenrast stellt die Uhr um 8 Stunden vor', async () => {
    const { g } = await setup();
    const t = await g.act(
      { type: 'party.rest', kind: 'long' },
      (m) => timeOf(m)?.state?.seconds === 16 * HOUR,
    );
    expect(timeOf(t)!.state!.shown).toBe(false);
  });

  it('Vorstellen lässt Wirkungen ablaufen und beendet die Konzentration', async () => {
    const { g } = await setup();
    const sceneId = g.state.adventure.activeSceneId!;
    const mk = async (name: string, x: number) =>
      tokOf(
        await g.act(
          {
            type: 'token.create',
            sceneId,
            name,
            assetId: null,
            color: '#aa3333',
            x,
            y: 100,
            size: 1,
            hidden: false,
            ownerPlayerId: null,
          },
          (m) => tokOf(m)?.name === name,
        ),
      )!;
    const priest = await mk('Priester', 100);
    const ogre = await mk('Oger', 160);
    await g.act(
      {
        type: 'spell.buff',
        label: 'Schild des Glaubens',
        as: priest.id,
        buff: 'shieldOfFaith',
        targetIds: [ogre.id],
      },
      (m) => tokOf(m)?.id === ogre.id && !!tokOf(m)!.buffs,
    );
    // 1 Minute = 10 Runden weniger, Wirkung bleibt.
    await g.act(
      { type: 'time.advance', seconds: 60 },
      (m) => tokOf(m)?.id === ogre.id && tokOf(m)!.buffs?.[0]?.rounds === 90,
    );
    // 1 Stunde: Wirkung (10 Minuten) abgelaufen.
    const ended = g.next((m) => msgOf(m)?.i18n?.key === 'logBuffExpired');
    await g.act(
      { type: 'time.advance', seconds: HOUR },
      (m) => tokOf(m)?.id === ogre.id && !tokOf(m)!.buffs,
    );
    await ended;
  });

  it('Kampfende zählt die Runden als Spielzeit (6 s je Runde)', async () => {
    const { g } = await setup();
    const combatOf = (m: ServerMessage) => (m.type === 'combat' ? m.state : null);
    await g.act(
      {
        type: 'combat.add',
        entries: [
          { name: 'A', tokenId: null, characterId: null, hidden: false, initiative: 10 },
          { name: 'B', tokenId: null, characterId: null, hidden: false, initiative: 5 },
        ],
      },
      (m) => (combatOf(m)?.combatants.length ?? 0) === 2,
    );
    await g.act({ type: 'combat.start' }, (m) => !!combatOf(m)?.active);
    await g.act({ type: 'combat.next' }, (m) => !!combatOf(m));
    await g.act({ type: 'combat.next' }, (m) => combatOf(m)?.round === 2);
    const log = g.next((m) => msgOf(m)?.i18n?.key === 'logTimeRounds');
    await g.act({ type: 'combat.end' }, (m) => timeOf(m)?.state?.seconds === 8 * HOUR + 12);
    expect(msgOf(await log)!.i18n!.params['n']).toBe(2);
  });
});
