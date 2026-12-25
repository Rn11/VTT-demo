import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AttackResult, ClientMessage, Message, SaveResult, ServerMessage } from '@vtt/shared';
import { startServer, type Client, type Server } from './helpers';
import { ability, heroFight, item, latest } from './heroFight';

/** Nächste Würfel des Servers; leer = Zufall. */
const dice = vi.hoisted(() => [] as number[]);
vi.mock('node:crypto', async (load) => {
  const real = await load<typeof import('node:crypto')>();
  const randomInt = (min: number, max: number) => dice.shift() ?? real.randomInt(min, max);
  return { ...real, randomInt };
});

let srv: Server;
const open: Client[] = [];

beforeEach(async () => {
  dice.length = 0;
  srv = await startServer();
});
afterEach(async () => {
  open.splice(0).forEach((c) => c.close());
  await srv.close();
});

type Hero = Parameters<typeof heroFight>[2];
type Opts = Parameters<typeof heroFight>[3];
const setup = (hero: Hero, opts?: Opts) => heroFight(srv, open, hero, { edition: '2024', ...opts });
type Table = Awaited<ReturnType<typeof setup>>;

const weapon = (name: string, note = '') =>
  item({ name, roll: '1d8', weapon: 'str', note, equipped: true, damageType: 'slashing' });
const spell = (name: string, more: Partial<Parameters<typeof item>[0]> = {}) =>
  item({ kind: 'ability', name, level: 1, roll: '2d6', ...more });

const missed = (m: Message) => m.attack!.targets[0]!.outcome === 'miss';
const ork = (x: Table) => latest(x.g).combat.combatants.find((c) => c.name === 'Ork')!;
const kinds = (c: { marks?: { kind: string }[] | undefined }) => (c.marks ?? []).map((m) => m.kind);
const attackOf = (c: Client, id: string): AttackResult => latest(c).message(id)!.attack!;
const uses = (x: Table, name: string) =>
  latest(x.g)
    .char(x.held.id)
    .items.find((it) => it.name === name)!.uses;
const lastSave = (c: Client): Message & { save: SaveResult } =>
  c.messages.flatMap((m) => (m.type === 'message' && m.item.save ? [m.item] : [])).at(-1) as never;
const conditions = (x: Table) => latest(x.g).char(x.orc.id).conditions;
const caster = (x: Table, c: Client, msg: object) =>
  x.run(c, { type: 'caster.use', as: x.held.id, ...msg } as ClientMessage);
const boost = (x: Table, c: Client, messageId: string, kind: string, more: object = {}) =>
  x.run(c, { type: 'caster.boost', messageId, boost: kind, ...more } as ClientMessage);

const BARBARIAN = { class: 'Barbar 17', prof: 6 };
const slow = { timeout: 30_000 };

describe('Brutaler Hieb ab 13 und 17', slow, () => {
  it('zwei Wirkungen: Rettungswurf mit Nachteil, keine Gelegenheitsangriffe, +5 für andere', async () => {
    const x = await setup({ values: BARBARIAN, items: [weapon('Großaxt')] }, { friendCell: 4 });
    expect(await x.use(x.a, 'reckless')).toBeNull();
    expect(await x.use(x.a, 'brutalForceful')).toBeNull();
    expect(await x.use(x.a, 'brutalStaggering')).toBeNull();
    // Die dritte Wahl verdrängt die älteste, noch einmal nimmt sie zurück.
    expect(await x.use(x.a, 'brutalSundering')).toBeNull();
    expect(x.me().brutal).toEqual(['staggering', 'sundering']);
    // Der Hieb gilt nur einem Angriff: Bei 1 oder 20 würfe der Helfer ohne ihn neu.
    dice.push(10);
    const hit = await x.attack(x.g, x.held, x.orc, { label: 'Großaxt' });
    expect(attackOf(x.g, hit.id).extras).toMatchObject([{ feature: 'brutalStrike' }]);
    expect(kinds(ork(x))).toEqual(expect.arrayContaining(['staggered', 'offGuard', 'sundered']));
    // Der Barbar selbst hat nichts vom Trümmerhieb, der Freund schon, und nur einmal.
    const own = await x.attack(x.g, x.held, x.orc, { label: 'Großaxt' });
    expect(own.roll!.expression).not.toContain('+5');
    const first = await x.attack(x.g, x.friend, x.orc, {}, () => true);
    expect(first.roll!.expression).toContain('+15+5');
    const second = await x.attack(x.g, x.friend, x.orc, {}, () => true);
    expect(second.roll!.expression).not.toContain('+15+5');
    // Ein Rettungswurf mit Nachteil, danach normal.
    const save = () =>
      x.g.act(
        { type: 'dice.roll', expression: 'd20+1', rollKind: 'save', as: x.orc.id },
        (m) => m.type === 'message' && m.item.kind === 'roll',
      );
    expect(((await save()) as { item: Message }).item.roll!.expression).toContain('2d20kl');
    expect(kinds(ork(x))).not.toContain('staggered');
    expect(((await save()) as { item: Message }).item.roll!.expression).not.toContain('2d20');
  });
});

describe('Taktischer Meister', slow, () => {
  it('tauscht die Beherrschung am Treffer samt Marke, einmal', async () => {
    const x = await setup({
      values: { class: 'Kämpfer 9', prof: 4 },
      items: [weapon('Langschwert')],
    });
    const hit = await x.attack(x.g, x.held, x.orc, { label: 'Langschwert' });
    expect(kinds(ork(x))).toEqual(['sap']);
    expect(attackOf(x.g, hit.id).features?.effects).toEqual(['swapPush', 'swapSlow']);
    const swap = (effect: 'swapSlow' | 'swapPush') =>
      x.run(x.a, { type: 'feature.mastery', messageId: hit.id, effect });
    expect(await swap('swapSlow')).toBeNull();
    expect(kinds(ork(x))).toEqual(['slow']);
    expect(attackOf(x.g, hit.id).features?.mastery).toBe('slow');
    expect(await swap('swapPush')).toBe('featureGone');
    const next = await x.attack(x.g, x.held, x.orc, { label: 'Langschwert' });
    const from = latest(x.g).token(x.orc.token).x;
    expect(
      await x.run(x.a, { type: 'feature.mastery', messageId: next.id, effect: 'swapPush' }),
    ).toBeNull();
    expect(latest(x.g).token(x.orc.token).x).toBeGreaterThan(from);
    expect(kinds(ork(x))).not.toContain('sap');
  });
});

describe('Taktischer Meister mit Plagen', slow, () => {
  it('kein Tausch mehr, wenn der Vorteil schon genutzt ist', async () => {
    const x = await setup({
      values: { class: 'Kämpfer 9', prof: 4 },
      items: [weapon('Kurzschwert')],
    });
    const hit = await x.attack(x.g, x.held, x.orc, { label: 'Kurzschwert' });
    expect(attackOf(x.g, hit.id).features?.mastery).toBe('vex');
    await x.attack(x.g, x.held, x.orc, { label: 'Kurzschwert' });
    for (const effect of ['swapSlow', 'swapPush'] as const)
      expect(await x.run(x.a, { type: 'feature.mastery', messageId: hit.id, effect })).toBe(
        'featureGone',
      );
  });
});

describe('Raffinierter Schlag: Irritieren, Lahmlegen', slow, () => {
  const rogue: Hero = {
    values: { class: 'Schurke 14', prof: 5, dex: 18 },
    items: [
      item({
        name: 'Rapier',
        roll: '1d8',
        weapon: 'finesse',
        note: 'Finesse',
        equipped: true,
        damageType: 'piercing',
      }),
    ],
  };
  const strikeWith = async (x: Table, cunning: string) => {
    const hit = await x.attack(x.g, x.held, x.orc, { label: 'Rapier' });
    const msg = { type: 'feature.strike', messageId: hit.id, feature: 'sneak', cunning: [cunning] };
    expect(await x.run(x.a, msg as ClientMessage)).toBeNull();
    dice.push(1);
    const { id } = lastSave(x.g);
    expect(
      await x.run(x.g, { type: 'save.roll', messageId: id, tokenIds: [x.orc.token] }),
    ).toBeNull();
    return hit;
  };

  it('irritiert: im nächsten Zug nur eines von dreien', async () => {
    const x = await setup(rogue, { friendCell: 4, foe: { con: 1 } });
    await strikeWith(x, 'daze');
    expect(kinds(ork(x))).toContain('dazed');
    await x.next();
    expect(
      await x.run(x.g, {
        type: 'combat.standard',
        id: ork(x).id,
        action: 'dodge',
      } as ClientMessage),
    ).toBeNull();
    expect(kinds(ork(x))).toContain('dazed');
    await x.next();
    expect(kinds(ork(x))).not.toContain('dazed');
  });

  it('Lahmlegen endet bei Schaden, aber nicht durch den Treffer selbst', async () => {
    const x = await setup(rogue, { friendCell: 4, foe: { con: 1 } });
    const hit = await strikeWith(x, 'knockOut');
    expect(conditions(x)).toContain('unconscious');
    const hurt = (source?: string) =>
      x.run(x.g, {
        type: 'token.hpDelta',
        ids: [x.orc.token],
        delta: -3,
        ...(source ? { source } : {}),
      } as ClientMessage);
    expect(await hurt(hit.id)).toBeNull();
    expect(conditions(x)).toContain('unconscious');
    // Spieler erfahren nicht, woran der Effekt hängt.
    const seen = latest(x.b).combat.combatants.flatMap((c) => c.effects);
    expect(seen.some((e) => 'cause' in e)).toBe(false);
    expect(await hurt()).toBeNull();
    expect(conditions(x)).not.toContain('unconscious');
    expect(ork(x).effects).toEqual([]);
  });
});

describe('Metamagie 2024', slow, () => {
  const sorcerer: Hero = {
    values: {
      class: 'Zauberer 5',
      prof: 3,
      cha: 16,
      slotMax1: 4,
      metamagic1: 'seeking',
      metamagic2: 'transmuted',
    },
    items: [
      ability('Zauberpunkte', 5),
      spell('Feuerpfeil', { level: 0, roll: '1d10', damageType: 'fire' }),
    ],
  };
  const bolt = {
    label: 'Feuerpfeil',
    expression: 'd20-20',
    attack: { targetIds: [] as string[], damage: '1d10', damageType: 'fire' as const },
  };

  it('Zielsuchzauber: nur am Fehlschlag, ein Mal, Spieler sehen den Schaden vorher nicht', async () => {
    const x = await setup(sorcerer, { foe: { ac: 1 } });
    const attack = { ...bolt.attack, targetIds: [x.orc.token] };
    const miss = await x.attack(x.g, x.held, x.orc, { ...bolt, attack }, missed);
    await x.a.settle(0);
    const { features } = attackOf(x.a, miss.id);
    expect(features).toMatchObject({ seek: true });
    expect(features).not.toHaveProperty('seekNote');
    expect(attackOf(x.b, miss.id).features).toBeUndefined();
    expect(await boost(x, x.b, miss.id, 'seek')).toBe('forbidden');
    dice.push(20, 4, 5);
    expect(await boost(x, x.a, miss.id, 'seek')).toBeNull();
    const after = attackOf(x.g, miss.id);
    expect(after.targets[0]!.outcome).toBe('crit');
    expect(after.damage!.total).toBe(9);
    expect(uses(x, 'Zauberpunkte')).toBe(4);
    expect(await boost(x, x.a, miss.id, 'seek')).toBe('featureGone');
  });

  it('Verwandelter Zauber: andere Schadensart für 1 Punkt', async () => {
    const x = await setup(sorcerer);
    const attack = { ...bolt.attack, targetIds: [x.orc.token] };
    const cast = (metaType: 'cold' | 'fire') =>
      x.run(x.a, {
        type: 'dice.roll',
        as: x.held.id,
        ...bolt,
        expression: 'd20+15',
        attack,
        cost: 'action',
        meta: 'transmuted',
        metaType,
      });
    expect(await cast('fire')).toBe('metaTransmute');
    expect(uses(x, 'Zauberpunkte')).toBe(5);
    expect(await cast('cold')).toBeNull();
    const sent = x.g.messages.flatMap((m) =>
      m.type === 'message' && m.item.attack ? [m.item.attack] : [],
    );
    expect(sent.at(-1)!.damageType).toBe('cold');
    expect(uses(x, 'Zauberpunkte')).toBe(4);
  });
});

describe('Wilder Angreifer', slow, () => {
  it('besseres Ergebnis, einmal je Zug', async () => {
    const x = await setup({
      values: { class: 'Kämpfer 1', features: 'Wilder Angreifer' },
      items: [weapon('Keule')],
    });
    dice.push(10, 2);
    const hit = await x.attack(x.g, x.held, x.orc, { label: 'Keule' });
    expect(attackOf(x.g, hit.id).damage!.total).toBe(5);
    dice.push(8);
    expect(await boost(x, x.a, hit.id, 'savage')).toBeNull();
    expect(attackOf(x.g, hit.id).damage!.total).toBe(11);
    const again = await x.attack(x.g, x.held, x.orc, { label: 'Keule' });
    expect(await boost(x, x.a, again.id, 'savage')).toBe('savageUsed');
  });
});

describe('Göttliche Macht 2024', slow, () => {
  const cleric: Hero = {
    values: { class: 'Kleriker 5', prof: 3, wis: 16 },
    items: [ability('Göttliche Macht', 3)],
  };

  it('Göttlicher Funke: heilen oder Rettungswurf auf Konstitution', async () => {
    const x = await setup(cleric, { friendCell: 4 });
    const spark = (targetIds: string[], mode: string) =>
      caster(x, x.a, { action: 'divineSpark', targetIds, spark: mode });
    expect(await spark([], 'heal')).toBe('sparkTarget');
    expect(await spark([x.held.token], 'heal')).toBe('sparkTarget');
    expect(uses(x, 'Göttliche Macht')).toBe(3);
    dice.push(5);
    expect(await spark([x.friend.token], 'heal')).toBeNull();
    const healed = x.g.messages.flatMap((m) =>
      m.type === 'message' && m.item.heal ? [m.item] : [],
    )[0]!;
    expect(healed.roll!.total).toBe(8);
    expect(uses(x, 'Göttliche Macht')).toBe(2);
    expect(x.me().action).toBeTruthy();
    expect(await spark([x.orc.token], 'radiant')).toBe('actionSpent');
    await x.run(x.g, {
      type: 'combat.economy',
      id: x.me().id,
      slot: 'action',
      used: false,
    } as never);
    expect(await spark([x.orc.token], 'radiant')).toBeNull();
    expect(lastSave(x.g).save).toMatchObject({ ability: 'con', half: true, damageType: 'radiant' });
  });

  it('Untote versengen beendet das Vertreiben nicht, anderer Schaden schon', async () => {
    const x = await setup(cleric, { foe: { species: 'Untoter', wis: 1 } });
    expect(await caster(x, x.a, { action: 'turnUndead' })).toBeNull();
    const sent = lastSave(x.g);
    expect(sent.save).toMatchObject({ condition: 'turned', damageType: 'radiant' });
    expect(sent.roll!.expression).toBe('3d8');
    dice.push(1);
    await x.run(x.g, { type: 'save.roll', messageId: sent.id, tokenIds: [x.orc.token] });
    expect(conditions(x)).toContain('turned');
    const hurt = (source?: string) =>
      x.run(x.g, {
        type: 'token.hpDelta',
        ids: [x.orc.token],
        delta: -5,
        ...(source ? { source } : {}),
      } as ClientMessage);
    await hurt(sent.id);
    expect(conditions(x)).toContain('turned');
    await hurt();
    expect(conditions(x)).not.toContain('turned');
  });

  it('Feinde einschüchtern: höchstens so viele Ziele wie Charisma, verängstigt und irritiert', async () => {
    const x = await setup(
      { values: { class: 'Paladin 9', prof: 4, cha: 12 }, items: [ability('Göttliche Macht', 3)] },
      { friendCell: 4, foe: { wis: 1 } },
    );
    const abjure = (...targetIds: string[]) => caster(x, x.a, { action: 'abjureFoes', targetIds });
    expect(await abjure(x.orc.token, x.friend.token)).toBe('abjureTarget');
    expect(await abjure(x.orc.token)).toBeNull();
    dice.push(1);
    const { id } = lastSave(x.g);
    await x.run(x.g, { type: 'save.roll', messageId: id, tokenIds: [x.orc.token] });
    expect(conditions(x)).toContain('frightened');
    expect(ork(x).effects[0]).toMatchObject({ daze: true, fragile: true });
    await x.run(x.g, { type: 'token.hpDelta', ids: [x.orc.token], delta: -1 } as ClientMessage);
    expect(conditions(x)).not.toContain('frightened');
  });

  it('Verängstigung endet auch, wenn der Schaden das Ziel fällt', async () => {
    const x = await setup(
      { values: { class: 'Paladin 9', prof: 4, cha: 12 }, items: [ability('Göttliche Macht', 3)] },
      { foe: { wis: 1 } },
    );
    await caster(x, x.a, { action: 'abjureFoes', targetIds: [x.orc.token] });
    dice.push(1);
    const { id } = lastSave(x.g);
    await x.run(x.g, { type: 'save.roll', messageId: id, tokenIds: [x.orc.token] });
    await x.run(x.g, { type: 'token.hpDelta', ids: [x.orc.token], delta: -99 } as ClientMessage);
    expect(conditions(x)).not.toContain('frightened');
  });
});

describe('Lanze und Jünger des Lebens', slow, () => {
  it('Lanze 2014: Nachteil direkt daneben, 2024 nicht', async () => {
    const lance: Hero = { values: { class: 'Kämpfer 1' }, items: [weapon('Lanze', '3 m')] };
    const x = await setup(lance, { edition: '2014' });
    const near = await x.attack(x.g, x.held, x.orc, { label: 'Lanze' }, () => true);
    expect(near.attack!.advantage).toMatchObject({
      mode: 'disadvantage',
      sources: [{ reason: 'lance' }],
    });
    await x.run(x.g, { type: 'edition.set', edition: '2024' });
    const now = await x.attack(x.g, x.held, x.orc, { label: 'Lanze' }, () => true);
    expect(now.attack!.advantage).toBeUndefined();
  });

  it('Jünger des Lebens rechnet die Heilung mit', async () => {
    const x = await setup(
      {
        values: { class: 'Kleriker (Domäne des Lebens) 3', prof: 2, wis: 16, slotMax1: 4 },
        items: [spell('Wunden heilen', { roll: '1d8+3', note: 'Aktion, Berührung' })],
      },
      { edition: '2014', friendCell: 1 },
    );
    dice.push(4);
    const sent = await x.g.act(
      {
        type: 'dice.roll',
        expression: '1d8+3',
        label: 'Wunden heilen',
        as: x.held.id,
        heal: { targetIds: [x.friend.token] },
      },
      (m) => m.type === 'message' && !!m.item.heal,
    );
    expect((sent as { item: Message }).item.roll!.total).toBe(10);
  });
});

describe('Initiative tauschen (Wachsam)', slow, () => {
  it('vor Kampfbeginn, nur mit Verbündeten, einmal je Wurf', async () => {
    const x = await setup({ values: { class: 'Kämpfer 1', features: 'Wachsam' }, items: [] });
    const id = (name: string) => latest(x.g).combat.combatants.find((c) => c.name === name)!.id;
    const swap = (c: Client, withId: string) =>
      x.run(c, { type: 'combat.swap', id: x.me().id, withId });
    expect(await swap(x.a, id('Freund'))).toBe('swapLate');
    await x.run(x.g, { type: 'combat.end' } as ClientMessage);
    const entry = (name: string, f: { id: string; token: string }, initiative: number) => ({
      name,
      tokenId: f.token,
      characterId: f.id,
      hidden: false,
      initiative,
    });
    const entries = [
      entry('Held', x.held, 20),
      entry('Ork', x.orc, 10),
      entry('Freund', x.friend, 5),
    ];
    expect(await x.run(x.g, { type: 'combat.add', entries })).toBeNull();
    expect(await swap(x.b, id('Freund'))).toBe('forbidden');
    expect(await swap(x.a, id('Ork'))).toBe('swapTarget');
    expect(await swap(x.a, id('Freund'))).toBeNull();
    expect(x.me()).toMatchObject({ initiative: 5, swapped: true });
    expect(await swap(x.a, id('Freund'))).toBe('swapLate');
  });
});

describe('Schlaghagel mit echten Würfeln', slow, () => {
  it('fragt alle Schläge auf einmal und bucht erst danach', async () => {
    const x = await setup({
      values: { class: 'Mönch 5', dex: 16, wis: 14, prof: 3 },
      items: [ability('Fokuspunkte', 5)],
    });
    await x.run(x.g, { type: 'rights.update', rights: { ownDice: true } });
    await x.attack(x.g, x.held, x.orc, { cost: 'attack', label: 'Waffenloser Schlag' }, () => true);
    const flurry = { action: 'flurry', targetIds: [x.orc.token] };
    const since = x.a.messages.length;
    expect(await caster(x, x.a, flurry)).toBeNull();
    const asked = x.a.messages
      .slice(since)
      .find((m): m is Extract<ServerMessage, { type: 'dice.ask' }> => m.type === 'dice.ask')!;
    expect(asked.parts.map((p) => p.part)).toEqual(['attack', 'damage', 'attack', 'damage']);
    expect(uses(x, 'Fokuspunkte')).toBe(5);
    expect(await caster(x, x.a, { ...flurry, hand: [15, 99, 14, 3] })).toBe('handDice');
    const from = x.g.messages.length;
    expect(await caster(x, x.a, { ...flurry, hand: [15, 6, 1, 3] })).toBeNull();
    await x.g.settle(from);
    const blows = x.g.messages
      .slice(from)
      .flatMap((m) => (m.type === 'message' && m.item.attack ? [m.item] : []));
    expect(blows.map((m) => m.attack!.targets[0]!.outcome)).toEqual(['hit', 'miss']);
    expect(blows[0]).toMatchObject({ roll: { hand: true }, attack: { damage: { total: 9 } } });
    expect(uses(x, 'Fokuspunkte')).toBe(4);
  });
});
