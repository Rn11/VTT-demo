import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Character, ClientMessage, Combat, Message, SheetItem, Token } from '@vtt/shared';
import { reevaluateAttack } from '../src/attack';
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

const AXE = item({ name: 'Streitaxt', roll: '1d8', weapon: 'str', equipped: true });
const RAPIER = item({ name: 'Rapier', roll: '1d8', weapon: 'finesse', equipped: true });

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
  const use = (c: Client, feature: string, extra: object = {}) =>
    run(c, { type: 'feature.use', as: held.id, feature, ...extra } as ClientMessage);
  const strike = (c: Client, messageId: string, feature: 'sneak' | 'smite', slot?: number) =>
    run(c, { type: 'feature.strike', messageId, feature, ...(slot ? { slot } : {}) });
  const next = (c: Client = g) => run(c, { type: 'combat.next' });
  const me = () => latest(g).combat.combatants.find((x) => x.name === 'Held')!;
  return { g, a, b, held, orc, friend, run, attack, use, strike, next, me };
}

const BARBARIAN = {
  values: { class: 'Barbar 1' },
  items: [ability('Kampfrausch (Bonusaktion)', 2), AXE],
};
const ROGUE = { values: { class: 'Schurke 3', dex: 16 }, items: [RAPIER] };
const PALADIN = {
  values: { class: 'Paladin 2', slotMax1: 2, slotMax2: 1 },
  items: [AXE, ability('Handauflegen (Heilungsvorrat 10)', 10)],
};
const FIGHTER = {
  values: { class: 'Kämpfer 2' },
  items: [AXE, ability('Durchatmen (Bonusaktion)', 1), ability('Tatendrang', 1)],
};

describe('Kampfrausch', { timeout: 30_000 }, () => {
  it('kostet Bonusaktion und Nutzung, gibt Schaden und Resistenz', async () => {
    const { g, a, held, orc, attack, use, run, me } = await setup(BARBARIAN);
    expect(await use(a, 'rage')).toBeNull();
    const sheet = latest(g).char(held.id);
    expect(sheet.values['rage']).toBe(10);
    expect(sheet.items[0]!.uses).toBe(1);
    expect(me().bonus).toBeTruthy();
    expect(await use(a, 'rage')).toBe('rageActive');

    const hit = await attack(g, held, orc, { label: 'Streitaxt' });
    expect(hit.attack!.damage!.expression).toBe('1d8+3+2');
    const bow = await attack(g, held, orc, { label: 'Bogen' });
    expect(bow.attack!.damage!.expression).toBe('1d8+3');

    const hurt = (delta: number, damageType: 'slashing' | 'fire') =>
      run(g, { type: 'token.hpDelta', ids: [held.token], delta, damageType });
    await hurt(-10, 'slashing');
    expect(latest(g).token(held.token).hp).toBe(25);
    await hurt(-10, 'fire');
    expect(latest(g).token(held.token).hp).toBe(15);
    await hurt(-30, 'fire');
    expect(latest(g).char(held.id).values['rage']).toBe(0);
  });

  it('gibt Vorteil auf Stärke, aber nur dort', async () => {
    const { a, held, use } = await setup(BARBARIAN);
    await use(a, 'rage');
    const roll = async (field: string) => {
      const m = await a.act(
        { type: 'dice.roll', expression: 'd20+3', as: held.id, rollKind: 'check', field },
        (x) => x.type === 'message' && !!x.item.roll,
      );
      return m.type === 'message' && m.item.roll!.expression;
    };
    expect(await roll('athletics')).toContain('2d20kh1');
    expect(await roll('stealth')).toBe('d20+3');
  });

  it('endet am Zugende ohne Angriff und Schaden, erst ab dem zweiten Zug', async () => {
    const { g, a, held, orc, attack, use, run, next } = await setup(BARBARIAN);
    await use(a, 'rage');
    const rage = () => latest(g).char(held.id).values['rage'];
    const round = async () => {
      await next();
      await next();
      await next();
    };
    await round();
    expect(rage()).toBe(9);
    await attack(g, held, orc, { label: 'Streitaxt' });
    await round();
    expect(rage()).toBe(8);
    // Waffenwurf ohne Ziel zählt auch als Angriff.
    await run(a, { type: 'dice.roll', expression: 'd20', label: 'Streitaxt', as: held.id });
    await round();
    expect(rage()).toBe(7);
    await next();
    expect(rage()).toBe(0);
    expect(await use(a, 'rage')).toBe('featureTurn');
  });

  it('Spieler können ihn sich nicht selbst eintragen; Kampfende beendet ihn', async () => {
    const { g, a, held, run, use } = await setup(BARBARIAN);
    await run(a, { type: 'character.update', id: held.id, values: { rage: 10, notes: 'x' } });
    expect(latest(g).char(held.id).values['rage']).toBeFalsy();
    await use(a, 'rage');
    await run(g, { type: 'combat.end' });
    expect(latest(g).char(held.id).values['rage']).toBe(0);
  });

  it('nur Barbaren, nur mit freier Nutzung, nur der eigene Bogen', async () => {
    const { a, b, use } = await setup({
      values: { class: 'Barbar 1' },
      items: [ability('Kampfrausch', 0)],
    });
    expect(await use(a, 'rage')).toBe('noUses');
    expect(await use(a, 'secondWind')).toBe('featureMissing');
    expect(await use(b, 'rage')).toBe('notFound');
  });
});

describe('Hinterhältiger Angriff', { timeout: 30_000 }, () => {
  const sting = { label: 'Rapier' };

  it('braucht Vorteil oder einen Verbündeten am Ziel', async () => {
    const { g, held, orc, attack } = await setup(ROGUE);
    const plain = await attack(g, held, orc, sting);
    expect(plain.attack!.features).toBeUndefined();
    const adv = await attack(g, held, orc, { ...sting, expression: '2d20kh1+15' });
    expect(adv.attack!.features?.sneak).toBe(2);
  });

  it('einmal je Zug, Würfel nach Stufe; Mitspieler sehen nur das Ergebnis', async () => {
    const { g, a, b, held, orc, attack, strike, next } = await setup(ROGUE, { friendCell: 4 });
    const hit = await attack(g, held, orc, sting);
    await a.settle(0);
    const mine = latest(a).message(hit.id)!.attack!;
    expect(mine.features).toMatchObject({ sneak: 2, round: 1 });
    expect(mine.features).not.toHaveProperty('turn');
    expect(latest(b).message(hit.id)!.attack!.features).toBeUndefined();
    expect(await strike(b, hit.id, 'sneak')).toBe('forbidden');

    expect(await strike(a, hit.id, 'sneak')).toBeNull();
    const extra = latest(b).message(hit.id)!.attack!.extras!;
    expect(extra).toMatchObject([{ feature: 'sneak', dice: '2d6', damageType: 'slashing' }]);
    expect(await strike(a, hit.id, 'sneak')).toBe('featureGone');
    const second = await attack(g, held, orc, sting);
    expect(await strike(a, second.id, 'sneak')).toBe('sneakUsed');

    await next();
    expect(await strike(a, second.id, 'sneak')).toBe('featureGone');
    const other = await attack(g, held, orc, sting);
    expect(await strike(a, other.id, 'sneak')).toBeNull();
  });

  it('kritischer Treffer verdoppelt die Würfel', async () => {
    const { g, a, held, orc, attack, strike } = await setup(ROGUE, { friendCell: 4 });
    const crit = await attack(g, held, orc, sting, (m) => m.attack!.crit);
    await strike(a, crit.id, 'sneak');
    expect(latest(g).message(crit.id)!.attack!.extras![0]!.roll.expression).toBe('4d6');
  });
});

describe('Göttliches Niederstrecken', { timeout: 30_000 }, () => {
  it('verbraucht den gewählten Platz; Resistenz zählt je Schadensart', async () => {
    const { g, a, held, orc, attack, strike, run } = await setup(PALADIN, {
      foe: { species: 'Untoter', dmgResist: 'Hieb' },
    });
    const hit = await attack(g, held, orc, { label: 'Streitaxt' });
    expect(await strike(a, hit.id, 'smite', 2)).toBeNull();
    const extra = latest(g).message(hit.id)!.attack!.extras![0]!;
    expect(extra).toMatchObject({ dice: '4d8', slot: 2, damageType: 'radiant' });
    expect(latest(g).char(held.id).values['slot2']).toBe(0);
    expect(await strike(a, hit.id, 'smite')).toBe('featureGone');

    await run(g, {
      type: 'token.hpDelta',
      ids: [orc.token],
      delta: -9,
      damageType: 'slashing',
      extra: [{ amount: 7, damageType: 'radiant' }],
      source: hit.id,
    });
    expect(latest(g).token(orc.token).hp).toBe(30 - 4 - 7);
  });

  it('Abwehr des Ziels gegen den Zusatzschaden sieht nur die SL', async () => {
    const { g, a, held, orc, attack, strike } = await setup(PALADIN, {
      foe: { dmgImmune: 'gleißend' },
    });
    const hit = await attack(g, held, orc, { label: 'Streitaxt' });
    await strike(a, hit.id, 'smite');
    const extra = (c: Client) => latest(c).message(hit.id)!.attack!.extras![0]!;
    expect(extra(g).defense).toBe('immune');
    expect(extra(a)).not.toHaveProperty('defense');
  });

  it('nicht mehr nach angewendetem Schaden und nicht ohne Platz', async () => {
    const { g, a, held, orc, attack, strike, run } = await setup({
      ...PALADIN,
      values: { class: 'Paladin 2', slotMax1: 1, slot1: 0 },
    });
    const hit = await attack(g, held, orc, { label: 'Streitaxt' });
    expect(await strike(a, hit.id, 'smite')).toBe('noSpellSlot');
    await run(g, { type: 'token.hpDelta', ids: [orc.token], delta: -5, source: hit.id });
    expect(await strike(a, hit.id, 'smite')).toBe('featureDamage');
  });
});

describe('Handauflegen, Durchatmen, Tatendrang', { timeout: 30_000 }, () => {
  it('Handauflegen heilt aus dem Vorrat, nur direkt daneben', async () => {
    const near = await setup(PALADIN, { friendCell: 1 });
    const { g, a, held, friend, use, run, me } = near;
    const at = { targetId: friend.token };
    await run(g, { type: 'token.hpDelta', ids: [friend.token], delta: -10 });
    expect(await use(a, 'layOnHands', { ...at, amount: 11 })).toBe('layPool');
    expect(await use(a, 'layOnHands', { ...at, amount: 4 })).toBeNull();
    expect(latest(g).token(friend.token).hp).toBe(24);
    expect(latest(g).char(held.id).items[1]!.uses).toBe(6);
    expect(me().action).toBeTruthy();
  });

  it('zu weit weg oder untot: geht nicht', async () => {
    const { g, a, held, orc, friend, use } = await setup(PALADIN, { foe: { species: 'Untoter' } });
    const lay = (targetId: string) => use(a, 'layOnHands', { targetId, amount: 1 });
    expect(await lay(friend.token)).toBe('layTooFar');
    // Kein kostenloser Test, ob ein Gegner untot ist.
    expect(await lay(orc.token)).toBeNull();
    expect(latest(g).token(orc.token).hp).toBe(30);
    expect(latest(g).char(held.id).items[1]!.uses).toBe(9);
  });

  it('heilt Gift für 5 Punkte', async () => {
    const { g, a, held, friend, use, run } = await setup(PALADIN, { friendCell: 1 });
    await run(g, { type: 'character.update', id: friend.id, conditions: ['poisoned'] });
    expect(await use(a, 'cure', { targetId: friend.token })).toBeNull();
    expect(latest(g).char(friend.id).conditions).toEqual([]);
    expect(latest(g).char(held.id).items[1]!.uses).toBe(5);
  });

  it('Durchatmen heilt 1W10 + Stufe als Bonusaktion', async () => {
    const { g, a, held, use, me } = await setup(FIGHTER);
    expect(await use(a, 'secondWind')).toBeNull();
    const hp = latest(g).token(held.token).hp!;
    expect(hp).toBeGreaterThanOrEqual(33);
    expect(hp).toBeLessThanOrEqual(40);
    expect(latest(g).char(held.id).items[1]!.uses).toBe(0);
    expect(me().bonus).toBeTruthy();
    expect(await use(a, 'secondWind')).toBe('noUses');
  });

  it('Tatendrang gibt genau eine weitere Aktion im eigenen Zug', async () => {
    const { a, held, orc, attack, use, next, me } = await setup(FIGHTER);
    const swing = () => attack(a, held, orc, { label: 'Streitaxt', cost: 'attack' }, () => true);
    await swing();
    await expect(swing()).rejects.toThrow('actionSpent');
    expect(await use(a, 'actionSurge')).toBeNull();
    await swing();
    await expect(swing()).rejects.toThrow('actionSpent');
    expect(await use(a, 'actionSurge')).toBe('noUses');
    await next();
    expect(me().surge).toBeUndefined();
    expect(await use(a, 'actionSurge')).toBe('featureTurn');
  });
});

describe('Kampfstil Schutz', { timeout: 30_000 }, () => {
  it('Verbündeter mit Schild gibt dem Angriff nachträglich Nachteil', async () => {
    const guard = {
      values: { class: 'Kämpfer 1', fightingStyle1: 'protection' },
      items: [item({ name: 'Schild', note: 'RK +2', equipped: true })],
    };
    const { g, a, b, held, orc, friend, attack, run, me } = await setup(ROGUE, {
      friend: guard,
      friendCell: 1,
    });
    const hit = await attack(g, orc, held, { as: orc.token });
    expect(hit.reactions?.offers).toMatchObject([{ spell: 'protection', tokenId: friend.token }]);
    await b.settle(0);
    expect(latest(a).message(hit.id)!.reactions?.offers).toEqual([]);
    const cast: ClientMessage = {
      type: 'reaction.cast',
      messageId: hit.id,
      tokenId: friend.token,
      spell: 'protection',
    };
    expect(await run(b, cast)).toBeNull();
    const after = latest(g).message(hit.id)!;
    expect(after.attack!.advantage).toMatchObject({ mode: 'disadvantage' });
    const d20 = after.roll!.terms[0]!;
    expect(d20.type === 'dice' && d20.rolls.length).toBe(2);
    expect(after.roll!.total).toBeLessThanOrEqual(hit.roll!.total);
    const guardState = latest(g).combat.combatants.find((x) => x.name === 'Freund')!;
    expect(guardState.reaction).toBeTruthy();
    expect(me().reaction).toBeFalsy();
    expect(await run(b, cast)).toBe('reactionExpired');
  });
});

const HOLD = item({ kind: 'ability', name: 'Festhalten', level: 2, concentration: true });

describe('Kampfrausch und Zauber', { timeout: 30_000 }, () => {
  it('sperrt Zauber aus dem Bogen, aus Gegenständen und bereitgehaltene, sonst nichts', async () => {
    const { g, a, b, held, orc, use, run } = await setup({
      values: { class: 'Barbar 5 / Magier 3', slotMax2: 2 },
      items: [AXE, HOLD],
    });
    const spell = (extra: object = {}): ClientMessage =>
      ({
        type: 'dice.roll',
        expression: '1d8',
        label: 'Festhalten',
        as: held.id,
        ...extra,
      }) as never;
    const save: ClientMessage = {
      type: 'spell.cast',
      label: 'Festhalten (Grad 3)',
      as: held.id,
      targetIds: [orc.token],
      ability: 'wis',
      dc: 12,
      half: false,
    };
    expect(await run(a, spell({ concentration: true }))).toBeNull();
    expect(latest(g).char(held.id).conditions).toContain('concentrating');
    expect(await use(a, 'rage')).toBeNull();
    expect(latest(g).char(held.id).conditions).not.toContain('concentrating');

    expect(await run(a, spell())).toBe('rageSpell');
    expect(await run(a, save)).toBe('rageSpell');
    expect(await run(a, { ...save, label: `${save.label} ⚔` })).toBe('rageSpell');
    expect(await run(a, spell({ label: 'Stab', use: { item: 'Stab', spell: 'Licht' } }))).toBe(
      'rageSpell',
    );
    expect(
      await run(a, {
        type: 'spell.buff',
        label: 'Segnen',
        as: held.id,
        buff: 'bless',
        targetIds: [held.token],
      }),
    ).toBe('rageSpell');
    // Schaden eines schon gewirkten Zaubers und Waffen gehen weiter.
    expect(await run(a, spell({ label: 'Festhalten ⚔' }))).toBeNull();
    expect(await run(a, spell({ label: 'Streitaxt' }))).toBeNull();
    // Fremde erfahren nichts vom Kampfrausch.
    expect(await run(b, spell())).not.toBe('rageSpell');

    expect(await use(a, 'rageEnd')).toBeNull();
    expect(await run(a, spell())).toBeNull();
  });
});

describe('Tollkühner Angriff', { timeout: 30_000 }, () => {
  const RECKLESS = { values: { class: 'Barbar 2' }, items: [AXE, RAPIER] };
  const any = () => true;

  it('Vorteil mit Stärke im eigenen Zug, Vorteil gegen einen bis zum nächsten Zug', async () => {
    const { g, a, held, orc, attack, use, next, me } = await setup(RECKLESS);
    expect(await use(a, 'reckless')).toBeNull();
    expect(await use(a, 'reckless')).toBe('recklessLate');
    const axe = await attack(a, held, orc, { label: 'Streitaxt', cost: 'attack' }, any);
    expect(axe.attack!.advantage).toEqual({
      mode: 'advantage',
      sources: [{ reason: 'reckless', effect: 'advantage' }],
    });
    // Ohne passende Waffe kein Vorteil.
    const fist = await attack(g, held, orc, { label: 'Faust' }, any);
    expect(fist.attack!.advantage).toBeUndefined();

    await next();
    const back = await attack(g, orc, held, { as: orc.token }, any);
    expect(back.attack!.advantage).toMatchObject({
      mode: 'advantage',
      sources: [{ reason: 'recklessTarget' }],
    });
    // Gelegenheitsangriff im fremden Zug: kein Vorteil für einen selbst.
    const late = await attack(g, held, orc, { label: 'Streitaxt' }, any);
    expect(late.attack!.advantage).toBeUndefined();
    await next();
    await next();
    expect(me().reckless).toBeUndefined();
  });

  it('nur vor dem ersten Angriff, nur im eigenen Zug', async () => {
    const { a, held, orc, attack, use, next } = await setup(RECKLESS);
    await attack(a, held, orc, { label: 'Streitaxt', cost: 'attack' }, any);
    expect(await use(a, 'reckless')).toBe('recklessLate');
    await next();
    expect(await use(a, 'reckless')).toBe('featureTurn');
  });

  it('erst ab Stufe 2', async () => {
    const { a, use } = await setup(BARBARIAN);
    expect(await use(a, 'reckless')).toBe('featureMissing');
  });

  it('zählt auch beim Waffenwurf ohne Ziel', async () => {
    const { a, held, use } = await setup(RECKLESS);
    await use(a, 'reckless');
    const m = await a.act(
      {
        type: 'dice.roll',
        expression: 'd20+5',
        label: 'Streitaxt',
        as: held.id,
        rollKind: 'attack',
      },
      (x) => x.type === 'message' && !!x.item.roll,
    );
    expect(m.type === 'message' && m.item.roll!.expression).toBe('2d20kh1+5');
  });
});

describe('Zusatzwürfel ohne Knopf', { timeout: 30_000 }, () => {
  const outcome = (want: string) => (m: Message) => m.attack!.targets[0]!.outcome === want;

  it('Brutaler kritischer Treffer: nur kritisch, Würfel nicht verdoppelt', async () => {
    const { g, held, orc, attack } = await setup({ values: { class: 'Barbar 13' }, items: [AXE] });
    const axe = { label: 'Streitaxt' };
    const hit = await attack(g, held, orc, axe);
    expect(hit.attack!.extras).toBeUndefined();
    const crit = await attack(g, held, orc, axe, outcome('crit'));
    expect(crit.attack!.damage!.expression).toBe('2d8+3');
    expect(crit.attack!.extras).toMatchObject([
      { feature: 'brutal', dice: '2d8', damageType: 'slashing', roll: { expression: '2d8' } },
    ]);
  });

  it('Verbessertes Niederstrecken: an jedem Nahkampftreffer, nie daneben, neben dem Zauberplatz', async () => {
    const { g, a, b, held, orc, attack, strike } = await setup({
      values: { class: 'Paladin 11', slotMax1: 2 },
      items: [AXE],
    });
    const axe = { label: 'Streitaxt' };
    const hit = await attack(g, held, orc, axe);
    const radiant = { feature: 'radiant', dice: '1d8', damageType: 'radiant' };
    expect(hit.attack!.extras).toMatchObject([radiant]);
    expect(await strike(a, hit.id, 'smite')).toBeNull();
    expect(latest(b).message(hit.id)!.attack!.extras).toMatchObject([
      radiant,
      { feature: 'smite' },
    ]);
    const crit = await attack(g, held, orc, axe, outcome('crit'));
    expect(crit.attack!.extras![0]!.roll.expression).toBe('2d8');
    const miss = await attack(g, held, orc, { ...axe, expression: 'd20-15' }, outcome('miss'));
    expect(miss.attack!.extras).toBeUndefined();
    const fist = await attack(g, held, orc, { label: 'Faust' });
    expect(fist.attack!.extras).toBeUndefined();
  });

  it('nach dem Wiederwurf vom Fehlschlag zum Treffer kommen die Würfel dazu', () => {
    const ctx = { db: srv.db, advId: 'keins' };
    const roll = { expression: 'd20+9', terms: [], total: 25 };
    const missed = {
      targets: [{ tokenId: 't', name: 'Ork', ac: 10, outcome: 'miss' as const }],
      damage: null,
      crit: false,
      features: { as: 'x', owner: null, brutal: '1d8', radiant: true },
    };
    const again = reevaluateAttack(ctx, missed, roll, { as: 'x', damage: '1d8+3' }, () => 4);
    expect(again.damage?.total).toBe(7);
    expect(again.extras?.map((x) => x.feature)).toEqual(['radiant']);
    // Kritisch → normal: Der brutale Zusatzwürfel fällt weg.
    const crit = {
      ...again,
      crit: true,
      extras: [{ ...again.extras![0]!, feature: 'brutal' as const }],
    };
    const normal = reevaluateAttack(ctx, crit, roll, { as: 'x', damage: '1d8+3' }, () => 4);
    expect(normal.extras?.map((x) => x.feature)).toEqual(['radiant']);
  });
});
