import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type {
  CasterAction,
  Character,
  ClientMessage,
  Combat,
  Message,
  SheetItem,
  Token,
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

const item = (it: Partial<SheetItem> & { name: string }): SheetItem => ({
  kind: 'item',
  qty: 1,
  note: '',
  roll: '',
  uses: null,
  usesMax: null,
  ...it,
});
const ability = (name: string, uses: number): SheetItem =>
  item({ kind: 'ability', name, uses, usesMax: uses });

/** Letzter Stand einer Entität bzw. des Kampfs beim Client. */
function latest(c: Client) {
  const back = [...c.messages].reverse();
  const entity =
    <T>(kind: string) =>
    (id: string): T => {
      const m = back.find((x) => x.type === 'upsert' && x.kind === kind && x.item.id === id);
      return (m as { item: T } | undefined)!.item;
    };
  return {
    char: entity<Character>('character'),
    token: entity<Token>('token'),
    combat: (back.find((x) => x.type === 'combat') as { state: Combat }).state,
    message: (id: string) =>
      (back.find((x) => x.type === 'message' && x.item.id === id) as { item: Message } | undefined)
        ?.item,
  };
}

/** Held (Spieler Alex, Feld 2) gegen Ork (SL, Feld 3); Freund (Spieler Bea) auf Wunschfeld. */
async function setup(
  hero: { values: Character['values']; items: SheetItem[] },
  opts: { foe?: Character['values']; friendCell?: number; friend?: typeof hero } = {},
) {
  const gm = await setupGm(srv.base);
  const adv = await createAdventure(gm, true);
  const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
  const bea = await joinPlayer(srv.base, adv.inviteToken, 'Bea');
  const g = await Client.connect(srv.base, adv.id, gm);
  const a = await Client.connect(srv.base, adv.id, alex);
  const b = await Client.connect(srv.base, adv.id, bea);
  open.push(g, a, b);
  const scene = g.state.scenes.find((s) => s.id === g.state.adventure.activeSceneId)!;
  const cell = scene.gridSize;
  g.send({ type: 'fog.update', sceneId: scene.id, enabled: false });
  const make = async (
    name: string,
    owner: string | null,
    at: number,
    sheet: { values: Character['values']; items: SheetItem[] },
  ) => {
    const made = await g.act(
      { type: 'character.create', name, templateId: 'dnd5e', ownerPlayerId: owner },
      (m) => m.type === 'upsert' && m.kind === 'character' && m.item.name === name,
    );
    const id = (made as { item: Character }).item.id;
    const values = { hp: 30, hpMax: 40, str: 16, dex: 10, prof: 2, ac: 10, ...sheet.values };
    g.send({ type: 'character.update', id, values, items: sheet.items });
    const placed = await g.act(
      {
        type: 'token.create',
        sceneId: scene.id,
        name,
        assetId: null,
        color: '#aa3333',
        x: (at + 60) * cell + cell / 2,
        y: 62 * cell + cell / 2,
        size: 1,
        hidden: false,
        ownerPlayerId: owner,
      },
      (m) => m.type === 'upsert' && m.kind === 'token' && m.item.name === name,
    );
    const token = (placed as { item: Token }).item.id;
    await g.act(
      { type: 'token.update', id: token, characterId: id },
      (m) => m.type === 'upsert' && m.kind === 'token' && m.item.characterId === id,
    );
    return { id, token };
  };
  const held = await make('Held', a.state.me.playerId!, 2, hero);
  const orc = await make('Ork', null, 3, { values: opts.foe ?? {}, items: [] });
  const friend = await make(
    'Freund',
    b.state.me.playerId!,
    opts.friendCell ?? 20,
    opts.friend ?? { values: {}, items: [] },
  );
  const entry = (name: string, x: typeof held, initiative: number) => ({
    name,
    tokenId: x.token,
    characterId: x.id,
    hidden: false,
    initiative,
  });
  g.send({
    type: 'combat.add',
    entries: [entry('Held', held, 20), entry('Ork', orc, 10), entry('Freund', friend, 5)],
  });
  await g.act({ type: 'combat.start' }, (m) => m.type === 'combat' && m.state.active);
  await g.settle(0);

  /** Senden, abwarten; Fehlercode oder null. */
  const run = async (c: Client, msg: ClientMessage): Promise<string | null> => {
    const since = c.messages.length;
    c.send(msg);
    const got = await c.settle(since, 20);
    const err = got.find((m) => m.type === 'error');
    return err?.type === 'error' ? (err.code ?? 'error') : null;
  };
  /** Angriff wiederholen (SL würfelt frei), bis `ok` zutrifft. */
  const attack = async (
    c: Client,
    from: typeof held,
    to: typeof held,
    extra: Partial<Extract<ClientMessage, { type: 'dice.roll' }>> = {},
    ok: (m: Message) => boolean = (m) => m.attack!.targets[0]!.outcome === 'hit',
  ): Promise<Message> => {
    for (let i = 0; i < 100; i++) {
      const m = await c.act(
        {
          type: 'dice.roll',
          expression: 'd20+15',
          as: from.id,
          cost: 'reaction',
          attack: { targetIds: [to.token], damage: '1d8+3', damageType: 'slashing' },
          ...extra,
        },
        (x) => (x.type === 'message' && !!x.item.attack) || x.type === 'error',
      );
      if (m.type === 'error') throw new Error(m.code);
      if (m.type === 'message' && ok(m.item)) return m.item;
    }
    throw new Error('kein passender Wurf');
  };
  const use = (c: Client, action: CasterAction, extra: object = {}) =>
    run(c, { type: 'caster.use', as: held.id, action, ...extra } as ClientMessage);
  const sheet = () => latest(g).char(held.id);
  /** Zauber wirken; gibt den Protokolleintrag zurück. */
  const cast = async (c: Client, msg: ClientMessage): Promise<Message> => {
    const m = await c.act(
      msg,
      (x) => (x.type === 'message' && !!(x.item.save ?? x.item.attack)) || x.type === 'error',
    );
    if (m.type !== 'message') throw new Error(m.type === 'error' ? m.code : 'error');
    await g.settle(0);
    return m.item;
  };
  const boost = (c: Client, messageId: string, what: 'stun' | 'empower') =>
    run(c, { type: 'caster.boost', messageId, boost: what });
  const next = (c: Client = g) => run(c, { type: 'combat.next' });
  const me = () => latest(g).combat.combatants.find((x) => x.name === 'Held')!;
  return { g, a, b, held, orc, friend, run, attack, use, boost, next, me, sheet, cast };
}

const MONK = {
  values: { class: 'Mönch 5', dex: 16, wis: 14, prof: 3 },
  items: [ability('Ki (5 Punkte)', 5)],
};
const CLERIC = {
  values: { class: 'Kleriker 5', wis: 16, prof: 3, spellDc: 40 },
  items: [ability('Göttliche Macht fokussieren', 1)],
};
const spell = (name: string, level: number, note = 'Aktion, 36 m') =>
  item({ kind: 'ability', name, level, note });
const SORCERER = {
  values: {
    class: 'Zauberer 10',
    cha: 16,
    prof: 4,
    slotMax1: 4,
    slotMax2: 3,
    metamagic1: 'quickened',
    metamagic2: 'heightened',
    metamagic3: 'careful',
  },
  items: [
    ability('Zauberpunkte', 10),
    spell('Brennende Hände', 1, 'Aktion, 4,5 m Kegel'),
    spell('Feuerpfeil', 0),
    spell('Person festhalten', 2),
  ],
};
const known = (...meta: string[]) => ({
  ...SORCERER,
  values: { ...SORCERER.values, metamagic1: meta[0]!, metamagic2: meta[1] ?? '' },
});
const uses = (c: Character, name: string) => c.items.find((x) => x.name.startsWith(name))!.uses;

const saveSpell = (
  as: string,
  targetIds: string[],
  extra: Partial<Extract<ClientMessage, { type: 'spell.cast' }>> = {},
): ClientMessage => ({
  type: 'spell.cast',
  label: 'Brennende Hände',
  as,
  targetIds,
  ability: 'dex',
  dc: 15,
  half: true,
  damage: '8d6',
  ...extra,
});

describe('Ki', { timeout: 30_000 }, () => {
  it('Schlaghagel: erst nach dem Angriff, zwei Schläge für 1 Ki und die Bonusaktion', async () => {
    const { a, b, orc, held, attack, use, me, sheet } = await setup(MONK);
    expect(await use(a, 'flurry', { targetIds: [orc.token] })).toBe('flurryFirst');
    await attack(a, held, orc, { cost: 'attack', label: 'Waffenloser Schlag' }, () => true);
    expect(await use(a, 'flurry')).toBe('flurryTarget');
    expect(await use(a, 'flurry', { targetIds: ['weg'] })).toBe('notFound');
    expect(uses(sheet(), 'Ki')).toBe(5);

    const since = b.messages.length;
    expect(await use(a, 'flurry', { targetIds: [orc.token] })).toBeNull();
    const blows = (await b.settle(since)).filter((m) => m.type === 'message' && m.item.attack);
    expect(blows).toHaveLength(2);
    expect(uses(sheet(), 'Ki')).toBe(4);
    expect(me().bonus).toBeTruthy();
    expect(await use(a, 'flurry', { targetIds: [orc.token] })).toBe('bonusSpent');
    expect(uses(sheet(), 'Ki')).toBe(4);
  });

  it('Geduldige Verteidigung und Schritt des Windes nur im eigenen Zug', async () => {
    const { a, b, use, next, me, sheet } = await setup(MONK);
    expect(await use(b, 'patientDefense')).toBe('notFound');
    expect(await use(a, 'patientDefense')).toBeNull();
    expect(me()).toMatchObject({ dodge: true, bonus: true });
    expect(uses(sheet(), 'Ki')).toBe(4);
    await next();
    expect(await use(a, 'stepDash')).toBe('featureTurn');
  });

  it('ohne Ki geht nichts', async () => {
    const { a, use } = await setup({ ...MONK, items: [ability('Ki', 0)] });
    expect(await use(a, 'stepDisengage')).toBe('poolEmpty');
    expect(await use(a, 'turnUndead')).toBe('featureMissing');
  });

  it('Betäubender Schlag: Rettungswurf auf KO, Angebot nur für den Angreifer', async () => {
    const { g, a, b, held, orc, attack, boost, sheet, run } = await setup(MONK, {
      foe: { con: 1 },
    });
    const hit = await attack(g, held, orc, { label: 'Waffenloser Schlag' });
    await a.settle(0);
    expect(latest(a).message(hit.id)!.attack!.features).toMatchObject({ stun: true });
    expect(latest(b).message(hit.id)!.attack!.features).toBeUndefined();
    expect(await boost(b, hit.id, 'stun')).toBe('forbidden');
    expect(await boost(a, hit.id, 'stun')).toBeNull();
    expect(uses(sheet(), 'Ki')).toBe(4);
    expect(await boost(a, hit.id, 'stun')).toBe('featureGone');

    const asked = [...g.messages].reverse().find((m) => m.type === 'message' && m.item.save);
    const save = (asked as { item: Message }).item;
    expect(save.save).toMatchObject({ ability: 'con', dc: 13, condition: 'stunned' });
    expect(save.save!.targets[0]!.outcome).toBe('pending');
    await run(g, { type: 'save.roll', messageId: save.id, tokenIds: [orc.token] });
    const done = latest(g).message(save.id)!.save!.targets[0]!.outcome;
    expect(latest(g).token(orc.token).conditions.includes('stunned')).toBe(done === 'fail');
  });
});

describe('Untote vertreiben', { timeout: 30_000 }, () => {
  const lastSave = (c: Client) =>
    ([...c.messages].reverse().find((m) => m.type === 'message' && m.item.save) as {
      item: Message;
    })!.item;

  it('trifft nur Untote; Schaden beendet die Flucht', async () => {
    const { g, a, orc, use, run, sheet, me } = await setup(CLERIC, {
      foe: { species: 'Mittelgroßer Untoter', class: 'HG 2' },
    });
    expect(await use(a, 'turnUndead')).toBeNull();
    expect(uses(sheet(), 'Göttliche')).toBe(0);
    expect(me().action).toBeTruthy();
    const { id, save } = lastSave(g);
    expect(save).toMatchObject({ ability: 'wis', condition: 'turned', destroy: 0.5 });
    expect(save!.targets.map((t) => t.tokenId)).toEqual([orc.token]);
    await run(g, { type: 'save.roll', messageId: id, tokenIds: [orc.token] });
    expect(latest(g).token(orc.token).conditions).toContain('turned');
    const foe = () => latest(g).combat.combatants.find((x) => x.name === 'Ork')!;
    expect(foe().effects).toMatchObject([{ condition: 'turned' }]);

    await run(g, { type: 'token.hpDelta', ids: [orc.token], delta: -3 });
    expect(latest(g).token(orc.token).conditions).not.toContain('turned');
    expect(foe().effects).toEqual([]);
    expect(await use(a, 'turnUndead')).toBe('poolEmpty');
  });

  it('zerstört schwache Untote', async () => {
    const { g, a, orc, use, run } = await setup(CLERIC, {
      foe: { species: 'Untoter', class: 'HG 1/4' },
    });
    await use(a, 'turnUndead');
    await run(g, { type: 'save.roll', messageId: lastSave(g).id, tokenIds: [orc.token] });
    expect(latest(g).token(orc.token).hp).toBe(0);
    expect(latest(g).token(orc.token).conditions).not.toContain('turned');
  });

  it('Vorteil gegen Vertreiben sieht nur die SL', async () => {
    const { g, a, orc, use, run } = await setup(CLERIC, {
      foe: { species: 'Untoter', features: 'Vorteil auf Rettungswürfe gegen Untote vertreiben.' },
    });
    await use(a, 'turnUndead');
    await a.settle(0);
    const { id, save } = lastSave(g);
    expect(save!.targets[0]!.mode).toBe('advantage');
    expect(lastSave(a).save!.targets[0]).not.toHaveProperty('mode');
    await run(g, { type: 'save.roll', messageId: id, tokenIds: [orc.token] });
    expect(latest(g).message(id)!.save!.targets[0]!.roll!.expression).toContain('2d20kh1');
  });

  it('ohne Untote bleibt nur der Verbrauch; versteckte verrät es nicht', async () => {
    const { g, a, orc, use, run, sheet } = await setup(CLERIC, { foe: { species: 'Untoter' } });
    await run(g, { type: 'token.update', id: orc.token, hidden: true });
    const since = g.messages.length;
    expect(await use(a, 'turnUndead')).toBeNull();
    const posted = (await g.settle(since)).filter((m) => m.type === 'message');
    expect(posted).toHaveLength(1);
    expect(posted[0]).toMatchObject({ item: { i18n: { key: 'logTurnNone_turnUndead' } } });
    expect(uses(sheet(), 'Göttliche')).toBe(0);
  });
});

describe('Zauberpunkte und Plätze', { timeout: 30_000 }, () => {
  it('wandelt in beide Richtungen um', async () => {
    const { g, a, use, run, held, sheet } = await setup({
      ...SORCERER,
      items: [ability('Zauberpunkte', 10)],
    });
    expect(await use(a, 'slotToPoints', { slots: [2] })).toBe('poolFull');
    expect(await use(a, 'pointsToSlot', { slots: [1] })).toBe('slotFull');
    await run(g, { type: 'character.update', id: held.id, values: { slot2: 1 } });
    expect(await use(a, 'pointsToSlot', { slots: [2] })).toBeNull();
    expect(sheet().values['slot2']).toBe(2);
    expect(uses(sheet(), 'Zauberpunkte')).toBe(7);
    expect(await use(a, 'slotToPoints', { slots: [2] })).toBe('bonusSpent');
    await run(g, { type: 'combat.end' });
    expect(await use(a, 'slotToPoints', { slots: [2] })).toBeNull();
    expect(uses(sheet(), 'Zauberpunkte')).toBe(9);
    expect(sheet().values['slot2']).toBe(1);
  });

  it('Arkane Erholung einmal, nicht im Kampf', async () => {
    const { g, a, use, run, sheet } = await setup({
      values: { class: 'Magier 4', slotMax1: 4, slot1: 1, slotMax2: 3, slot2: 2 },
      items: [],
    });
    expect(await use(a, 'recovery', { slots: [1, 1] })).toBe('recoveryCombat');
    await run(g, { type: 'combat.end' });
    expect(await use(a, 'recovery', { slots: [1, 2] })).toBe('recoverySlots');
    expect(await use(a, 'recovery', { slots: [1, 1] })).toBeNull();
    expect(sheet().values['slot1']).toBe(3);
    expect(uses(sheet(), 'Arkane Erholung')).toBe(0);
    expect(await use(a, 'recovery', { slots: [1] })).toBe('noUses');
  });
});

describe('Metamagie', { timeout: 30_000 }, () => {
  it('Beschleunigt kostet Bonusaktion und 2 Punkte; unbekannte Arten gehen nicht', async () => {
    const { a, held, orc, cast, run, me, sheet } = await setup(SORCERER);
    const quick = saveSpell(held.id, [orc.token], { meta: 'quickened' });
    await cast(a, quick);
    expect(me().bonus).toBeTruthy();
    expect(me().action).toBeFalsy();
    expect(uses(sheet(), 'Zauberpunkte')).toBe(8);
    expect(await run(a, quick)).toBe('bonusSpent');
    expect(uses(sheet(), 'Zauberpunkte')).toBe(8);
    expect(await run(a, { ...quick, meta: 'subtle' } as ClientMessage)).toBe('metaUnknown');
    const other = saveSpell(held.id, [orc.token], { meta: 'quickened', label: 'Odem' });
    expect(await run(a, other)).toBe('metaSpell');
  });

  it('fremder Bogen und leerer Vorrat', async () => {
    const { b, a, held, orc, run } = await setup({
      ...SORCERER,
      items: SORCERER.items.map((x) => (x.name === 'Zauberpunkte' ? { ...x, uses: 1 } : x)),
    });
    const quick = saveSpell(held.id, [orc.token], { meta: 'quickened' });
    expect(await run(b, quick)).not.toBeNull();
    expect(await run(a, quick)).toBe('poolEmpty');
  });

  it('Gesteigert: Nachteil für das erste Ziel, nur die SL sieht es', async () => {
    const { g, a, held, orc, friend, cast, run } = await setup(SORCERER);
    const sent = await cast(
      a,
      saveSpell(held.id, [orc.token, friend.token], { meta: 'heightened' }),
    );
    expect(sent.save!.targets.some((t) => 'mode' in t)).toBe(false);
    const modes = latest(g)
      .message(sent.id)!
      .save!.targets.map((t) => t.mode);
    expect(modes).toEqual(['disadvantage', undefined]);
    await run(g, { type: 'save.roll', messageId: sent.id, tokenIds: [orc.token] });
    const [t] = latest(g).message(sent.id)!.save!.targets;
    expect(t!.roll!.expression).toContain('2d20kl1');
  });

  it('Behutsam verschont Verbündete', async () => {
    const { a, held, orc, friend, cast, run } = await setup(SORCERER);
    expect(await run(a, saveSpell(held.id, [orc.token], { meta: 'careful' }))).toBe('metaSpare');
    const sent = await cast(a, saveSpell(held.id, [orc.token, friend.token], { meta: 'careful' }));
    expect(sent.save!.targets).toMatchObject([
      { outcome: 'pending' },
      { outcome: 'success', spared: true },
    ]);
  });

  it('Zwilling: zwei Angriffe, einmal bezahlt; ein ungültiges Ziel kostet nichts', async () => {
    const { a, b, held, orc, friend, run, me, sheet } = await setup(known('twinned'));
    const bolt = (targetIds: string[]): ClientMessage => ({
      type: 'dice.roll',
      expression: 'd20+7',
      label: 'Feuerpfeil',
      as: held.id,
      cost: 'action',
      attack: { targetIds, damage: '2d10', damageType: 'fire' },
      meta: 'twinned',
    });
    expect(await run(a, bolt([orc.token]))).toBe('metaTwin');
    expect(await run(a, bolt([orc.token, 'weg']))).toBe('notFound');
    expect(me().action).toBeFalsy();
    const since = b.messages.length;
    expect(await run(a, bolt([orc.token, friend.token]))).toBeNull();
    const rolls = (await b.settle(since)).filter((m) => m.type === 'message' && m.item.attack);
    expect(rolls).toHaveLength(2);
    expect(uses(sheet(), 'Zauberpunkte')).toBe(9);
    expect(me().action).toBeTruthy();
  });

  it('Verlängert verdoppelt die Dauer', async () => {
    const { a, held, orc, cast } = await setup(known('extended'));
    const sent = await cast(
      a,
      saveSpell(held.id, [orc.token], {
        label: 'Person festhalten',
        condition: 'paralyzed',
        rounds: 10,
        meta: 'extended',
      }),
    );
    expect(sent.save!.rounds).toBe(20);
  });

  it('Verlängert gilt auch für Verlangsamen', async () => {
    const { g, a, held, orc, cast, run } = await setup({
      ...known('extended'),
      items: [ability('Zauberpunkte', 10), spell('Verlangsamen', 3)],
    });
    const slow = { label: 'Verlangsamen', buff: 'slow', meta: 'extended', dc: 40 } as const;
    const sent = await cast(a, saveSpell(held.id, [orc.token], slow));
    await run(g, { type: 'save.roll', messageId: sent.id, tokenIds: [orc.token] });
    expect(latest(g).token(orc.token).buffs?.[0]?.rounds).toBe(20);
  });

  it('Verstärkt: Angebot nur für den Wirker, bis der Schaden verteilt ist', async () => {
    const { g, a, b, held, orc, cast, boost, sheet, run } = await setup(known('empowered'));
    const twelve = { damage: '12d6' };
    const sent = await cast(a, saveSpell(held.id, [orc.token], twelve));
    expect(sent.save!.empower).toEqual({
      as: held.id,
      owner: a.state.me.playerId,
      round: 1,
      ownTurn: true,
    });
    expect(latest(b).message(sent.id)!.save).not.toHaveProperty('empower');
    expect(await boost(b, sent.id, 'empower')).toBe('forbidden');
    expect(await boost(a, sent.id, 'empower')).toBeNull();
    expect(uses(sheet(), 'Zauberpunkte')).toBe(9);
    const after = latest(b).message(sent.id)!;
    expect(after.roll!.terms).not.toEqual(sent.roll!.terms);
    expect(await boost(a, sent.id, 'empower')).toBe('featureGone');

    await run(g, { type: 'combat.end' });
    const second = await cast(a, saveSpell(held.id, [orc.token], twelve));
    const { id: source } = second;
    await run(g, { type: 'token.hpDelta', ids: [orc.token], delta: -5, source });
    expect(await boost(a, source, 'empower')).toBe('featureDamage');
  });

  it('Subtil lässt keinen Gegenzauber zu', async () => {
    const counter = {
      values: { class: 'Magier 5', slotMax3: 2 },
      items: [spell('Gegenzauber', 3, 'Reaktion, 18 m')],
    };
    const { g, a, held, orc, cast, run, next } = await setup(known('subtle'));
    await run(g, { type: 'character.update', id: orc.id, ...counter });
    const use = { item: 'Brennende Hände', slot: 1 };
    const loud = await cast(a, saveSpell(held.id, [orc.token], { use }));
    expect(latest(g).message(loud.id)!.reactions?.offers).toHaveLength(1);
    // Nächste Runde: Aktion wieder frei, der Kampf läuft weiter.
    for (let i = 0; i < 3; i++) await next();
    const quiet = await cast(a, saveSpell(held.id, [orc.token], { use, meta: 'subtle' }));
    expect(latest(g).message(quiet.id)!.reactions ?? null).toBeNull();
  });
});

describe('Natürliche Erholung', { timeout: 30_000 }, () => {
  it('nur mit Zirkel des Landes, eigener Zähler', async () => {
    const values = { slotMax1: 4, slot1: 1 };
    const { g, a, use, run, sheet } = await setup({
      values: { ...values, class: 'Druide (Zirkel des Landes) 3' },
      items: [],
    });
    await run(g, { type: 'combat.end' });
    expect(await use(a, 'recovery', { slots: [1] })).toBe('featureMissing');
    expect(await use(a, 'natural', { slots: [1, 1, 1] })).toBe('recoverySlots');
    expect(await use(a, 'natural', { slots: [1, 1] })).toBeNull();
    expect(sheet().values['slot1']).toBe(3);
    expect(uses(sheet(), 'Natürliche Erholung')).toBe(0);
    expect(await use(a, 'natural', { slots: [1] })).toBe('noUses');
  });
});

describe('Geheiligte Waffe', { timeout: 30_000 }, () => {
  const blade = (name: string) => item({ name, roll: '1d8', weapon: 'str' });
  const DEVOTED = {
    values: { class: 'Paladin (Eid der Hingabe) 3', cha: 16 },
    items: [blade('Speer'), { ...blade('Langschwert'), equipped: true }],
  };

  it('kostet Aktion und Göttliche Macht, trifft besser und leuchtet; endet mit dem Kampf', async () => {
    const { g, a, held, orc, use, run, attack, me, sheet } = await setup(DEVOTED);
    expect(await use(a, 'sacredWeapon', { weapon: 'Keule' })).toBe('sacredWeapon');
    expect(await use(a, 'sacredWeapon')).toBeNull();
    expect(me().action).toBeTruthy();
    expect(uses(sheet(), 'Göttliche Macht fokussieren')).toBe(0);
    expect(sheet().values).toMatchObject({ sacredWeapon: 10, sacredBlade: 'Langschwert' });
    expect(latest(g).token(held.token)).toMatchObject({
      light: 4,
      burn: { source: 'sacredWeapon' },
    });
    const with_ = await attack(g, held, orc, { label: 'Langschwert' }, () => true);
    expect(with_.roll!.expression).toBe('d20+15+3');
    const other = await attack(g, held, orc, { label: 'Speer' }, () => true);
    expect(other.roll!.expression).toBe('d20+15');

    await run(g, { type: 'combat.end' });
    expect(sheet().values['sacredWeapon']).toBe(0);
    expect(latest(g).token(held.token).light).toBe(0);
    expect(latest(g).token(held.token).burn).toBeUndefined();
  });

  it('zählt je eigenem Zug herunter, endet bei 0 TP und bei der Rast', async () => {
    const { g, a, held, use, run, sheet } = await setup(DEVOTED);
    await use(a, 'sacredWeapon');
    for (let i = 0; i < 3; i++) await run(g, { type: 'combat.next' });
    expect(sheet().values['sacredWeapon']).toBe(9);
    await run(g, { type: 'token.hpDelta', ids: [held.token], delta: -60 });
    expect(sheet().values['sacredWeapon']).toBe(0);
    expect(latest(g).token(held.token).light).toBe(0);

    await run(g, { type: 'token.hpDelta', ids: [held.token], delta: 60 });
    await run(g, { type: 'combat.end' });
    await run(g, { type: 'character.rest', id: held.id, kind: 'long' });
    expect(await use(a, 'sacredWeapon')).toBeNull();
    await run(a, { type: 'character.rest', id: held.id, kind: 'short' });
    expect(sheet().values['sacredWeapon']).toBe(0);
    expect(latest(g).token(held.token).light).toBe(0);
  });

  it('endet bewusstlos zu Beginn des eigenen Zugs', async () => {
    const { g, a, held, use, run, sheet } = await setup(DEVOTED);
    await use(a, 'sacredWeapon');
    await run(g, { type: 'character.update', id: held.id, conditions: ['unconscious'] });
    for (let i = 0; i < 3; i++) await run(g, { type: 'combat.next' });
    expect(sheet().values['sacredWeapon']).toBe(0);
  });

  it('nur mit Eid der Hingabe; Spieler tragen sie sich nicht selbst ein', async () => {
    const { a, held, use, run, sheet } = await setup({
      ...DEVOTED,
      values: { class: 'Paladin (Eid der Rache) 3' },
    });
    expect(await use(a, 'sacredWeapon')).toBe('featureMissing');
    await run(a, {
      type: 'character.update',
      id: held.id,
      values: { sacredWeapon: 10, sacredBlade: 'Langschwert' },
    });
    expect(sheet().values['sacredWeapon']).toBeFalsy();
  });
});

describe('Leben bewahren', { timeout: 30_000 }, () => {
  const LIFE = {
    ...CLERIC,
    values: { ...CLERIC.values, class: 'Kleriker (Domäne des Lebens) 5', hp: 4 },
  };
  const lastHeal = (c: Client) =>
    ([...c.messages].reverse().find((m) => m.type === 'message' && m.item.heal) as {
      item: Message;
    })!.item;

  it('kostet Aktion und Göttliche Macht, heilt höchstens bis zur Hälfte', async () => {
    const { g, a, held, friend, use, run, sheet, me } = await setup(LIFE);
    expect(await use(a, 'preserveLife', { targetIds: [friend.token] })).toBeNull();
    expect(uses(sheet(), 'Göttliche')).toBe(0);
    expect(me().action).toBeTruthy();
    const m = lastHeal(a);
    expect(m.roll!.total).toBe(25);
    expect(m.heal!.pool).toEqual({ half: true });
    expect(m.heal!.targets.map((x) => x.tokenId)).toContain(held.token);
    expect(m.heal!.targets.map((x) => x.name)).not.toContain('Ork');
    const share = (tokenId: string, points: number) =>
      run(a, { type: 'heal.share', messageId: m.id, shares: [{ tokenId, points }] });
    expect(await share(held.token, 26)).toBe('healPool');
    expect(await share(held.token, 20)).toBeNull();
    expect(latest(g).token(held.token).hp).toBe(20);
    // Schon über der Hälfte: Punkte sind weg, TP bleiben.
    expect(await share(friend.token, 5)).toBeNull();
    expect(latest(g).token(friend.token).hp).toBe(30);
    expect(await use(a, 'preserveLife')).toBe('poolEmpty');
  });

  it('nur mit der Domäne des Lebens', async () => {
    const { a, use } = await setup(CLERIC);
    expect(await use(a, 'preserveLife')).toBe('featureMissing');
  });
});
