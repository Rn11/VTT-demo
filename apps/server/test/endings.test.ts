import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ClientMessage, Message, ServerMessage } from '@vtt/shared';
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

const slow = { timeout: 30_000 };
type Hero = Parameters<typeof heroFight>[2];
type Opts = Parameters<typeof heroFight>[3];
const spell = (name: string, more: Partial<Parameters<typeof item>[0]> = {}) =>
  item({ kind: 'ability', name, level: 1, note: 'Aktion, 18 m', ...more });
const MAGE: Hero = {
  values: { class: 'Magier 5', int: 16, prof: 3, slotMax1: 4, slotMax3: 3 },
  items: [spell('Schlaf', { roll: '5d8' })],
};

async function setup(hero: Hero = MAGE, opts: Opts = {}) {
  const x = await heroFight(srv, open, hero, opts);
  const token = (who = x.orc) => latest(x.g).token(who.token);
  const effects = (name = 'Ork') =>
    latest(x.g).combat.combatants.find((c) => c.name === name)!.effects;
  const texts = (c: Client, since = 0) =>
    c.messages.slice(since).flatMap((m) => (m.type === 'message' ? [m.item] : []));
  const logged = (c: Client, key: string, since = 0) =>
    texts(c, since).filter((m) => m.i18n?.key === key);
  /** Zauber mit Rettungswurf gegen den Ork, der ihn mit `die` verfehlt. */
  const hypnotize = async (more: object = {}, die = 1) => {
    const made = await x.g.act(
      {
        type: 'spell.cast',
        label: 'Muster',
        as: x.friend.id,
        targetIds: [x.orc.token],
        ability: 'wis',
        dc: 15,
        half: false,
        condition: 'charmed',
        rounds: 10,
        fragile: true,
        shake: true,
        ...more,
      } as ClientMessage,
      (m) => m.type === 'message' && !!m.item.save,
    );
    const { id } = (made as { item: Message }).item;
    await x.g.settle(0);
    dice.push(die);
    expect(
      await x.run(x.g, { type: 'save.roll', messageId: id, tokenIds: [x.orc.token] }),
    ).toBeNull();
    return id;
  };
  const hurt = (delta = -3, extra: object = {}) =>
    x.run(x.g, { type: 'token.hpDelta', ids: [x.orc.token], delta, ...extra } as ClientMessage);
  const shake = (c: Client, as: string, targetId = x.orc.token) =>
    x.run(c, { type: 'condition.shake', as, targetId });
  const sleep = async (c: Client, faces: number[], targetIds: string[]) => {
    const since = x.g.messages.length;
    dice.push(...faces);
    const error = await x.run(c, {
      type: 'dice.roll',
      expression: `${faces.length}d8`,
      label: 'Schlaf',
      as: x.held.id,
      sleep: { targetIds },
      use: { item: 'Schlaf', slot: 1 },
    });
    await x.g.settle(0);
    return { error, sent: texts(x.g, since).find((m) => m.kind === 'roll') };
  };
  return { ...x, token, effects, logged, hypnotize, hurt, shake, sleep };
}

describe('Ende bei Schaden', slow, () => {
  it('im Kampf: Zustand und Effekt weg, der Schaden desselben Zaubers zählt nicht', async () => {
    const x = await setup();
    const id = await x.hypnotize({ damage: '1d4' });
    expect(x.token().conditions).toContain('charmed');
    expect(x.effects()).toMatchObject([{ fragile: true, shake: true, cause: id }]);
    await x.hurt(-1, { source: id });
    expect(x.token().conditions).toContain('charmed');
    await x.hurt();
    expect(x.token().conditions).not.toContain('charmed');
    expect(x.effects()).toEqual([]);
    expect(x.logged(x.g, 'logEffectEnded')).toHaveLength(1);
  });

  it('außerhalb des Kampfes an der Figur; Spieler sehen den Auslöser nicht', async () => {
    const x = await setup();
    await x.run(x.g, { type: 'combat.end' });
    const id = await x.hypnotize();
    expect(x.token().breaks).toEqual([
      { condition: 'charmed', name: 'Muster', fragile: true, shake: true, cause: id },
    ]);
    await x.a.settle(0);
    expect(latest(x.a).token(x.orc.token).breaks).toEqual([
      { condition: 'charmed', name: 'Muster', fragile: true, shake: true },
    ]);
    await x.hurt();
    expect(x.token().conditions).not.toContain('charmed');
    expect(x.token().breaks ?? []).toEqual([]);
  });

  it('von Hand entfernt: Der Eintrag an der Figur geht mit', async () => {
    const x = await setup();
    await x.run(x.g, { type: 'combat.end' });
    await x.hypnotize();
    await x.run(x.g, { type: 'character.update', id: x.orc.id, conditions: [] });
    expect(x.token().breaks ?? []).toEqual([]);
  });

  it('auf 0 TP bleibt der Schlafende bewusstlos', async () => {
    const x = await setup();
    await x.hypnotize({ condition: 'unconscious' });
    await x.hurt(-30);
    expect(x.token().hp).toBe(0);
    expect(x.effects()).toEqual([]);
    expect(x.token().conditions).toContain('unconscious');
  });
});

describe('Schlaf 2024: zweiter Misserfolg', slow, () => {
  const slumber = { condition: 'unconscious', deepen: true };

  it('erst kampfunfähig, am Zugende bewusstlos', async () => {
    const x = await setup(MAGE, { edition: '2024' });
    await x.hypnotize(slumber);
    expect(x.token().conditions).not.toContain('unconscious');
    expect(x.effects()).toMatchObject([{ deepen: 'unconscious', save: { ability: 'wis' } }]);
    await x.next();
    dice.push(1);
    await x.next();
    expect(x.token().conditions).toContain('unconscious');
    expect(x.effects()[0]).toMatchObject({ condition: 'unconscious', shake: true });
    expect(x.effects()[0]).not.toHaveProperty('save');
    expect(x.effects()[0]).not.toHaveProperty('deepen');
  });

  it('gelingt der zweite Wurf, ist es vorbei', async () => {
    const x = await setup(MAGE, { edition: '2024' });
    await x.hypnotize(slumber);
    await x.next();
    dice.push(20);
    await x.next();
    expect(x.effects()).toEqual([]);
    expect(x.token().conditions).not.toContain('unconscious');
  });

  it('ohne Kampf fallen beide Würfe gleich', async () => {
    const x = await setup(MAGE, { edition: '2024' });
    await x.run(x.g, { type: 'combat.end' });
    dice.push(1, 20);
    await x.hypnotize(slumber, 1);
    // `hypnotize` legt seine 1 hinter die beiden: erster Wurf 1, zweiter 20.
    expect(x.token().conditions).not.toContain('unconscious');
    dice.length = 0;
    dice.push(1);
    await x.hypnotize(slumber, 1);
    expect(x.token().conditions).toContain('unconscious');
    expect(x.token().breaks).toMatchObject([{ condition: 'unconscious', shake: true }]);
  });

  it('ein zweiter Schlaf auf den Schlafenden hängt den Zustand nicht ab', async () => {
    const x = await setup(MAGE, { edition: '2024' });
    await x.hypnotize({ condition: 'unconscious' });
    await x.hypnotize({ ...slumber, cost: 'reaction' });
    await x.hurt();
    expect(x.token().conditions).toEqual([]);
    expect(x.effects()).toEqual([]);
  });

  it('beendet die eigene Konzentration des Schlafenden', async () => {
    const x = await setup(MAGE, { edition: '2024' });
    const fog = spell('Nebelwolke', { concentration: true });
    const values = { slotMax1: 1 };
    await x.run(x.g, { type: 'character.update', id: x.orc.id, values, items: [fog] });
    const use = { item: 'Nebelwolke', slot: 1 };
    const cast = { type: 'spell.use', label: 'Nebelwolke', as: x.orc.id } as const;
    expect(await x.run(x.g, { ...cast, use, concentration: true, cost: 'reaction' })).toBeNull();
    expect(x.token().conditions).toContain('concentrating');
    await x.hypnotize(slumber);
    expect(x.token().conditions).not.toContain('concentrating');
  });
});

describe('Wachrütteln', slow, () => {
  it('nur wer daneben steht, kostet die Aktion', async () => {
    const x = await setup();
    await x.hypnotize();
    expect(await x.shake(x.b, x.friend.id)).toBe('shakeTooFar');
    expect(await x.shake(x.b, x.held.id)).not.toBeNull();
    expect(await x.shake(x.a, x.held.id)).toBeNull();
    expect(x.token().conditions).not.toContain('charmed');
    expect(x.effects()).toEqual([]);
    expect(x.me().action).toBeTruthy();
    expect(x.logged(x.a, 'logShake')).toHaveLength(1);
  });

  it('nichts zu wecken, sich selbst oder selbst außer Gefecht', async () => {
    const x = await setup();
    expect(await x.shake(x.a, x.held.id)).toBe('notShakeable');
    expect(x.me().action).toBeFalsy();
    expect(await x.shake(x.a, x.held.id, x.held.token)).toBe('shakeSelf');
    await x.hypnotize();
    await x.run(x.g, { type: 'character.update', id: x.held.id, conditions: ['stunned'] });
    expect(await x.shake(x.a, x.held.id)).toBe('forbidden');
    expect(x.token().conditions).toContain('charmed');
  });

  it('die SL darf ohne Abstand, auch außerhalb des Kampfes', async () => {
    const x = await setup();
    await x.run(x.g, { type: 'combat.end' });
    await x.hypnotize();
    expect(await x.shake(x.g, x.friend.id)).toBeNull();
    expect(x.token().conditions).not.toContain('charmed');
  });

  it('eine verborgene Figur verrät sich nicht', async () => {
    const x = await setup();
    await x.hypnotize();
    await x.run(x.g, { type: 'token.update', id: x.orc.token, hidden: true });
    expect(await x.shake(x.a, x.held.id)).not.toBeNull();
    expect(await x.shake(x.g, x.held.id)).toBeNull();
    await x.a.settle(0);
    expect(x.logged(x.a, 'logShake')).toEqual([]);
  });
});

describe('Schlaf nach TP (2014)', slow, () => {
  it('erfasst die Schwächsten, solange der Vorrat reicht', async () => {
    const x = await setup(MAGE, { foe: { hp: 12 } });
    const { error, sent } = await x.sleep(x.a, [8, 8, 8, 8, 8], [x.orc.token, x.friend.token]);
    expect(error).toBeNull();
    expect(x.token().conditions).toContain('unconscious');
    expect(x.token(x.friend).conditions).not.toContain('unconscious');
    expect(x.effects()).toMatchObject([
      { rounds: 10, fragile: true, shake: true, cause: sent!.id },
    ]);
    expect(x.logged(x.b, 'logAsleep')).toHaveLength(1);
    expect(latest(x.g).char(x.held.id).values['slot1']).toBe(3);
    await x.hurt();
    expect(x.token().conditions).not.toContain('unconscious');
  });

  it('wer nicht schläft, bleibt wach; der Zauber muss Schlaf heißen', async () => {
    const x = await setup(MAGE, { foe: { hp: 5, species: 'Untoter' } });
    await x.sleep(x.a, [8, 8, 8, 8, 8], [x.orc.token]);
    expect(x.token().conditions).toEqual([]);
    expect(x.logged(x.g, 'logSleepNone')).toHaveLength(1);
  });

  it('Spieler nur mit Zauber und Würfeln aus dem eigenen Bogen', async () => {
    const x = await setup({
      ...MAGE,
      values: { ...MAGE.values, slotMax2: 1 },
      items: [spell('Schlaf', { roll: '5d8', scale: '2d8' })],
    });
    const send = (c: Client, as: string, label: string, expression: string, slot = 1) =>
      x.run(c, {
        type: 'dice.roll',
        expression,
        label,
        as,
        cost: 'reaction',
        sleep: { targetIds: [x.orc.token] },
        use: { item: 'Schlaf', slot },
      });
    expect(await send(x.a, x.held.id, 'Faust', '5d8')).toBe('forbidden');
    expect(await send(x.a, x.held.id, 'Schlaf', '37')).toBe('forbidden');
    expect(await send(x.a, x.held.id, 'Schlaf', '7d8')).toBe('forbidden');
    expect(await send(x.b, x.friend.id, 'Schlaf', '5d8')).toBe('forbidden');
    expect(x.token().conditions).toEqual([]);
    expect(await send(x.a, x.held.id, 'Schlaf (Grad 2)', '7W8', 2)).toBeNull();
  });

  it('Gegenzauber nimmt den Schlaf zurück', async () => {
    const counter = {
      values: { class: 'Magier 5', slotMax3: 2, hp: 5 },
      items: [spell('Gegenzauber', { level: 3, note: 'Reaktion, 18 m' })],
    };
    const x = await setup(MAGE, { friend: counter, friendCell: 4 });
    // Der Ork wirkt, der Freund schläft ein und Held unterbricht ihn.
    await x.run(x.g, {
      type: 'character.update',
      id: x.held.id,
      values: { slotMax3: 2 },
      items: counter.items,
    });
    await x.run(x.g, {
      type: 'character.update',
      id: x.orc.id,
      values: { slotMax1: 2 },
      items: MAGE.items,
    });
    const since = x.g.messages.length;
    dice.push(8, 8, 8, 8, 8);
    await x.run(x.g, {
      type: 'dice.roll',
      expression: '5d8',
      label: 'Schlaf',
      as: x.orc.id,
      sleep: { targetIds: [x.friend.token] },
      use: { item: 'Schlaf', slot: 1 },
    });
    await x.g.settle(0);
    const sent = x.g.messages
      .slice(since)
      .flatMap((m: ServerMessage) =>
        m.type === 'message' && m.item.kind === 'roll' ? [m.item] : [],
      )[0]!;
    expect(x.token(x.friend).conditions).toContain('unconscious');
    const err = await x.run(x.a, {
      type: 'reaction.cast',
      messageId: sent.id,
      tokenId: x.held.token,
      spell: 'counterspell',
    } as ClientMessage);
    expect(err).toBeNull();
    expect(x.token(x.friend).conditions).not.toContain('unconscious');
    expect(x.effects('Freund')).toEqual([]);
  });
});

describe('Genesung und Heilung', slow, () => {
  const HEALER: Hero = {
    values: { class: 'Kleriker 13', wis: 16, prof: 5, slotMax2: 3, slotMax5: 1, slotMax6: 1 },
    items: [
      spell('Schwache Genesung', { level: 2 }),
      spell('Vollständige Genesung', { level: 5 }),
      spell('Heilung', { level: 6, roll: '70', note: 'Aktion, 18 m. Heilt 70 TP.' }),
    ],
  };
  const cure = (x: Awaited<ReturnType<typeof setup>>, label: string, pick: string, slot: number) =>
    x.run(x.a, {
      type: 'spell.cure',
      label,
      as: x.held.id,
      targetId: x.friend.token,
      pick,
      use: { item: label.replace(/ \(.*/, ''), slot },
    } as ClientMessage);
  const plague = (x: Awaited<ReturnType<typeof setup>>, extra: object) =>
    x.run(x.g, { type: 'character.update', id: x.friend.id, ...extra } as ClientMessage);

  it('Schwache Genesung beendet einen Zustand, kostet Platz und Aktion', async () => {
    const x = await setup(HEALER);
    expect(await cure(x, 'Schwache Genesung', 'poisoned', 2)).toBe('cureNothing');
    expect(await cure(x, 'Schwache Genesung', 'charmed', 2)).toBe('forbidden');
    expect(latest(x.g).char(x.held.id).values['slot2'] ?? 3).toBe(3);
    await plague(x, { conditions: ['poisoned', 'blinded'] });
    expect(await cure(x, 'Schwache Genesung', 'poisoned', 2)).toBeNull();
    expect(x.token(x.friend).conditions).toEqual(['blinded']);
    expect(latest(x.g).char(x.held.id).values['slot2']).toBe(2);
    expect(x.me().action).toBeTruthy();
    expect(x.logged(x.b, 'logCure_poisoned')).toHaveLength(1);
  });

  it('nimmt den Effekt im Kampf mit; ohne den Zauber im Bogen geht es nicht', async () => {
    const x = await setup(HEALER);
    await x.hypnotize({ condition: 'paralyzed', repeat: true });
    const free = await x.run(x.b, {
      type: 'spell.cure',
      label: 'Schwache Genesung',
      as: x.friend.id,
      targetId: x.orc.token,
      pick: 'paralyzed',
    });
    expect(free).toBe('forbidden');
    const msg = {
      type: 'spell.cure',
      label: 'Schwache Genesung',
      as: x.held.id,
      targetId: x.orc.token,
      pick: 'paralyzed',
      use: { item: 'Schwache Genesung', slot: 2 },
    } as const;
    expect(await x.run(x.a, msg)).toBeNull();
    expect(x.token().conditions).toEqual([]);
    expect(x.effects()).toEqual([]);
  });

  it('Vollständige Genesung senkt die Erschöpfung um eine Stufe', async () => {
    const x = await setup(HEALER);
    await plague(x, { values: { exhaustion: 3 } });
    expect(await cure(x, 'Vollständige Genesung', 'exhaustion', 5)).toBeNull();
    expect(latest(x.g).char(x.friend.id).values['exhaustion']).toBe(2);
  });

  it.each([
    ['2014', 30, ['poisoned']],
    ['2024', 30, []],
    // Auch ohne Wunden heilt sie Blindheit, und der Eintrag nimmt es zurück.
    ['2014', 40, ['poisoned']],
  ] as const)('Heilung %s bei %i TP nimmt mit, was ihr Text nennt', async (edition, hp, left) => {
    const x = await setup(HEALER, { edition });
    await plague(x, { conditions: ['blinded', 'poisoned'], values: { hp } });
    const since = x.g.messages.length;
    await x.run(x.a, {
      type: 'dice.roll',
      expression: '70',
      label: 'Heilung',
      as: x.held.id,
      heal: { targetIds: [x.friend.token] },
      use: { item: 'Heilung', slot: 6 },
    });
    await x.g.settle(0);
    const rolled = x.g.messages
      .slice(since)
      .flatMap((m) => (m.type === 'message' && m.item.heal ? [m.item] : []))[0]!;
    const apply: ClientMessage = {
      type: 'heal.apply',
      messageId: rolled.id,
      tokenIds: [x.friend.token],
    };
    expect(await x.run(x.a, apply)).toBeNull();
    expect(x.token(x.friend).hp).toBe(40);
    expect(x.token(x.friend).conditions).toEqual(left);
    expect(x.logged(x.b, 'logCure_blinded')).toHaveLength(1);
    const entry = x.g.messages
      .flatMap((m) => (m.type === 'message' && m.item.hp ? [m.item] : []))
      .at(-1)!;
    expect(await x.run(x.g, { type: 'hp.undo', messageId: entry.id })).toBeNull();
    expect([...x.token(x.friend).conditions].sort()).toEqual(['blinded', 'poisoned']);
  });
});

describe('Göttliches Gespür 2024', slow, () => {
  const PALADIN: Hero = {
    values: { class: 'Paladin 3', cha: 16, prof: 2 },
    items: [ability('Göttliche Macht fokussieren', 2)],
  };
  const sense = (x: Awaited<ReturnType<typeof setup>>, c: Client) =>
    x.run(c, { type: 'caster.use', as: x.held.id, action: 'divineSense', lang: 'de' });
  const list = (m: Message | undefined) => String(m?.i18n?.params?.['list'] ?? '');

  it('nennt dem Spieler die Untoten, sonst liest es niemand mit', async () => {
    const x = await setup(PALADIN, { edition: '2024', foe: { species: 'Untoter' } });
    expect(await sense(x, x.a)).toBeNull();
    await x.b.settle(0);
    const [read] = x.logged(x.a, 'logSensed');
    expect(list(read)).toMatch(/^Ork \(Untoter?, 1,5 m\)|^Ork \(/);
    expect(x.logged(x.b, 'logSensed')).toEqual([]);
    expect(x.logged(x.g, 'logSensedHidden')).toEqual([]);
    expect(x.me().bonus).toBeTruthy();
    expect(x.me().action).toBeFalsy();
    const pool = latest(x.g).char(x.held.id).items[0]!;
    expect(pool.uses).toBe(1);
  });

  it('Verborgenes erfährt nur die SL', async () => {
    const x = await setup(PALADIN, { edition: '2024', foe: { species: 'Untoter' } });
    await x.run(x.g, { type: 'token.update', id: x.orc.token, hidden: true });
    expect(await sense(x, x.a)).toBeNull();
    await x.a.settle(0);
    expect(list(x.logged(x.a, 'logSensed')[0])).toBe('nichts');
    expect(x.logged(x.a, 'logSensedHidden')).toEqual([]);
    expect(list(x.logged(x.g, 'logSensedHidden')[0])).toContain('Ork');
  });

  it('gibt es 2014 nicht als Göttliche Macht', async () => {
    const x = await setup(PALADIN, { edition: '2014' });
    expect(await sense(x, x.a)).toBe('featureMissing');
  });
});

describe('Verstärkter Zauber mit echten Würfeln', slow, () => {
  it('fragt nach den niedrigsten Würfeln und nimmt die Augen vom Tisch', async () => {
    const x = await setup({
      values: { class: 'Zauberer 5', cha: 14, prof: 3, slotMax3: 2, metamagic1: 'empowered' },
      items: [ability('Zauberpunkte', 5), spell('Feuerball', { level: 3, roll: '8d6' })],
    });
    await x.run(x.g, { type: 'rights.update', rights: { ownDice: true } });
    const made = await x.a.act(
      {
        type: 'spell.cast',
        label: 'Feuerball',
        as: x.held.id,
        targetIds: [x.orc.token],
        ability: 'dex',
        dc: 13,
        half: true,
        damage: '4d6',
        use: { item: 'Feuerball', slot: 3 },
        hand: [1, 2, 5, 6],
      },
      (m) => m.type === 'message' && !!m.item.save,
    );
    const { id } = (made as { item: Message }).item;
    const since = x.a.messages.length;
    const boost = (hand?: number[]) =>
      x.run(x.a, {
        type: 'caster.boost',
        messageId: id,
        boost: 'empower',
        ...(hand ? { hand } : {}),
      });
    expect(await boost()).toBeNull();
    const ask = x.a.messages.slice(since).find((m) => m.type === 'dice.ask');
    expect(ask).toMatchObject({ parts: [{ expression: '2d6' }] });
    expect(latest(x.g).message(id)!.roll!.total).toBe(14);
    expect(await boost([7, 1])).toBe('handDice');
    expect(await boost([6, 4])).toBeNull();
    expect(latest(x.g).message(id)!.roll).toMatchObject({ total: 21, hand: true });
    expect(latest(x.g).char(x.held.id).items[0]!.uses).toBe(4);
  });
});
