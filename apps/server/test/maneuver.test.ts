import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Character, ClientMessage, Combat, ServerMessage, Token } from '@vtt/shared';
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

/** Ada (ST 60, gewinnt jede Probe) neben Ork (ST/GE 1); Ada am Zug. */
async function setup() {
  const gm = await setupGm(srv.base);
  const adv = await createAdventure(gm, true);
  const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
  const g = await Client.connect(srv.base, adv.id, gm);
  const a = await Client.connect(srv.base, adv.id, alex);
  open.push(g, a);
  const alexId = a.state.me.playerId!;
  const scene = g.state.scenes.find((s) => s.id === g.state.adventure.activeSceneId)!;
  const cell = scene.gridSize;
  g.send({ type: 'fog.update', sceneId: scene.id, enabled: false });
  await g.settle(g.messages.length);
  const center = (n: number) => (n + 60) * cell + cell / 2;
  const makeToken = async (name: string, cx: number, owner: string | null, characterId: string) => {
    const t = tokOf(
      await g.act(
        {
          type: 'token.create',
          sceneId: scene.id,
          name,
          assetId: null,
          color: '#aa3333',
          x: center(cx),
          y: center(2),
          size: 1,
          hidden: false,
          ownerPlayerId: owner,
        },
        (m) => tokOf(m)?.name === name,
      ),
    )!;
    await g.act(
      { type: 'token.update', id: t.id, characterId },
      (m) => tokOf(m)?.id === t.id && tokOf(m)!.characterId === characterId,
    );
    return t;
  };
  const makeSheet = async (name: string, owner: string | null, str: number) => {
    const c = charOf(
      await g.act(
        { type: 'character.create', name, templateId: 'dnd5e', ownerPlayerId: owner },
        (m) => charOf(m)?.name === name,
      ),
    )!;
    await g.act(
      {
        type: 'character.update',
        id: c.id,
        values: { hp: 20, hpMax: 20, str, dex: str, speed: '9 m' },
      },
      (m) => charOf(m)?.id === c.id && charOf(m)!.values['str'] === str,
    );
    return c;
  };
  const ada = await makeSheet('Ada', alexId, 60);
  const adaTok = await makeToken('Ada', 2, alexId, ada.id);
  const ork = await makeSheet('Ork', null, 1);
  const orcTok = await makeToken('Ork', 3, null, ork.id);
  await g.act(
    {
      type: 'combat.add',
      entries: [
        { name: 'Ada', tokenId: adaTok.id, characterId: ada.id, hidden: false, initiative: 20 },
        { name: 'Ork', tokenId: orcTok.id, characterId: ork.id, hidden: false, initiative: 5 },
      ],
    },
    (m) => (combatOf(m)?.combatants.length ?? 0) === 2,
  );
  await g.act({ type: 'combat.start' }, (m) => !!combatOf(m)?.active);
  await a.settle(a.messages.length);
  const act = async (c: Client, msg: ClientMessage) => {
    const m = await c.act(msg, (x) => x.type === 'error' || !!combatOf(x));
    await c.settle(c.messages.length);
    await g.settle(g.messages.length);
    return m.type === 'error' ? m.code : null;
  };
  const state = (c: Client, name: string) => {
    const last = [...c.messages].reverse().map(combatOf).find(Boolean)!;
    return last.combatants.find((x) => x.name === name)!;
  };
  const tok = (c: Client, id: string) =>
    [...c.messages]
      .reverse()
      .map(tokOf)
      .find((t) => t?.id === id) ?? c.state.tokens.find((t) => t.id === id)!;
  return { g, a, adaTok, orcTok, act, state, tok, cell, center };
}

describe('Packen und Stoßen', { timeout: 20_000 }, () => {
  it('Packen ersetzt einen Angriff, Ork ist gepackt und zieht beim Bewegen mit', async () => {
    const { g, a, adaTok, orcTok, act, state, tok, cell } = await setup();
    expect(
      await act(a, { type: 'combat.maneuver', maneuver: 'grapple', targetId: orcTok.id }),
    ).toBeNull();
    expect(state(a, 'Ada')).toMatchObject({ action: 'attack', attacks: 1, grapples: [orcTok.id] });
    expect(tok(g, orcTok.id).conditions).toContain('grappled');
    expect(
      g.messages.some((m) => m.type === 'message' && m.item.i18n?.key === 'logGrappleOk'),
    ).toBe(true);
    // Ada geht ein Feld nach links: Ork folgt.
    await a.act(
      { type: 'token.move', id: adaTok.id, x: adaTok.x - cell, y: adaTok.y },
      (m) => tokOf(m)?.id === orcTok.id,
    );
    await g.settle(g.messages.length);
    expect(tok(g, orcTok.id).x).toBe(orcTok.x - cell);
    // Loslassen ist frei.
    expect(
      await act(a, { type: 'combat.maneuver', maneuver: 'release', targetId: orcTok.id }),
    ).toBeNull();
    expect(state(a, 'Ada')).not.toHaveProperty('grapples');
    expect(tok(g, orcTok.id).conditions).not.toContain('grappled');
  });

  it('Wegstoßen schiebt ein Feld, Umstoßen macht liegend', async () => {
    const { g, a, orcTok, act, tok, cell } = await setup();
    expect(
      await act(a, {
        type: 'combat.maneuver',
        maneuver: 'shove',
        mode: 'prone',
        targetId: orcTok.id,
      }),
    ).toBeNull();
    expect(tok(g, orcTok.id).conditions).toContain('prone');
    // SL darf weiter (Aktion schon verbraucht).
    expect(
      await act(g, {
        type: 'combat.maneuver',
        maneuver: 'shove',
        mode: 'push',
        targetId: orcTok.id,
      }),
    ).toBeNull();
    expect(tok(g, orcTok.id).x).toBe(orcTok.x + cell);
  });

  it('Abstand, Größe und Befreien ohne Griff werden geprüft', async () => {
    const { g, a, orcTok, act, cell } = await setup();
    await g.act(
      { type: 'token.move', id: orcTok.id, x: orcTok.x + 3 * cell, y: orcTok.y },
      (m) => tokOf(m)?.id === orcTok.id,
    );
    expect(
      await act(a, { type: 'combat.maneuver', maneuver: 'grapple', targetId: orcTok.id }),
    ).toBe('maneuverTooFar');
    await g.act(
      { type: 'token.update', id: orcTok.id, size: 3 },
      (m) => tokOf(m)?.id === orcTok.id && tokOf(m)!.size === 3,
    );
    expect(
      await act(g, { type: 'combat.maneuver', maneuver: 'grapple', targetId: orcTok.id }),
    ).toBe('maneuverTooLarge');
    expect(await act(a, { type: 'combat.maneuver', maneuver: 'escape' })).toBe('notGrappled');
    expect(await act(a, { type: 'combat.maneuver', maneuver: 'grapple' })).toBe('maneuverTarget');
  });

  it('Befreien kostet die Aktion; der schwache Ork kommt nicht frei', async () => {
    const { g, a, orcTok, act, state, tok } = await setup();
    await act(a, { type: 'combat.maneuver', maneuver: 'grapple', targetId: orcTok.id });
    await g.act({ type: 'combat.next' }, (m) => !!combatOf(m));
    expect(await act(g, { type: 'combat.maneuver', maneuver: 'escape' })).toBeNull();
    expect(state(g, 'Ork')).toMatchObject({ action: 'other' });
    expect(tok(g, orcTok.id).conditions).toContain('grappled');
    expect(
      g.messages.some((m) => m.type === 'message' && m.item.i18n?.key === 'logEscapeFail'),
    ).toBe(true);
  });

  it('Kampfende löst den Griff', async () => {
    const { g, a, orcTok, act, tok } = await setup();
    await act(a, { type: 'combat.maneuver', maneuver: 'grapple', targetId: orcTok.id });
    await g.act({ type: 'combat.end' }, (m) => combatOf(m)?.active === false);
    await g.settle(g.messages.length);
    expect(tok(g, orcTok.id).conditions).not.toContain('grappled');
  });
});
