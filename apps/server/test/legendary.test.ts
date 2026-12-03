import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Character, ClientMessage, Combat, Message, ServerMessage, Token } from '@vtt/shared';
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
const combatOf = (m: ServerMessage): Combat | null => (m.type === 'combat' ? m.state : null);
const msgOf = (m: ServerMessage): Message | null => (m.type === 'message' ? m.item : null);

const DRAGON = [
  'Legendäre Resistenz (1/Tag): Misslingt ein Rettungswurf, besteht er stattdessen.',
  'Legendäre Aktionen (3): Entdecken; Schwanzangriff; Flügelangriff (kostet 2 Aktionen).',
].join('\n\n');

/** SL + Spieler Alex; Ada (Spieler, Initiative 20) und Drache (NSC, 5). Ada am Zug. */
async function setup() {
  const gm = await setupGm(srv.base);
  const adv = await createAdventure(gm, true);
  const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
  const g = await Client.connect(srv.base, adv.id, gm);
  const a = await Client.connect(srv.base, adv.id, alex);
  open.push(g, a);
  const alexId = a.state.me.playerId!;
  const scene = g.state.scenes.find((s) => s.id === g.state.adventure.activeSceneId)!;
  g.send({ type: 'fog.update', sceneId: scene.id, enabled: false });
  await g.settle(g.messages.length);
  const makeSheet = async (name: string, owner: string | null, features: string) => {
    const c = charOf(
      await g.act(
        { type: 'character.create', name, templateId: 'dnd5e', ownerPlayerId: owner },
        (m) => charOf(m)?.name === name,
      ),
    )!;
    await g.act(
      { type: 'character.update', id: c.id, values: { hp: 50, hpMax: 50, ac: 10, features } },
      (m) => charOf(m)?.id === c.id && charOf(m)!.values['features'] === features,
    );
    const tok = tokOf(
      await g.act(
        {
          type: 'token.create',
          sceneId: scene.id,
          name,
          assetId: null,
          color: '#aa3333',
          x: 200 + (owner ? 0 : 100),
          y: 200,
          size: 1,
          hidden: false,
          ownerPlayerId: owner,
        },
        (m) => tokOf(m)?.name === name,
      ),
    )!;
    await g.act(
      { type: 'token.update', id: tok.id, characterId: c.id },
      (m) => tokOf(m)?.id === tok.id && tokOf(m)!.characterId === c.id,
    );
    return { c, tok };
  };
  const ada = await makeSheet('Ada', alexId, '');
  const dragon = await makeSheet('Drache', null, DRAGON);
  await g.act(
    {
      type: 'combat.add',
      entries: [
        { name: 'Ada', tokenId: ada.tok.id, characterId: ada.c.id, hidden: false, initiative: 20 },
        {
          name: 'Drache',
          tokenId: dragon.tok.id,
          characterId: dragon.c.id,
          hidden: false,
          initiative: 5,
        },
      ],
    },
    (m) => (combatOf(m)?.combatants.length ?? 0) === 2,
  );
  await g.act({ type: 'combat.start' }, (m) => !!combatOf(m)?.active);
  await a.settle(a.messages.length);
  const state = (c: Client, name: string) => {
    const last = [...c.messages].reverse().map(combatOf).find(Boolean)!;
    return last.combatants.find((x) => x.name === name)!;
  };
  const next = async () => {
    await g.act({ type: 'combat.next' }, (m) => !!combatOf(m));
    await g.settle(g.messages.length);
    await a.settle(a.messages.length);
  };
  /** Aktion senden; Fehlercode oder null. */
  const act = async (msg: ClientMessage) => {
    const m = await g.act(msg, (x) => x.type === 'error' || x.type === 'combat');
    await g.settle(g.messages.length);
    await a.settle(a.messages.length);
    return m.type === 'error' ? m.code : null;
  };
  return { g, a, ada, dragon, state, next, act };
}

describe('Monster-Spezialfähigkeiten', { timeout: 20_000 }, () => {
  it('legendäre Aktionen: Vorrat mit Kosten, nicht im eigenen Zug, frisch zu Zugbeginn', async () => {
    const { g, a, state, next, act } = await setup();
    const id = state(g, 'Drache').id;
    expect(await act({ type: 'combat.legendary', id, option: 'Flügelangriff' })).toBeNull();
    expect(state(g, 'Drache').legendary).toBe(2);
    expect(await act({ type: 'combat.legendary', id, option: 'Flügelangriff' })).toBe(
      'legendarySpent',
    );
    expect(await act({ type: 'combat.legendary', id, option: 'Schwanzangriff' })).toBeNull();
    expect(state(g, 'Drache').legendary).toBe(3);
    // Spieler sehen den Vorrat nicht, wohl aber die Ankündigung.
    expect(state(a, 'Drache').legendary).toBeUndefined();
    expect(a.messages.map(msgOf).some((m) => m?.text.includes('Schwanzangriff'))).toBe(true);
    await next();
    expect(state(g, 'Drache').legendary).toBeUndefined();
    expect(await act({ type: 'combat.legendary', id, option: 'Entdecken' })).toBe(
      'legendaryOwnTurn',
    );
    // Nur die SL.
    const err = await a.act(
      { type: 'combat.legendary', id, option: 'Entdecken' },
      (m) => m.type === 'error',
    );
    expect(err.type === 'error' && err.code).toBe('forbidden');
  });

  it('Aufladung: Odem verbraucht, W6 zu Zugbeginn nur für die SL', async () => {
    const { g, a, ada, dragon, state, next } = await setup();
    await next();
    await g.act(
      {
        type: 'spell.cast',
        label: 'Feuerodem (Aufladung 5–6)',
        as: dragon.c.id,
        targetIds: [ada.tok.id],
        ability: 'dex',
        dc: 17,
        half: true,
        damage: '16d6',
      },
      (m) => m.type === 'combat',
    );
    await g.settle(g.messages.length);
    await a.settle(a.messages.length);
    expect(state(g, 'Drache').recharge).toEqual(['Feuerodem (Aufladung 5–6)']);
    expect(state(a, 'Drache').recharge).toBeUndefined();
    await next();
    const before = a.messages.length;
    await next();
    const log = g.messages.map(msgOf).find((m) => m?.i18n?.key.startsWith('logRecharge'));
    expect(log?.hidden).toBe(true);
    const ok = (log?.roll?.total ?? 0) >= 5;
    expect(log?.i18n?.key).toBe(ok ? 'logRechargeOk' : 'logRechargeNo');
    expect(state(g, 'Drache').recharge).toEqual(ok ? undefined : ['Feuerodem (Aufladung 5–6)']);
    expect(
      a.messages
        .slice(before)
        .map(msgOf)
        .some((m) => m?.i18n?.key.startsWith('logRecharge')),
    ).toBe(false);
  });

  it('legendäre Resistenz: misslungene Rettung wird bestanden, dann aufgebraucht', async () => {
    const { g, dragon, state } = await setup();
    const cast = async () => {
      const m = await g.act(
        {
          type: 'spell.cast',
          label: 'Unmöglich',
          as: null,
          targetIds: [dragon.tok.id],
          ability: 'wis',
          dc: 40,
          half: false,
          condition: 'stunned',
        },
        (x) => !!msgOf(x)?.save,
      );
      const saved = await g.act(
        { type: 'save.roll', messageId: msgOf(m)!.id, tokenIds: [dragon.tok.id] },
        (x) => msgOf(x)?.save?.targets[0]?.outcome !== 'pending' && !!msgOf(x)?.save,
      );
      await g.settle(g.messages.length);
      return msgOf(saved)!.save!.targets[0]!;
    };
    expect(await cast()).toMatchObject({ outcome: 'success', legendary: true });
    expect(state(g, 'Drache').legendaryResist).toBe(1);
    const second = await cast();
    expect(second.outcome).toBe('fail');
    expect(second.legendary).toBeUndefined();
  });
});
