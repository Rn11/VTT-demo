import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Character, ClientMessage, Message, ServerMessage, SheetItem } from '@vtt/shared';
import { getOne, toCharacter } from '../src/repo';
import { Client, createAdventure, joinPlayer, setupGm, startServer, type Server } from './helpers';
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
  srv = await startServer();
});
afterEach(async () => {
  dice.length = 0;
  open.splice(0).forEach((c) => c.close());
  await srv.close();
});

type Ask = Extract<ServerMessage, { type: 'dice.ask' }>;
const asks = (list: ServerMessage[]) => list.filter((m): m is Ask => m.type === 'dice.ask');
const messages = (list: ServerMessage[]): Message[] =>
  list.flatMap((m) => (m.type === 'message' ? [m.item] : []));
const errors = (list: ServerMessage[]) => list.flatMap((m) => (m.type === 'error' ? [m.code] : []));

/** Ivy gehört Alex; echte Würfel sind an. */
async function table(templateId: string, values: Character['values'], items: SheetItem[] = []) {
  const gm = await setupGm(srv.base);
  const adv = await createAdventure(gm, true);
  const g = await Client.connect(srv.base, adv.id, gm);
  const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
  const a = await Client.connect(srv.base, adv.id, alex);
  open.push(g, a);
  /** Schickt und liefert, was Alex danach sieht. */
  const run = async (c: Client, msg: ClientMessage) => {
    const since = a.messages.length;
    c.send(msg);
    await c.settle(0, 0);
    await a.settle(0, 0);
    return a.messages.slice(since);
  };
  await run(g, {
    type: 'character.create',
    name: 'Ivy',
    templateId,
    ownerPlayerId: a.state.me.playerId!,
  });
  const { id } = srv.db.prepare('SELECT id FROM characters').get() as { id: string };
  await run(g, { type: 'character.update', id, values, items });
  await run(g, { type: 'rights.update', rights: { ownDice: true } });
  const sheet = () => getOne(srv.db, 'characters', toCharacter, id, adv.id)!;
  return { g, a, id, run, sheet };
}

describe('Echte Würfel: Wiederwurf', { timeout: 30_000 }, () => {
  const fight = async (values: Character['values'], edition: '2014' | '2024' = '2014') => {
    const x = await heroFight(
      srv,
      open,
      { values, items: [item({ name: 'Schwert', roll: '1d8+3', weapon: 'str' })] },
      { foe: { ac: 18 }, edition },
    );
    await x.run(x.g, { type: 'rights.update', rights: { ownDice: true } });
    const strike = async (hand: number[], expression = 'd20+5') => {
      const from = x.a.messages.length;
      const msg: ClientMessage = {
        type: 'dice.roll',
        expression,
        as: x.held.id,
        label: 'Hieb',
        attack: { targetIds: [x.orc.token], damage: '1d8+3' },
        hand,
      };
      expect(await x.run(x.a, msg)).toBeNull();
      return messages(x.a.messages.slice(from)).find((m) => m.attack)!;
    };
    const spend = async (m: Message, extra: object = {}) => {
      const from = x.a.messages.length;
      const msg: ClientMessage = {
        type: 'luck.spend',
        messageId: m.id,
        characterId: x.held.id,
        ...extra,
      };
      const error = await x.run(x.a, msg);
      return { error, asked: asks(x.a.messages.slice(from))[0] };
    };
    const now = (m: Message) => latest(x.a).message(m.id)!;
    return { ...x, strike, spend, now };
  };

  it('Fehlschlag: fragt W20 und Schaden zusammen, die Marke bleibt bis zum Eintragen', async () => {
    const x = await fight({ inspiration: true });
    const miss = await x.strike([4, 5]);
    expect(miss.attack!.targets[0]!.outcome).toBe('miss');
    const { asked } = await x.spend(miss);
    expect(asked).toMatchObject({
      name: 'Held',
      parts: [{ part: 'attack' }, { part: 'damage', expression: '1d8+3' }],
    });
    expect(latest(x.a).char(x.held.id).values['inspiration']).toBe(true);
    expect((await x.spend(miss, { hand: [21, 6] })).error).toBe('handDice');
    expect((await x.spend(miss, { hand: [16, 6] })).error).toBeNull();
    expect(x.now(miss)).toMatchObject({
      roll: { total: 21, hand: true, luck: 'inspiration' },
      attack: { damage: { total: 9 }, targets: [{ outcome: 'hit' }] },
    });
    expect(latest(x.a).char(x.held.id).values['inspiration']).toBe(false);
  });

  it('schon getroffen: nur der W20, der Schaden liegt ja offen', async () => {
    const x = await fight({ inspiration: true });
    const hit = await x.strike([15, 5]);
    expect((await x.spend(hit)).asked!.parts).toEqual([{ part: 'roll', expression: '1d20' }]);
  });

  it('2024 mit Vorteil: ein einzelner W20 ersetzt den niedrigsten', async () => {
    const x = await fight({ inspiration: true }, '2024');
    const miss = await x.strike([4, 6, 5], '2d20kh1+5');
    expect((await x.spend(miss)).asked!.parts[0]!.expression).toBe('1d20');
    expect((await x.spend(miss, { hand: [17, 2] })).error).toBeNull();
    expect(x.now(miss)).toMatchObject({ roll: { total: 22, hand: true } });
  });

  it('Bardische Inspiration: fragt deren Würfel', async () => {
    const x = await fight({ bardicDie: 8 });
    const miss = await x.strike([10, 5]);
    const { asked } = await x.spend(miss, { bardic: true });
    expect(asked!.parts).toEqual([
      { part: 'roll', expression: '1d8' },
      { part: 'damage', expression: '1d8+3' },
    ]);
    expect((await x.spend(miss, { bardic: true, hand: [4, 7] })).error).toBeNull();
    expect(x.now(miss)).toMatchObject({
      roll: { total: 19, luck: 'bardic', hand: true },
      attack: { damage: { total: 10 } },
    });
  });

  it('„Server würfelt“ gilt auch hier und ist nicht von Hand', async () => {
    const x = await fight({ inspiration: true });
    const miss = await x.strike([4, 5]);
    // Fest, weil 2014 der bessere W20 gilt: Bei weniger als 4 zählte weiter der von Hand.
    dice.push(16, 6);
    expect((await x.spend(miss, { hand: 'server' })).error).toBeNull();
    expect(x.now(miss).roll!.hand).toBeUndefined();
  });
});

describe('Echte Würfel: Call of Cthulhu', { timeout: 30_000 }, () => {
  const IVY = { san: 60, int: 70, con: 50, siz: 50, hp: 10, hpMax: 10, spot: 40 };

  it('Forcieren fragt denselben Wurf und zeigt ihn als von Hand', async () => {
    const t = await table('coc7', IVY);
    const first: ClientMessage = {
      type: 'dice.roll',
      expression: 'd100',
      as: t.id,
      field: 'spot',
      hand: [80],
    };
    const sent = messages(await t.run(t.a, first)).at(-1)!;
    const push: ClientMessage = { type: 'percent.push', messageId: sent.id, characterId: t.id };
    const seen = await t.run(t.a, push);
    expect(messages(seen)).toEqual([]);
    expect(asks(seen)[0]).toMatchObject({ name: 'Ivy', parts: [{ part: 'roll' }] });
    const done = messages(await t.run(t.a, { ...push, hand: [30] })).at(-1)!;
    expect(done.roll).toMatchObject({ total: 30, hand: true, percent: { pushed: true } });
    expect(errors(await t.run(t.a, { ...push, hand: [30] }))).toEqual(['percentGone']);
  });

  const shock = async (t: Awaited<ReturnType<typeof table>>, extra: object = {}) =>
    messages(
      await t.run(t.g, {
        type: 'check.request',
        field: 'san',
        characterIds: [t.id],
        sanity: { success: '0', fail: '1d10' },
        ...extra,
      }),
    ).at(-1)!;

  it('Stabilität: Intelligenzprobe kommt bei hohem Verlust gleich mit', async () => {
    const t = await table('coc7', IVY);
    const { id } = await shock(t);
    const roll: ClientMessage = { type: 'check.roll', messageId: id, characterIds: [t.id] };
    expect(asks(await t.run(t.a, roll))[0]!.parts.at(-1)).toEqual({
      part: 'grasp',
      expression: 'd100',
    });
    // Ohne die Intelligenzprobe unvollständig.
    expect(errors(await t.run(t.a, { ...roll, hand: [90, 6] }))).toEqual(['handDice']);
    const seen = messages(await t.run(t.a, { ...roll, hand: [90, 6, 85] }));
    const grasp = seen.find((m) => m.i18n?.key === 'logMadGrasp')!;
    expect(grasp.roll).toMatchObject({ total: 85, hand: true });
    expect(seen.map((m) => m.i18n?.key)).toContain('logMadRepressed');
  });

  it('kleiner Verlust: keine Intelligenzprobe', async () => {
    const t = await table('coc7', IVY);
    const { id } = await shock(t);
    const roll: ClientMessage = { type: 'check.roll', messageId: id, characterIds: [t.id] };
    const seen = await t.run(t.a, { ...roll, hand: [90, 4] });
    expect(errors(seen)).toEqual([]);
    expect(t.sheet().values['san']).toBe(56);
  });

  it('verdeckte Stabilität fragt weiterhin nichts', async () => {
    const t = await table('coc7', IVY);
    const { id } = await shock(t, { blind: true });
    const seen = await t.run(t.a, { type: 'check.roll', messageId: id, characterIds: [t.id] });
    expect(asks(seen)).toEqual([]);
  });

  it('Realitätsprüfung fragt vor jeder Folge', async () => {
    const t = await table('coc7', { ...IVY, madness: 'indefinite' });
    const check: ClientMessage = { type: 'madness.reality', characterId: t.id };
    expect(asks(await t.run(t.a, check))).toHaveLength(1);
    expect(t.sheet().values['san']).toBe(60);
    const seen = messages(await t.run(t.a, { ...check, hand: [20] }));
    expect(seen.find((m) => m.i18n?.key === 'logReality')!.roll).toMatchObject({
      total: 20,
      hand: true,
    });
  });

  /** Ivy steht als Figur auf der Karte. */
  const placed = async () => {
    const t = await table('coc7', IVY);
    await t.run(t.g, {
      type: 'token.create',
      sceneId: t.g.state.adventure.activeSceneId!,
      name: 'Ivy',
      assetId: null,
      color: '#aa3333',
      x: 100,
      y: 100,
      size: 1,
      hidden: false,
      ownerPlayerId: t.a.state.me.playerId!,
    });
    const { id: token } = srv.db.prepare('SELECT id FROM tokens').get() as { id: string };
    await t.run(t.g, { type: 'token.update', id: token, characterId: t.id });
    const hurt = (delta: number) => t.run(t.g, { type: 'token.hpDelta', ids: [token], delta });
    const wound = (list: ServerMessage[]) => messages(list).find((m) => m.check?.wound);
    const roll = (m: Message, hand: number[]) =>
      t.run(t.a, { type: 'check.roll', messageId: m.id, characterIds: [t.id], hand });
    const fight = async () => {
      await t.run(t.g, {
        type: 'combat.add',
        entries: [{ name: 'Ivy', tokenId: token, characterId: t.id, hidden: false, initiative: 9 }],
      });
      await t.run(t.g, { type: 'combat.start' });
    };
    return { ...t, token, hurt, wound, roll, fight };
  };

  it('schwere Wunde: Der Spieler wirft selbst; misslungen = bewusstlos, Rücknahme hebt es auf', async () => {
    const t = await placed();
    const seen = await t.hurt(-5);
    const check = t.wound(seen)!;
    expect(check.check).toMatchObject({ wound: 'awake', targets: [{ outcome: 'pending' }] });
    expect(t.sheet().conditions).toEqual(['prone']);
    const done = messages(await t.roll(check, [90])).find((m) => m.id === check.id)!;
    expect(done.check!.targets[0]).toMatchObject({ outcome: 'fail', roll: { hand: true } });
    // Weder Forcieren noch Glück: Die Folge steht schon.
    expect(done.reroll ?? []).toEqual([]);
    expect(t.sheet().conditions).toContain('unconscious');
    const entry = messages(seen).find((m) => m.hp) ?? messages(t.g.messages).find((m) => m.hp)!;
    await t.run(t.g, { type: 'hp.undo', messageId: entry.id });
    expect(t.sheet().conditions).toEqual([]);
  });

  it('zurückgenommene Wunde: Die offene Probe hat keine Folgen mehr', async () => {
    const t = await placed();
    const check = t.wound(await t.hurt(-5))!;
    const entry = messages(t.g.messages).findLast((m) => m.hp)!;
    await t.run(t.g, { type: 'hp.undo', messageId: entry.id });
    await t.roll(check, [90]);
    expect(t.sheet().conditions).toEqual([]);
  });

  it('im Sterben: fragt am Zugende; wer nicht wirft, für den wirft der Server am nächsten', async () => {
    const t = await placed();
    await t.fight();
    await t.hurt(-10);
    const first = t.wound(await t.run(t.g, { type: 'combat.next' }))!;
    expect(first.check!.wound).toBe('dying');
    await t.roll(first, [20]);
    expect(t.sheet().values['dying']).toBe(true);
    expect(t.wound(await t.run(t.g, { type: 'combat.next' }))!.check!.targets[0]!.outcome).toBe(
      'pending',
    );
    dice.push(95);
    await t.run(t.g, { type: 'combat.next' });
    expect(t.sheet().conditions).toContain('dead');
  });

  it('Aussitzen geht nicht: Zu Beginn des eigenen Zugs wirft der Server', async () => {
    const t = await placed();
    await t.fight();
    await t.hurt(-5);
    expect(t.sheet().conditions).toEqual(['prone']);
    dice.push(90);
    await t.run(t.g, { type: 'combat.next' });
    expect(t.sheet().conditions).toContain('unconscious');
  });

  it('am Kampfende wirft der Server, was noch offen ist', async () => {
    const t = await placed();
    await t.fight();
    await t.hurt(-5);
    dice.push(90);
    await t.run(t.g, { type: 'combat.end' });
    expect(t.sheet().conditions).toContain('unconscious');
  });

  it('Spieler nicht am Tisch: Der Server wirft sofort', async () => {
    const t = await placed();
    t.a.close();
    await t.g.settle(0, 50);
    dice.push(90);
    t.g.send({ type: 'token.hpDelta', ids: [t.token], delta: -5 });
    await t.g.settle(0, 0);
    expect(t.sheet().conditions).toContain('unconscious');
  });
});

describe('Echte Würfel: Trefferpunkte', { timeout: 30_000 }, () => {
  const FIGHTER = { class: 'Kämpfer 3', con: 14, hp: 10, hpMax: 30 };

  it('Trefferwürfel: erst mit den Augen ausgegeben, im Protokoll von Hand', async () => {
    const t = await table('dnd5e', FIGHTER);
    const spend: ClientMessage = { type: 'character.hitDie', id: t.id, die: 10 };
    expect(asks(await t.run(t.a, spend))[0]).toMatchObject({
      name: 'Ivy',
      parts: [{ expression: '1d10' }],
    });
    expect(t.sheet().values).toMatchObject({ hp: 10 });
    const seen = messages(await t.run(t.a, { ...spend, hand: [7] }));
    expect(seen.at(-1)!.i18n?.key).toBe('logHitDieHand');
    expect(t.sheet().values).toMatchObject({ hp: 19, hdSpent10: 1 });
    // Volle TP: keine Frage, sondern gleich der Fehler.
    await t.run(t.g, { type: 'character.update', id: t.id, values: { hp: 30 } });
    const full = await t.run(t.a, spend);
    expect([asks(full).length, errors(full)]).toEqual([0, ['hpFull']]);
  });

  it('Aufstieg: gewürfelte TP von Hand, Durchschnitt fragt nicht', async () => {
    const t = await table('dnd5e', FIGHTER);
    const up: ClientMessage = { type: 'character.levelUp', id: t.id, hp: 'roll' };
    expect(asks(await t.run(t.a, up))).toHaveLength(1);
    expect(t.sheet().values['class']).toBe('Kämpfer 3');
    const seen = messages(await t.run(t.a, { ...up, hand: [9] }));
    expect(seen.at(-1)!.i18n?.params['detail']).toBe(' (W10: 9 +2, von Hand)');
    expect(t.sheet().values).toMatchObject({ class: 'Kämpfer 4', hpMax: 41 });
  });
});

describe('Echte Würfel: Gegenzauber', { timeout: 30_000 }, () => {
  /** Ork wirkt Feuerball mit Platz `level`; Ada (Gegenzauber, Plätze 3) reagiert. */
  const cast = async (level: number) => {
    const counter = { ...ability('Gegenzauber', 0), uses: null, usesMax: null, level: 3 };
    const x = await heroFight(
      srv,
      open,
      { values: { slotMax3: 1, spellDc: 15, prof: 3 }, items: [counter] },
      { foe: { slotMax3: 1, slotMax5: 1 } },
    );
    await x.run(x.g, { type: 'rights.update', rights: { ownDice: true } });
    const ball: SheetItem = { ...counter, name: 'Feuerball' };
    await x.run(x.g, { type: 'character.update', id: x.orc.id, items: [ball] });
    const from = x.a.messages.length;
    await x.run(x.g, {
      type: 'spell.cast',
      as: x.orc.id,
      label: 'Feuerball',
      ability: 'dex',
      dc: 13,
      targetIds: [x.held.token],
      half: true,
      use: { item: 'Feuerball', slot: level },
    } as ClientMessage);
    const fire = messages(x.a.messages.slice(from)).at(-1)!;
    const react: ClientMessage = {
      type: 'reaction.cast',
      messageId: fire.id,
      tokenId: x.held.token,
      spell: 'counterspell',
    };
    const since = x.a.messages.length;
    expect(await x.run(x.a, react)).toBeNull();
    return { ...x, fire, react, asked: asks(x.a.messages.slice(since)) };
  };

  it('fragt bei jedem Grad gleich, sonst verriete die Frage ihn; bezahlt wird erst danach', async () => {
    const high = await cast(5);
    expect(high.asked).toHaveLength(1);
    expect(latest(high.a).char(high.held.id).values['slot3']).toBeUndefined();
    expect(latest(high.a).message(high.fire.id)!.reactions!.level).toBeUndefined();
    expect(await high.run(high.a, { ...high.react, hand: [20] } as ClientMessage)).toBeNull();
    expect(latest(high.a).message(high.fire.id)!.reactions!.countered).toMatchObject({ ok: true });
    const check = messages(high.a.messages).find((m) => m.text === 'Gegenzauber (SG 15)')!;
    expect(check.roll!.hand).toBe(true);
    await srv.close();
    srv = await startServer();
    const low = await cast(3);
    expect(low.asked.map((q) => q.parts)).toEqual(high.asked.map((q) => q.parts));
    // Der Platz reicht: Die Augen zählen nicht.
    expect(await low.run(low.a, { ...low.react, hand: [1] } as ClientMessage)).toBeNull();
    expect(latest(low.a).message(low.fire.id)!.reactions!.countered).toMatchObject({ ok: true });
  });
});
