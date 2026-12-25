import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Message, SaveResult } from '@vtt/shared';
import { startServer, type Client, type Server } from './helpers';
import { ability, heroFight, latest } from './heroFight';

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

type Opts = NonNullable<Parameters<typeof heroFight>[3]>;
type Hero = Parameters<typeof heroFight>[2];
const setup = (opts: Opts = {}, hero: Hero = { values: {}, items: [] }) =>
  heroFight(srv, open, hero, opts);
type Table = Awaited<ReturnType<typeof setup>>;

const posted = (c: Client): Message[] =>
  c.messages.flatMap((m) => (m.type === 'message' ? [m.item] : []));
const logs = (c: Client, key: string) => posted(c).filter((m) => m.i18n?.key === key);
const lastSave = (c: Client): SaveResult =>
  posted(c)
    .filter((m) => m.save)
    .at(-1)!.save!;
const hp = (x: Table, id: string) => latest(x.g).token(id).hp;
const conditions = (x: Table, id: string) => latest(x.g).token(id).conditions;

/** Zauber bzw. Fähigkeit wirken und für alle Ziele würfeln. */
async function cast(
  x: Table,
  label: string,
  target: { token: string },
  extra: object = {},
  roller: Client = x.g,
): Promise<SaveResult> {
  const code = await x.run(x.g, {
    type: 'spell.cast',
    label,
    as: null,
    ability: 'wis',
    dc: 15,
    half: false,
    targetIds: [target.token],
    ...extra,
  } as never);
  expect(code).toBeNull();
  const id = posted(x.g)
    .filter((m) => m.save)
    .at(-1)!.id;
  expect(
    await x.run(roller, { type: 'save.roll', messageId: id, tokenIds: [target.token] }),
  ).toBeNull();
  return lastSave(x.g);
}
const hurt = (x: Table, target: { token: string }, amount: number, damageType = 'slashing') =>
  x.run(x.g, {
    type: 'token.hpDelta',
    ids: [target.token],
    delta: -amount,
    damageType,
  } as never);
const d20s = (m: SaveResult) => {
  const term = m.targets[0]!.roll!.terms[0]!;
  return term.type === 'dice' ? term.rolls.length : 0;
};

describe('Merkmale, die von selbst zählen', { timeout: 30_000 }, () => {
  it('Magieresistenz: Vorteil gegen Zauber, nicht gegen Odem; den Grund sieht nur die SL', async () => {
    const x = await setup({ foe: { features: 'Magieresistenz: Vorteil gegen Zauber.' } });
    const spell = await cast(x, 'Person festhalten', x.orc);
    expect(spell.magic).toBe(true);
    expect(d20s(spell)).toBe(2);
    expect(spell.targets[0]!.roll!.traits).toEqual([{ key: 'magicResistance', secret: true }]);
    expect(lastSave(x.a).targets[0]!.roll).toBeNull();
    const breath = await cast(x, 'Säureodem', x.orc);
    expect(breath.magic).toBeUndefined();
    expect(d20s(breath)).toBe(1);
    // Offener Wurf der SL vom Bogen: Spieler sehen ihn ohne Grund.
    await x.run(x.g, {
      type: 'character.update',
      id: x.orc.id,
      values: { hp: 30, hpMax: 40, features: 'Glückspilz' },
    } as never);
    dice.push(1, 12);
    await x.run(x.g, {
      type: 'dice.roll',
      expression: 'd20',
      as: x.orc.id,
      rollKind: 'save',
      field: 'saveDex',
    } as never);
    expect(posted(x.g).at(-1)!.roll).toMatchObject({
      total: 12,
      traits: [{ key: 'halflingLuck', secret: true }],
    });
    await x.a.settle(0);
    expect(posted(x.a).at(-1)!.roll!.total).toBe(12);
    expect(posted(x.a).at(-1)!.roll!.traits).toBeUndefined();
  });

  it('Entrinnen: kein Schaden bei Erfolg, halber bei Misserfolg; der Held nennt es offen', async () => {
    const x = await setup({}, { values: { class: 'Schurke 7', saveDex: 3 }, items: [] });
    const fire = { ability: 'dex', half: true, damage: '4d6', damageType: 'fire' };
    dice.push(6, 6, 6, 6, 1);
    const save = await cast(x, 'Feuerball', x.held, fire, x.a);
    expect(save.targets[0]).toMatchObject({ outcome: 'fail', evasion: 'open' });
    expect(lastSave(x.b).targets[0]!.evasion).toBe('open');
    const plain = await cast(x, 'Feuerball', x.orc, fire);
    expect(plain.targets[0]!.evasion).toBeUndefined();
  });

  it('Entrinnen eines Gegners bleibt bei der SL; Vorteil und Nachteil heben sich ganz auf', async () => {
    const x = await setup(
      { foe: { features: 'Entrinnen: …' } },
      { values: { class: 'Barbar 5', exhaustion: 3 }, items: [] },
    );
    const fire = { ability: 'dex', half: true, damage: '4d6', damageType: 'fire' };
    const save = await cast(x, 'Feuerball', x.orc, fire);
    expect(save.targets[0]!.evasion).toBe('secret');
    await x.a.settle(0);
    expect(lastSave(x.a).targets[0]!.evasion).toBeUndefined();
    // Vorteil von Hand gegen Erschöpfung: Gefahrengespür kommt nicht noch obendrauf.
    await x.run(x.g, {
      type: 'dice.roll',
      expression: '2d20kh1',
      as: x.held.id,
      rollKind: 'save',
      field: 'saveDex',
    } as never);
    const term = posted(x.g).at(-1)!.roll!.terms[0]!;
    expect(term.type === 'dice' && term.rolls).toHaveLength(1);
  });

  it('Rudeltaktik: Vorteil mit Verbündetem am Ziel, Spieler lesen keinen Grund', async () => {
    const x = await setup({ foe: { features: 'Rudeltaktik: …' }, friendCell: 1 });
    const alone = await x.attack(x.g, x.orc, x.held);
    expect(alone.attack!.advantage).toBeUndefined();
    // Der Freund wechselt die Seite: Jetzt steht ein Verbündeter des Orks am Helden.
    await x.run(x.g, { type: 'token.update', id: x.friend.token, ownerPlayerId: null } as never);
    await x.run(x.g, {
      type: 'character.update',
      id: x.friend.id,
      ownerPlayerId: null,
    } as never);
    const pack = await x.attack(x.g, x.orc, x.held);
    expect(pack.attack!.advantage).toEqual({
      mode: 'advantage',
      sources: [{ reason: 'packTactics', effect: 'advantage', secret: true }],
    });
    await x.a.settle(0);
    expect(latest(x.a).message(pack.id)!.attack!.advantage).toBeUndefined();
  });

  it('Sonnenlicht: Nachteil auf Angriffe in Außenszenen am Tag', async () => {
    const x = await setup({ foe: { features: 'Empfindlich gegen Sonnenlicht' } });
    const sceneId = latest(x.g).token(x.orc.token).sceneId;
    const indoors = await x.attack(x.g, x.orc, x.held);
    expect(indoors.attack!.advantage).toBeUndefined();
    expect(await x.run(x.g, { type: 'time.set', seconds: 12 * 3600 } as never)).toBeNull();
    await x.run(x.g, { type: 'scene.update', id: sceneId, daylight: true } as never);
    const outside = await x.attack(x.g, x.orc, x.held);
    expect(outside.attack!.advantage).toMatchObject({
      mode: 'disadvantage',
      sources: [{ reason: 'sunlight', secret: true }],
    });
    await x.run(x.g, { type: 'scene.update', id: sceneId, weather: 'rain' } as never);
    const clouded = await x.attack(x.g, x.orc, x.held);
    expect(clouded.attack!.advantage).toBeUndefined();
  });

  it('Durchhaltevermögen: einmal je Rast 1 TP; Rücknahme gibt die Nutzung zurück', async () => {
    const x = await setup({}, { values: { hp: 10 }, items: [ability('Durchhaltevermögen', 1)] });
    await hurt(x, x.held, 15);
    expect(hp(x, x.held.token)).toBe(1);
    expect(latest(x.g).char(x.held.id).items[0]!.uses).toBe(0);
    expect(logs(x.b, 'logRelentless')).toHaveLength(1);
    const entry = posted(x.g)
      .filter((m) => m.hp)
      .at(-1)!;
    await x.run(x.g, { type: 'hp.undo', messageId: entry.id });
    expect(hp(x, x.held.token)).toBe(10);
    expect(latest(x.g).char(x.held.id).items[0]!.uses).toBe(1);
    await hurt(x, x.held, 15);
    await hurt(x, x.held, 15);
    expect(hp(x, x.held.token)).toBe(0);
    expect(conditions(x, x.held.token)).toContain('unconscious');
  });

  it('Untote Zähigkeit: KO-Rettung gegen 5 + Schaden, nicht gegen gleißend', async () => {
    const x = await setup({ foe: { hp: 5, con: 16, features: 'Untote Zähigkeit: …' } });
    dice.push(12);
    await hurt(x, x.orc, 10);
    expect(hp(x, x.orc.token)).toBe(1);
    expect(logs(x.g, 'logFortitudeOk')[0]).toMatchObject({ hidden: true, roll: { total: 15 } });
    await x.a.settle(0);
    expect(logs(x.a, 'logFortitudeOk')).toEqual([]);
    dice.push(2);
    await hurt(x, x.orc, 10);
    expect(hp(x, x.orc.token)).toBe(0);
    expect(logs(x.g, 'logFortitudeFail')).toHaveLength(1);
    await x.run(x.g, { type: 'token.hpDelta', ids: [x.orc.token], delta: 1 });
    // Schon bei 1 TP: Der Treffer steht trotzdem im Protokoll.
    const before = posted(x.g).filter((m) => m.hp).length;
    dice.push(20);
    await hurt(x, x.orc, 5);
    expect(hp(x, x.orc.token)).toBe(1);
    expect(posted(x.g).filter((m) => m.hp)).toHaveLength(before + 1);
    await hurt(x, x.orc, 5, 'radiant');
    expect(hp(x, x.orc.token)).toBe(0);
    expect(logs(x.g, 'logFortitudeFail')).toHaveLength(1);
  });

  it('Troll: regeneriert auch von 0 TP; nach Feuer setzt es aus, dann stirbt er', async () => {
    const x = await setup({
      foe: {
        hp: 10,
        features:
          'Regeneration: Erhält zu Beginn seines Zuges 10 TP, außer er hat seit seinem letzten Zug Säure- oder Feuerschaden erlitten.',
      },
    });
    const foe = (c: Client) => latest(c).combat.combatants.find((o) => o.name === 'Ork')!;
    const round = async () => {
      // Freund, Held, dann wieder der Ork.
      for (let i = 0; i < 3; i++) await x.next();
    };
    await hurt(x, x.orc, 10);
    expect(hp(x, x.orc.token)).toBe(0);
    await x.next();
    expect(hp(x, x.orc.token)).toBe(10);
    expect(logs(x.a, 'logRegen')).toEqual([]);
    await hurt(x, x.orc, 1, 'fire');
    expect(foe(x.g).regenStop).toBe(true);
    await x.a.settle(0);
    expect(foe(x.a).regenStop).toBeUndefined();
    await round();
    expect(hp(x, x.orc.token)).toBe(9);
    expect(foe(x.g).regenStop).toBeUndefined();
    await hurt(x, x.orc, 20, 'acid');
    await round();
    expect(hp(x, x.orc.token)).toBe(0);
    expect(conditions(x, x.orc.token)).toContain('dead');
  });
});
