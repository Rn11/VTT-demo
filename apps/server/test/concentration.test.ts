import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Character, ClientMessage, Message, ServerMessage, Token } from '@vtt/shared';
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

const tokOf = (m: ServerMessage): Token | null =>
  m.type === 'upsert' && m.kind === 'token' ? (m.item as Token) : null;
const charOf = (m: ServerMessage): Character | null =>
  m.type === 'upsert' && m.kind === 'character' ? (m.item as Character) : null;
const msgOf = (m: ServerMessage): Message | null => (m.type === 'message' ? m.item : null);
const combatOf = (m: ServerMessage) => (m.type === 'combat' ? m.state : null);
const logKey = (key: string) => (m: ServerMessage) => msgOf(m)?.i18n?.key === key;

async function setup() {
  const gm = await setupGm(srv.base);
  const adv = await createAdventure(gm, true);
  const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
  const g = await Client.connect(srv.base, adv.id, gm);
  const a = await Client.connect(srv.base, adv.id, alex);
  open.push(g, a);
  const alexId = a.state.me.playerId!;
  const sceneId = g.state.adventure.activeSceneId!;
  const makeToken = async (name: string, ownerPlayerId: string | null) =>
    tokOf(
      await g.act(
        {
          type: 'token.create',
          sceneId,
          name,
          assetId: null,
          color: '#aa3333',
          x: 100,
          y: 100,
          size: 1,
          hidden: false,
          ownerPlayerId,
        },
        (m) => tokOf(m)?.name === name,
      ),
    )!;
  const ada = charOf(
    await g.act(
      { type: 'character.create', name: 'Ada', templateId: 'dnd5e', ownerPlayerId: alexId },
      (m) => charOf(m)?.name === 'Ada',
    ),
  )!;
  // KO 1 (−5): gegen SG 30 misslingt jede Konzentrationsrettung.
  await g.act(
    { type: 'character.update', id: ada.id, values: { con: 1, hp: 100, hpMax: 100 } },
    (m) => charOf(m)?.id === ada.id && charOf(m)!.values['con'] === 1,
  );
  const adaTok = await makeToken('Ada', alexId);
  await g.act(
    { type: 'token.update', id: adaTok.id, characterId: ada.id },
    (m) => tokOf(m)?.id === adaTok.id && tokOf(m)?.hp === 100,
  );
  const orc = await makeToken('Ork', null);
  await g.act(
    {
      type: 'combat.add',
      entries: [{ name: 'Ork', tokenId: orc.id, characterId: null, hidden: false, initiative: 5 }],
    },
    (m) => (combatOf(m)?.combatants.length ?? 0) === 1,
  );
  await g.act({ type: 'combat.start' }, (m) => !!combatOf(m)?.active);
  return { g, a, ada, adaTok, orc };
}

type Ctx = Awaited<ReturnType<typeof setup>>;

/** Alex wirkt „Person festhalten“ mit Konzentration, SL lässt den Ork scheitern (SG 40). */
async function holdOrc({ g, a, ada, orc }: Ctx, label = 'Person festhalten') {
  const cast: ClientMessage = {
    type: 'spell.cast',
    label,
    as: ada.id,
    targetIds: [orc.id],
    ability: 'wis',
    dc: 40,
    half: false,
    condition: 'paralyzed',
    rounds: 10,
    repeat: true,
    concentration: true,
  };
  const marked = a.next(
    (m) => charOf(m)?.id === ada.id && !!charOf(m)!.conditions.includes('concentrating'),
  );
  const msg = msgOf(await a.act(cast, (m) => msgOf(m)?.text === label))!;
  await marked;
  await g.act(
    { type: 'save.roll', messageId: msg.id, tokenIds: [orc.id] },
    (m) => tokOf(m)?.id === orc.id && tokOf(m)!.conditions.includes('paralyzed'),
  );
  return msg;
}

describe('Konzentration', () => {
  it('neuer Konzentrationszauber beendet den alten samt Zustand und Kampfeffekt', async () => {
    const c = await setup();
    const { g, a, ada, orc } = c;
    await holdOrc(c);
    const freed = g.next(
      (m) => tokOf(m)?.id === orc.id && !tokOf(m)!.conditions.includes('paralyzed'),
    );
    const noEffect = g.next((m) => combatOf(m)?.combatants[0]?.effects.length === 0);
    const ended = a.next(logKey('logConcReplaced'));
    await a.act(
      { type: 'dice.roll', expression: '1d4', label: 'Segen', as: ada.id, concentration: true },
      (m) => msgOf(m)?.text === 'Segen',
    );
    await freed;
    await noEffect;
    expect(msgOf(await ended)!.i18n!.params).toMatchObject({
      name: 'Ada',
      spell: 'Person festhalten',
    });
  });

  it('Schaden: KO-Rettung gegen SG max(10, Schaden/2); Misslingen beendet Konzentration', async () => {
    const c = await setup();
    const { g, a, ada, adaTok, orc } = c;
    await holdOrc(c);
    const fail = a.next(logKey('logConcSaveFail'));
    const broken = a.next(logKey('logConcBroken'));
    const freed = g.next(
      (m) => tokOf(m)?.id === orc.id && !tokOf(m)!.conditions.includes('paralyzed'),
    );
    const unmarked = a.next(
      (m) => tokOf(m)?.id === adaTok.id && !tokOf(m)!.conditions.includes('concentrating'),
    );
    await g.act(
      { type: 'token.hpDelta', ids: [adaTok.id], delta: -60 },
      (m) => tokOf(m)?.hp === 40,
    );
    const roll = msgOf(await fail)!;
    expect(roll.i18n!.params).toMatchObject({ name: 'Ada', dc: 30 });
    expect(roll.roll).not.toBeNull();
    await broken;
    await freed;
    await unmarked;

    // KO 30 (+10): kleiner Schaden (SG 10) hält den Zauber.
    await g.act(
      { type: 'character.update', id: ada.id, values: { con: 30 } },
      (m) => charOf(m)?.id === ada.id && charOf(m)!.values['con'] === 30,
    );
    await holdOrc(c, 'Netz');
    const ok = a.next(logKey('logConcSaveOk'));
    await g.act({ type: 'token.hpDelta', ids: [adaTok.id], delta: -2 }, (m) => tokOf(m)?.hp === 38);
    expect(msgOf(await ok)!.i18n!.params).toMatchObject({ dc: 10 });

    // 0 TP beendet die Konzentration ohne Wurf.
    const down = a.next(logKey('logConcDown'));
    await g.act({ type: 'token.hpDelta', ids: [adaTok.id], delta: -50 }, (m) => tokOf(m)?.hp === 0);
    expect(msgOf(await down)!.i18n!.params).toMatchObject({ spell: 'Netz' });
  });

  it('Entfernen von „konzentriert“ beendet den Zauber still; ohne Konzentration kein Wurf', async () => {
    const c = await setup();
    const { g, a, ada, adaTok, orc } = c;
    await holdOrc(c);
    const freed = g.next(
      (m) => tokOf(m)?.id === orc.id && !tokOf(m)!.conditions.includes('paralyzed'),
    );
    await a.act(
      { type: 'character.update', id: ada.id, conditions: [] },
      (m) => charOf(m)?.id === ada.id && charOf(m)!.conditions.length === 0,
    );
    await freed;
    // Kein Konzentrationswurf ohne Konzentration.
    const since = g.messages.length;
    await g.act({ type: 'token.hpDelta', ids: [adaTok.id], delta: -5 }, (m) => tokOf(m)?.hp === 95);
    const later = await g.settle(since);
    expect(later.some((m) => msgOf(m)?.i18n?.key?.startsWith('logConc'))).toBe(false);
  });
});
