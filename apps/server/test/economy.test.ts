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

/** SL + Spieler Alex; Ada (Zusätzlicher Angriff) neben Ork (Mehrfachangriff: drei). Ada am Zug. */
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
  const makeToken = async (name: string, cx: number, owner: string | null) =>
    tokOf(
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
  const makeSheet = async (name: string, owner: string | null, features: string) => {
    const c = charOf(
      await g.act(
        { type: 'character.create', name, templateId: 'dnd5e', ownerPlayerId: owner },
        (m) => charOf(m)?.name === name,
      ),
    )!;
    await g.act(
      { type: 'character.update', id: c.id, values: { hp: 20, hpMax: 20, ac: 1, features } },
      (m) => charOf(m)?.id === c.id && charOf(m)!.values['features'] === features,
    );
    return c;
  };
  const ada = await makeSheet('Ada', alexId, 'Zusätzlicher Angriff: zweimal angreifen.');
  const adaTok = await makeToken('Ada', 2, alexId);
  const ork = await makeSheet('Ork', null, 'Mehrfachangriff: Ein Biss und zwei Klauenangriffe.');
  const orcTok = await makeToken('Ork', 3, null);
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
  /** Wurf; liefert Fehlercode oder null. */
  const roll = async (c: Client, as: string, extra: Partial<ClientMessage> = {}) => {
    const m = await c.act(
      { type: 'dice.roll', expression: 'd20', as, ...extra } as ClientMessage,
      (x) => x.type === 'error' || (x.type === 'message' && x.item.kind === 'roll'),
    );
    await c.settle(c.messages.length);
    return m.type === 'error' ? m.code : null;
  };
  const state = (c: Client, name: string) => {
    const last = [...c.messages].reverse().map(combatOf).find(Boolean)!;
    return last.combatants.find((x) => x.name === name)!;
  };
  const next = async () => {
    await g.act({ type: 'combat.next' }, (m) => !!combatOf(m));
    await g.settle(g.messages.length);
    await a.settle(a.messages.length);
  };
  return { g, a, ada, ork, adaTok, orcTok, roll, state, next, makeToken, scene, cell, center };
}

describe('Aktionsökonomie', { timeout: 20_000 }, () => {
  it('Angriff verbraucht die Aktion; Zusätzlicher Angriff erlaubt zwei, dann gesperrt', async () => {
    const { a, ada, orcTok, roll, state } = await setup();
    const attack = { attack: { targetIds: [orcTok.id] } };
    expect(await roll(a, ada.id, attack)).toBeNull();
    expect(state(a, 'Ada')).toMatchObject({ action: 'attack', attacks: 1 });
    expect(await roll(a, ada.id, attack)).toBeNull();
    expect(await roll(a, ada.id, attack)).toBe('actionSpent');
    // Ohne Kosten (Fertigkeitswurf) geht immer.
    expect(await roll(a, ada.id)).toBeNull();
  });

  it('Aktion, Bonusaktion getrennt; SL darf über das Limit', async () => {
    const { g, a, ada, roll, state } = await setup();
    expect(await roll(a, ada.id, { cost: 'action' })).toBeNull();
    expect(await roll(a, ada.id, { cost: 'attack' })).toBe('actionSpent');
    expect(await roll(a, ada.id, { cost: 'bonus' })).toBeNull();
    expect(await roll(a, ada.id, { cost: 'bonus' })).toBe('bonusSpent');
    expect(await roll(g, ada.id, { cost: 'bonus' })).toBeNull();
    expect(state(g, 'Ada')).toMatchObject({ action: 'other', bonus: true });
  });

  it('Mehrfachangriff des Monsters: drei Angriffe; neuer Zug erneuert alles', async () => {
    const { g, ork, roll, state, next } = await setup();
    await next();
    for (let i = 0; i < 3; i++) expect(await roll(g, ork.id, { cost: 'attack' })).toBeNull();
    expect(state(g, 'Ork')).toMatchObject({ action: 'attack', attacks: 3 });
    await next();
    await next();
    expect(state(g, 'Ork').action).toBeUndefined();
    expect(state(g, 'Ork').attacks).toBeUndefined();
  });

  it('Reaktion außerhalb des eigenen Zugs, erneuert sich zu Zugbeginn', async () => {
    const { a, ada, roll, state, next } = await setup();
    await next();
    // Nicht am Zug: Aktion zählt nicht, Reaktion schon.
    expect(await roll(a, ada.id, { cost: 'action' })).toBeNull();
    expect(state(a, 'Ada').action).toBeUndefined();
    expect(await roll(a, ada.id, { cost: 'reaction' })).toBeNull();
    expect(await roll(a, ada.id, { cost: 'reaction' })).toBe('reactionSpent');
    await next();
    expect(state(a, 'Ada').reaction).toBeUndefined();
  });

  it('Spurt verbraucht die Aktion, aus = zurück; nach Angriff kein Spurt', async () => {
    const { a, ada, roll, state } = await setup();
    await a.act({ type: 'combat.dash', on: true }, (m) => !!combatOf(m)?.combatants[0]?.dash);
    expect(state(a, 'Ada')).toMatchObject({ action: 'dash', dash: true });
    expect(await roll(a, ada.id, { cost: 'attack' })).toBe('actionSpent');
    await a.act(
      { type: 'combat.dash', on: false },
      (m) => combatOf(m)?.combatants[0]?.dash === false,
    );
    expect(state(a, 'Ada').action).toBeUndefined();
    expect(await roll(a, ada.id, { cost: 'attack' })).toBeNull();
    const err = await a.act({ type: 'combat.dash', on: true }, (m) => m.type === 'error');
    expect(err.type === 'error' && err.code).toBe('actionSpent');
  });

  it('Zauber wirken kostet standardmäßig die Aktion', async () => {
    const { a, ada, orcTok, state } = await setup();
    await a.act(
      {
        type: 'spell.cast',
        label: 'Donnerwelle',
        as: ada.id,
        targetIds: [orcTok.id],
        ability: 'con',
        dc: 13,
        half: true,
        damage: '2d8',
      },
      (m) => m.type === 'message',
    );
    await a.settle(a.messages.length);
    expect(state(a, 'Ada').action).toBe('other');
  });

  it('von Hand: Spieler markiert eigenes als verbraucht, holt nichts zurück; SL schon', async () => {
    const { g, a, state } = await setup();
    const id = state(a, 'Ada').id;
    const orkId = state(a, 'Ork').id;
    await a.act(
      { type: 'combat.economy', id, slot: 'bonus', used: true },
      (m) => !!combatOf(m)?.combatants[0]?.bonus,
    );
    const no = await a.act(
      { type: 'combat.economy', id, slot: 'bonus', used: false },
      (m) => m.type === 'error',
    );
    expect(no.type === 'error' && no.code).toBe('forbidden');
    const foreign = await a.act(
      { type: 'combat.economy', id: orkId, slot: 'action', used: true },
      (m) => m.type === 'error',
    );
    expect(foreign.type === 'error' && foreign.code).toBe('forbidden');
    await g.act(
      { type: 'combat.economy', id, slot: 'bonus', used: false },
      (m) => combatOf(m)?.combatants[0]?.bonus === false,
    );
  });
});

describe('Standardaktionen', { timeout: 20_000 }, () => {
  const lastChar = (c: Client, id: string) =>
    [...c.messages]
      .reverse()
      .map(charOf)
      .find((x) => x?.id === id)!;
  const system = (c: Client, key: string) =>
    c.messages.filter((m) => m.type === 'message' && m.item.i18n?.key === key);
  const standard = async (c: Client, extra: Record<string, unknown>) => {
    const m = await c.act(
      { type: 'combat.standard', ...extra } as ClientMessage,
      (x) => x.type === 'error' || !!combatOf(x),
    );
    await c.settle(c.messages.length);
    return m.type === 'error' ? m.code : null;
  };
  /** Angriff; liefert die Vorteil-Quellen und den Modus. */
  const attack = async (c: Client, as: string, targetId: string) => {
    const m = await c.act(
      { type: 'dice.roll', expression: 'd20+2', as, attack: { targetIds: [targetId] } },
      (x) => x.type === 'error' || (x.type === 'message' && !!x.item.attack),
    );
    await c.settle(c.messages.length);
    if (m.type !== 'message') throw new Error(m.type === 'error' ? m.code : m.type);
    const adv = m.item.attack!.advantage;
    return {
      mode: adv?.mode ?? 'normal',
      reasons: adv?.sources.map((x) => ('reason' in x ? x.reason : x.condition)) ?? [],
    };
  };

  it('Rückzug verbraucht die Aktion: kein Gelegenheitsangriff, endet mit dem Zug', async () => {
    const { a, adaTok, state, next, cell } = await setup();
    expect(await standard(a, { action: 'disengage' })).toBeNull();
    expect(state(a, 'Ada')).toMatchObject({ action: 'disengage', disengage: true });
    await a.act(
      { type: 'token.move', id: adaTok.id, x: adaTok.x - 3 * cell, y: adaTok.y },
      (m) => !!combatOf(m),
    );
    await a.settle(a.messages.length);
    expect(system(a, 'logOpportunity')).toHaveLength(0);
    expect(system(a, 'logDisengage')).toHaveLength(1);
    // Zweite Aktion im selben Zug: gesperrt.
    expect(await standard(a, { action: 'dodge' })).toBe('actionSpent');
    await next();
    expect(state(a, 'Ada').disengage).toBeUndefined();
  });

  it('Ausweichen: Angriffe mit Nachteil, GE-Rettung mit Vorteil, bis zum nächsten Zug', async () => {
    const { g, a, ork, adaTok, state, next } = await setup();
    expect(await standard(a, { action: 'dodge' })).toBeNull();
    await next();
    expect(state(g, 'Ada').dodge).toBe(true);
    expect(await attack(g, ork.id, adaTok.id)).toEqual({
      mode: 'disadvantage',
      reasons: ['dodge'],
    });
    const cast = await g.act(
      {
        type: 'spell.cast',
        label: 'Feuerball',
        as: ork.id,
        targetIds: [adaTok.id],
        ability: 'dex',
        dc: 15,
        half: true,
        damage: '1d6',
      },
      (m) => m.type === 'message' && !!m.item.save,
    );
    const msgId = cast.type === 'message' ? cast.item.id : '';
    const saved = await a.act(
      { type: 'save.roll', messageId: msgId, tokenIds: [adaTok.id] },
      (m) => m.type === 'message' && m.item.save?.targets[0]?.outcome !== 'pending',
    );
    const roll = saved.type === 'message' ? saved.item.save!.targets[0]!.roll : null;
    expect(roll?.expression).toMatch(/^2d20kh1/);
    await next();
    expect(state(a, 'Ada').dodge).toBeUndefined();
  });

  it('Helfen: nur mit Ziel daneben; nächster Angriff eines Verbündeten mit Vorteil, einmal', async () => {
    const { g, a, ada, orcTok, state, makeToken } = await setup();
    expect(await standard(a, { action: 'help' })).toBe('helpTarget');
    const far = await makeToken('Fern', 9, null);
    expect(await standard(a, { action: 'help', targetId: far.id })).toBe('helpTooFar');
    expect(await standard(a, { action: 'help', targetId: orcTok.id })).toBeNull();
    expect(state(a, 'Ada')).toMatchObject({ action: 'help', help: orcTok.id });
    // Wer hilft, hat selbst keinen Vorteil.
    expect((await attack(g, ada.id, orcTok.id)).reasons).not.toContain('help');
    const bob = await makeToken('Bob', 4, null);
    expect(await attack(g, bob.id, orcTok.id)).toEqual({ mode: 'advantage', reasons: ['help'] });
    expect(state(g, 'Ada').help).toBeUndefined();
    expect((await attack(g, bob.id, orcTok.id)).reasons).not.toContain('help');
  });

  it('Verstecken: Heimlichkeitswurf, Zustand versteckt, Vorteil beim Angriff, danach sichtbar', async () => {
    const { g, a, ada, orcTok, state } = await setup();
    expect(await standard(a, { action: 'hide' })).toBeNull();
    expect(state(a, 'Ada').action).toBe('hide');
    const rolled = a.messages.find((m) => m.type === 'message' && m.item.i18n?.key === 'hideRoll');
    expect(rolled && rolled.type === 'message' && rolled.item.roll?.total).toBeTypeOf('number');
    expect(lastChar(a, ada.id).conditions).toContain('hidden');
    // Aktion verbraucht: SL greift für Ada an (darf über das Limit).
    expect(await attack(g, ada.id, orcTok.id)).toEqual({ mode: 'advantage', reasons: ['hidden'] });
    await a.settle(a.messages.length);
    expect(lastChar(a, ada.id).conditions).not.toContain('hidden');
  });

  it('Raffinierte Aktion: Rückzug/Verstecken als Bonusaktion nur mit Merkmal', async () => {
    const { g, a, ada, state } = await setup();
    expect(await standard(a, { action: 'disengage', bonus: true })).toBe('noCunningAction');
    expect(await standard(a, { action: 'dodge', bonus: true })).toBe('forbidden');
    const features = 'Zusätzlicher Angriff. Raffinierte Aktion: Spurt, Rückzug, Verstecken.';
    await g.act(
      { type: 'character.update', id: ada.id, values: { hp: 20, hpMax: 20, ac: 1, features } },
      (m) => charOf(m)?.id === ada.id,
    );
    expect(await standard(a, { action: 'disengage', bonus: true })).toBeNull();
    expect(state(a, 'Ada')).toMatchObject({ bonus: true, disengage: true });
    expect(state(a, 'Ada').action).toBeUndefined();
  });

  it('Bereithalten: Auslöser im Protokoll; NSC bleibt geheim; Spieler nur im eigenen Zug', async () => {
    const { g, a, state, next } = await setup();
    expect(await standard(a, { action: 'ready', trigger: 'Wenn der Ork zuschlägt' })).toBeNull();
    expect(state(a, 'Ada').ready).toBe(true);
    const log = system(a, 'logReady')[0];
    expect(log?.type === 'message' && log.item.text).toContain('Wenn der Ork zuschlägt');
    await next();
    expect(await standard(a, { action: 'dodge' })).toBe('forbidden');
    expect(await standard(g, { action: 'ready', trigger: 'Geheimplan' })).toBeNull();
    expect(system(g, 'logReady')).toHaveLength(2);
    expect(system(a, 'logReady')).toHaveLength(1);
  });
});
