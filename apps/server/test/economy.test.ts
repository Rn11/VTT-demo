import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  characterQuickRolls,
  type Character,
  type ClientMessage,
  type Combat,
  type Condition,
  type ServerMessage,
  type Token,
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

  /** Dunkelheit der Szene setzen (0 hell, 0,35+ dämmrig, 0,85+ dunkel). */
  const darken = async (g: Client, sceneId: string, darkness: number) => {
    await g.act(
      { type: 'scene.update', id: sceneId, darkness },
      (m) =>
        m.type === 'upsert' &&
        m.kind === 'scene' &&
        (m.item as { darkness: number }).darkness === darkness,
    );
  };

  it('Verstecken im hellen Licht: klar gesehen, misslingt; wer sieht, erfährt nur die SL', async () => {
    const { g, a, ada, ork, orcTok } = await setup();
    await perceive(g, orcTok, ork, -20);
    expect(await standard(a, { action: 'hide' })).toBeNull();
    expect(system(a, 'logHideSeen')).toHaveLength(1);
    expect(lastChar(a, ada.id).conditions).not.toContain('hidden');
    const clear = system(g, 'logHideClear')[0];
    expect(clear?.type === 'message' && clear.item.text).toBe('Klar gesehen von: Ork');
    expect(system(a, 'logHideClear')).toHaveLength(0);
  });

  it('Dunkelheit: Angriff ohne Sicht mit Nachteil, ungesehener Angreifer mit Vorteil; Dunkelsicht aus Bogen', async () => {
    const { g, a, ada, ork, orcTok, adaTok, scene } = await setup();
    await perceive(g, orcTok, ork, 0);
    await darken(g, scene.id, 1);
    // Beide blind im Dunkeln: Vorteil und Nachteil heben sich auf.
    expect(await attack(g, ork.id, adaTok.id)).toEqual({
      mode: 'normal',
      reasons: ['unseenTarget', 'unseenAttacker'],
    });
    // Dunkelsicht 18 m im Bogen → Figur (Raster 1,5 m) 12 Felder.
    await g.act(
      {
        type: 'character.update',
        id: ork.id,
        values: { hp: 20, hpMax: 20, ac: 1, darkvision: 18 },
      },
      (m) => tokOf(m)?.id === orcTok.id && tokOf(m)!.darkvision === 12,
    );
    expect(await attack(g, ork.id, adaTok.id)).toEqual({
      mode: 'advantage',
      reasons: ['unseenAttacker'],
    });
    // Spieler dürfen sich keine Dunkelsicht geben (nur die SL).
    await a.act(
      { type: 'character.update', id: ada.id, values: { darkvision: 300, ac: 2 } },
      (m) => charOf(m)?.id === ada.id && charOf(m)!.values['ac'] === 2,
    );
    expect(lastChar(a, ada.id).values['darkvision']).toBeUndefined();
    // Fackel bei Ada: beide sehen sich.
    await g.act(
      { type: 'token.update', id: adaTok.id, light: 1 },
      (m) => tokOf(m)?.id === adaTok.id && tokOf(m)!.light === 1,
    );
    expect(await attack(g, ork.id, adaTok.id)).toEqual({ mode: 'normal', reasons: [] });
  });

  it('Blindsicht aus dem Bogen hebt blind und unsichtbar auf; Wahre Sicht zeigt Unsichtbare', async () => {
    const { g, a, ork, orcTok, adaTok } = await setup();
    await perceive(g, orcTok, ork, 0);
    const setConds = async (t: Token, conditions: Condition[]) =>
      g.act(
        { type: 'token.update', id: t.id, conditions },
        (m) => tokOf(m)?.id === t.id && tokOf(m)!.conditions.length === conditions.length,
      );
    await setConds(orcTok, ['blinded']);
    await setConds(adaTok, ['invisible']);
    // Blinder Ork gegen unsichtbare Ada: doppelt Nachteil; Ada sieht er auch nicht.
    expect(await attack(g, ork.id, adaTok.id)).toEqual({
      mode: 'disadvantage',
      reasons: ['blinded', 'invisible'],
    });
    // Blindsicht 3 m (2 Felder): Ork nimmt Ada trotzdem wahr.
    await g.act(
      { type: 'character.update', id: ork.id, values: { hp: 20, hpMax: 20, ac: 1, blindsight: 3 } },
      (m) => tokOf(m)?.id === orcTok.id && tokOf(m)!.blindsight === 2,
    );
    expect(await attack(g, ork.id, adaTok.id)).toEqual({ mode: 'normal', reasons: [] });

    // Unsichtbarer Ork (SL-Figur) verschwindet für Spieler; Wahre Sicht an Ada zeigt ihn wieder.
    await setConds(adaTok, []);
    const gone = a.next((m) => m.type === 'remove' && m.kind === 'token' && m.id === orcTok.id);
    await setConds(orcTok, ['invisible']);
    await gone;
    const back = a.next((m) => tokOf(m)?.id === orcTok.id);
    await g.act(
      { type: 'token.update', id: adaTok.id, truesight: 4 },
      (m) => tokOf(m)?.id === adaTok.id && tokOf(m)!.truesight === 4,
    );
    // Fremde Sinne bleiben SL-Wissen.
    expect(await back).toMatchObject({ item: { blindsight: 0, conditions: ['invisible'] } });
  });

  /** Ork-Figur mit Bogen verknüpfen und dessen Wahrnehmung setzen. */
  const perceive = async (g: Client, orcTok: Token, ork: Character, perception: number) => {
    await g.act(
      { type: 'character.update', id: ork.id, values: { hp: 20, hpMax: 20, ac: 1, perception } },
      (m) => charOf(m)?.id === ork.id && charOf(m)!.values['perception'] === perception,
    );
    await g.act(
      { type: 'token.update', id: orcTok.id, characterId: ork.id },
      (m) => tokOf(m)?.id === orcTok.id && tokOf(m)!.characterId === ork.id,
    );
  };

  it('Verstecken: Heimlichkeitswurf, Zustand versteckt, Vorteil beim Angriff, danach sichtbar', async () => {
    const { g, a, ada, ork, orcTok, state, scene } = await setup();
    // Passive Wahrnehmung des Orks -10: jeder Wurf reicht. Dämmerlicht: sonst sieht er Ada klar.
    await perceive(g, orcTok, ork, -20);
    await darken(g, scene.id, 0.5);
    expect(await standard(a, { action: 'hide' })).toBeNull();
    expect(system(a, 'logHideOk')).toHaveLength(1);
    // Werte der Feinde nur für die SL; dämmrig = passive Wahrnehmung −5.
    const detail = system(g, 'logHideDetail')[0];
    expect(detail?.type === 'message' && detail.item.text).toBe('Passive Wahrnehmung: Ork -15');
    expect(system(a, 'logHideDetail')).toHaveLength(0);
    expect(state(a, 'Ada').action).toBe('hide');
    const rolled = a.messages.find((m) => m.type === 'message' && m.item.i18n?.key === 'hideRoll');
    expect(rolled && rolled.type === 'message' && rolled.item.roll?.total).toBeTypeOf('number');
    expect(lastChar(a, ada.id).conditions).toContain('hidden');
    // Aktion verbraucht: SL greift für Ada an (darf über das Limit).
    expect(await attack(g, ada.id, orcTok.id)).toEqual({ mode: 'advantage', reasons: ['hidden'] });
    await a.settle(a.messages.length);
    expect(lastChar(a, ada.id).conditions).not.toContain('hidden');
  });

  it('Verstecken misslingt gegen hohe passive Wahrnehmung; Wand dazwischen schützt', async () => {
    const { g, a, ada, ork, orcTok, scene, cell, center, next } = await setup();
    await perceive(g, orcTok, ork, 40);
    expect(await standard(a, { action: 'hide' })).toBeNull();
    expect(system(a, 'logHideSeen')).toHaveLength(1);
    expect(lastChar(a, ada.id).conditions).not.toContain('hidden');
    // Neuer Zug für Ada; Wand zwischen Ada und Ork.
    await next();
    await next();
    const x = center(2) + cell / 2;
    await g.act(
      { type: 'walls.update', sceneId: scene.id, add: [x, center(2) - cell, x, center(2) + cell] },
      (m) => m.type === 'upsert' && m.kind === 'scene',
    );
    expect(await standard(a, { action: 'hide' })).toBeNull();
    expect(system(a, 'logHideOk')).toHaveLength(1);
    expect(lastChar(a, ada.id).conditions).toContain('hidden');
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

  /** Ada mit Langschwert (Angriff) und Zauber „Feuerball“ (Platz Grad 3). */
  const arm = async (g: Client, ada: Character) => {
    const items = [
      {
        kind: 'ability' as const,
        name: 'Feuerball',
        qty: 1,
        note: '',
        roll: '8d6',
        uses: null,
        usesMax: null,
        level: 3,
      },
    ];
    const quickRolls = [
      { label: 'Langschwert', expression: 'd20+5' },
      { label: 'Langschwert Schaden', expression: '1d8+3' },
    ];
    const c = charOf(
      await g.act(
        {
          type: 'character.update',
          id: ada.id,
          items,
          quickRolls,
          values: { hp: 20, hpMax: 20, ac: 1, slotMax3: 2, slot3: 2 },
        },
        (m) => charOf(m)?.id === ada.id && charOf(m)!.items.length === 1,
      ),
    )!;
    const spell = characterQuickRolls(c).find((q) => q.use?.slot)!;
    return { spell };
  };

  it('Bereithalten mit Angriff: Auslösen per Reaktion außerhalb des Zugs, nur einmal', async () => {
    const { g, a, ada, orcTok, state, next } = await setup();
    await arm(g, ada);
    expect(
      await standard(a, {
        action: 'ready',
        trigger: 'Wenn der Ork näher kommt',
        readied: { label: 'Langschwert' },
      }),
    ).toBeNull();
    expect(state(a, 'Ada').readied).toEqual({ label: 'Langschwert' });
    expect(system(a, 'logReadyWhat')).toHaveLength(1);
    // Unbekannter Schnellwurf: abgelehnt.
    await next();
    await next();
    expect(await standard(a, { action: 'ready', readied: { label: 'Quatsch' } })).toBe('notFound');
    expect(
      await standard(a, { action: 'ready', trigger: 'x', readied: { label: 'Langschwert' } }),
    ).toBeNull();
    await next();
    const hit = await a.act(
      {
        type: 'dice.roll',
        expression: 'd20+5',
        label: 'Langschwert',
        as: ada.id,
        attack: { targetIds: [orcTok.id], damage: '1d8+3' },
        cost: 'reaction',
        readied: true,
      },
      (x) => x.type === 'error' || (x.type === 'message' && !!x.item.attack),
    );
    expect(hit.type).toBe('message');
    await a.settle(a.messages.length);
    expect(state(a, 'Ada')).toMatchObject({ reaction: true });
    expect(state(a, 'Ada').ready).toBeUndefined();
    expect(state(a, 'Ada').readied).toBeUndefined();
    const again = await a.act(
      { type: 'dice.roll', expression: 'd20', label: 'Langschwert', as: ada.id, readied: true },
      (x) => x.type === 'error' || x.type === 'message',
    );
    expect(again).toMatchObject({ type: 'error', code: 'notReadied' });
  });

  it('Bereithalten mit Zauber: Platz sofort, Konzentration bis Auslösen bzw. Verfall', async () => {
    const { g, a, ada, state, next } = await setup();
    const { spell } = await arm(g, ada);
    // Client-Angaben zu Grad/Konzentration zählen nicht unter dem Zaubergrad.
    const readied = { label: spell.label, use: { ...spell.use!, slot: 1 }, concentration: true };
    expect(await standard(a, { action: 'ready', trigger: 'Tür', readied })).toBeNull();
    expect(state(a, 'Ada').readied).toMatchObject({ label: spell.label, spell: true, slot: 3 });
    expect(lastChar(a, ada.id).values['slot3']).toBe(1);
    expect(lastChar(a, ada.id).conditions).toContain('concentrating');
    await next();
    // Anderer Wurf als der bereitgehaltene: abgelehnt (kein Zauber ohne Platz).
    const swap = await a.act(
      { type: 'dice.roll', expression: '9d6', label: 'Anderes', as: ada.id, readied: true },
      (x) => x.type === 'error' || x.type === 'message',
    );
    expect(swap).toMatchObject({ type: 'error', code: 'notReadied' });
    const cast = await a.act(
      {
        type: 'dice.roll',
        expression: spell.expression,
        label: spell.label,
        as: ada.id,
        use: spell.use,
        cost: 'reaction',
        readied: true,
      },
      (x) => x.type === 'error' || (x.type === 'message' && x.item.kind === 'roll'),
    );
    expect(cast.type).toBe('message');
    await a.settle(a.messages.length);
    // Kein zweiter Platz; Konzentration (Zauber ohne Konzentration) endet still.
    expect(lastChar(a, ada.id).values['slot3']).toBe(1);
    expect(lastChar(a, ada.id).conditions).not.toContain('concentrating');
    expect(state(a, 'Ada').reaction).toBe(true);

    // Erneut bereithalten, aber nicht auslösen: verfällt zu Beginn des eigenen Zugs.
    await next();
    expect(await standard(a, { action: 'ready', trigger: 'Tür', readied })).toBeNull();
    expect(lastChar(a, ada.id).values['slot3']).toBe(0);
    await next();
    await next();
    expect(system(a, 'logReadyLapsed')).toHaveLength(1);
    expect(lastChar(a, ada.id).conditions).not.toContain('concentrating');
    expect(state(a, 'Ada').readied).toBeUndefined();
  });

  it('Bereithalten eines NSC: Spieler sehen weder Bereithalten noch Inhalt', async () => {
    const { g, a, state, next } = await setup();
    await next();
    expect(await standard(g, { action: 'ready', trigger: 'Geheim' })).toBeNull();
    expect(state(g, 'Ork')).toMatchObject({ ready: true, readied: { secret: true } });
    expect(state(a, 'Ork').ready).toBeUndefined();
    expect(state(a, 'Ork').readied).toBeUndefined();
  });
});
