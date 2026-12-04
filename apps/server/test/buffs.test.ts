import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Character, Message, ServerMessage, Token } from '@vtt/shared';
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
const buffOn = (id: string, key: string) => (m: ServerMessage) =>
  tokOf(m)?.id === id && !!tokOf(m)!.buffs?.some((b) => b.key === key);

async function setup() {
  const gm = await setupGm(srv.base);
  const adv = await createAdventure(gm, true);
  const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
  const g = await Client.connect(srv.base, adv.id, gm);
  const a = await Client.connect(srv.base, adv.id, alex);
  open.push(g, a);
  const alexId = a.state.me.playerId!;
  const sceneId = g.state.adventure.activeSceneId!;
  const makeToken = async (name: string, ownerPlayerId: string | null, x = 100) =>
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
  await g.act(
    { type: 'character.update', id: ada.id, values: { hp: 30, hpMax: 30, ac: 15, wis: 10 } },
    (m) => charOf(m)?.id === ada.id && charOf(m)!.values['ac'] === 15,
  );
  const adaTok = await makeToken('Ada', alexId);
  await g.act(
    { type: 'token.update', id: adaTok.id, characterId: ada.id },
    (m) => tokOf(m)?.id === adaTok.id && tokOf(m)?.hp === 30,
  );
  const orc = await makeToken('Ork', null, 160);
  await g.act(
    {
      type: 'combat.add',
      entries: [
        { name: 'Ada', tokenId: adaTok.id, characterId: ada.id, hidden: false, initiative: 20 },
        { name: 'Ork', tokenId: orc.id, characterId: null, hidden: false, initiative: 5 },
      ],
    },
    (m) => (combatOf(m)?.combatants.length ?? 0) === 2,
  );
  await g.act({ type: 'combat.start' }, (m) => !!combatOf(m)?.active);
  return { g, a, ada, adaTok, orc };
}

describe('Dauerwirkungen', () => {
  it('Segnen: an Zielen, Runden am Wirker-Zug, endet mit der Konzentration', async () => {
    const { g, a, ada, adaTok, orc } = await setup();
    const gmSees = g.next(buffOn(orc.id, 'bless'));
    const playerSees = a.next(buffOn(adaTok.id, 'bless'));
    const focused = a.next(
      (m) => charOf(m)?.id === ada.id && charOf(m)!.conditions.includes('concentrating'),
    );
    a.send({
      type: 'spell.buff',
      label: 'Segnen',
      as: ada.id,
      buff: 'bless',
      targetIds: [adaTok.id, orc.id],
    });
    expect(tokOf(await gmSees)!.buffs).toEqual([{ key: 'bless', rounds: 10, caster: ada.id }]);
    // Spieler erfahren den Wirker nicht.
    expect(tokOf(await playerSees)!.buffs).toEqual([{ key: 'bless', rounds: 10, caster: null }]);
    await focused;

    // Zug des Orks: nichts; wieder Ada: eine Runde weniger.
    await g.act({ type: 'combat.next' }, (m) => !!combatOf(m));
    const ticked = g.next((m) => tokOf(m)?.id === orc.id && tokOf(m)!.buffs?.[0]?.rounds === 9);
    g.send({ type: 'combat.next' });
    await ticked;

    // Konzentration endet → Wirkung weg.
    const gone = g.next((m) => tokOf(m)?.id === orc.id && !tokOf(m)!.buffs);
    a.send({ type: 'character.update', id: ada.id, conditions: [] });
    await gone;
  });

  it('Schild des Glaubens erhöht die RK beim Angriff; verdeckt sehen Spieler nichts', async () => {
    const { g, a, adaTok, orc } = await setup();
    const shielded = g.next(buffOn(adaTok.id, 'shieldOfFaith'));
    g.send({
      type: 'spell.buff',
      label: 'Schild des Glaubens',
      as: orc.id,
      buff: 'shieldOfFaith',
      targetIds: [adaTok.id],
      hidden: true,
    });
    await shielded;
    const since = a.messages.length;
    const attack = msgOf(
      await g.act(
        {
          type: 'dice.roll',
          expression: '1d20+3',
          label: 'Keule',
          as: orc.id,
          attack: { targetIds: [adaTok.id] },
        },
        (m) => msgOf(m)?.text === 'Keule',
      ),
    )!;
    expect(attack.attack!.targets[0]!.ac).toBe(17);
    const seen = await a.settle(since);
    expect(seen.some((m) => tokOf(m)?.id === adaTok.id && !!tokOf(m)!.buffs)).toBe(false);
  });

  it('Hast: höchstens ein Ziel', async () => {
    const { a, ada, adaTok, orc } = await setup();
    const err = await a.act(
      {
        type: 'spell.buff',
        label: 'Hast',
        as: ada.id,
        buff: 'haste',
        targetIds: [adaTok.id, orc.id],
      },
      (m) => m.type === 'error',
    );
    expect(err.type === 'error' && err.code).toBe('buffTargets');
  });

  it('Verlangsamen wirkt nur bei misslungener Rettung', async () => {
    const { g, a, ada, orc } = await setup();
    const msg = msgOf(
      await a.act(
        {
          type: 'spell.cast',
          label: 'Verlangsamen',
          as: ada.id,
          targetIds: [orc.id],
          ability: 'wis',
          dc: 40,
          half: false,
          concentration: true,
          buff: 'slow',
        },
        (m) => msgOf(m)?.text === 'Verlangsamen',
      ),
    )!;
    expect(msg.save?.buff).toBe('slow');
    const slowed = await g.act(
      { type: 'save.roll', messageId: msg.id, tokenIds: [orc.id] },
      buffOn(orc.id, 'slow'),
    );
    expect(tokOf(slowed)!.buffs![0]!.caster).toBe(ada.id);
    // Kampfende beendet 1-Minuten-Zauber.
    const gone = g.next((m) => tokOf(m)?.id === orc.id && !tokOf(m)!.buffs);
    g.send({ type: 'combat.end' });
    await gone;
  });
});
