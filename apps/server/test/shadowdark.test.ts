import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  turnMembers,
  type Character,
  type ClientMessage,
  type Message,
  type ServerMessage,
  type Token,
} from '@vtt/shared';
import { getOne, toCharacter, toToken } from '../src/repo';
import { Client, createAdventure, joinPlayer, setupGm, startServer, type Server } from './helpers';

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

const messages = (list: ServerMessage[]): Message[] =>
  list.flatMap((m) => (m.type === 'message' ? [m.item] : []));
const errors = (list: ServerMessage[]) => list.flatMap((m) => (m.type === 'error' ? [m.code] : []));
const keys = (list: ServerMessage[]) => messages(list).map((m) => m.i18n?.key);

const spell = (name: string, level: number, roll = '', extra = {}) => ({
  kind: 'ability' as const,
  name,
  qty: 1,
  note: '',
  roll,
  uses: null,
  usesMax: null,
  level,
  ...extra,
});
const SPELLS = [
  spell('Frostpfeil', 1, '1d6'),
  spell('Licht', 1),
  spell('Arkane Haut', 1),
  spell('Zwielichtmantel', 2, '', { concentration: true }),
];

/** Ada (Alex, Magierin, IN 16) neben Bo (Bea, Priester) und einem Kobold der SL. */
async function setup() {
  const gm = await setupGm(srv.base);
  const adv = await createAdventure(gm, true);
  const g = await Client.connect(srv.base, adv.id, gm);
  const join = async (name: string) =>
    Client.connect(srv.base, adv.id, await joinPlayer(srv.base, adv.inviteToken, name));
  const a = await join('Alex');
  const b = await join('Bea');
  open.push(g, a, b);
  const run = async (c: Client, msg: ClientMessage) => {
    const since = [g, a, b].map((x) => x.messages.length);
    c.send(msg);
    await c.settle(0, 0);
    const [gm_, alex, bea] = [g, a, b].map((x, i) => x.messages.slice(since[i]));
    return { gm: gm_!, alex: alex!, bea: bea! };
  };
  const scene = g.state.scenes.find((s) => s.id === g.state.adventure.activeSceneId)!;
  await run(g, { type: 'fog.update', sceneId: scene.id, enabled: false });
  const make = async (
    name: string,
    ownerPlayerId: string | null,
    col: number,
    values: Character['values'],
  ) => {
    const made = await run(g, {
      type: 'character.create',
      name,
      templateId: 'shadowdark',
      ownerPlayerId,
    });
    const { id } = made.gm.flatMap((m) =>
      m.type === 'upsert' && m.kind === 'character' ? [m.item as Character] : [],
    )[0]!;
    await run(g, { type: 'character.update', id, values, items: SPELLS });
    const placed = await run(g, {
      type: 'token.create',
      sceneId: scene.id,
      name,
      assetId: null,
      color: '#aa3333',
      x: (col + 60.5) * scene.gridSize,
      y: 62.5 * scene.gridSize,
      size: 1,
      hidden: false,
      ownerPlayerId,
    });
    const token = placed.gm.flatMap((m) =>
      m.type === 'upsert' && m.kind === 'token' ? [m.item as Token] : [],
    )[0]!.id;
    await run(g, { type: 'token.update', id: token, characterId: id });
    return { id, token };
  };
  const base = { hp: 5, hpMax: 5, int: 16, con: 14, ac: 10 };
  const ada = await make('Ada', a.state.me.playerId!, 2, { ...base, class: 'Magier' });
  const bo = await make('Bo', b.state.me.playerId!, 3, { ...base, class: 'Priester', wis: 12 });
  const npc = await make('Kobold', null, 9, base);
  const sheet = (id: string) => getOne(srv.db, 'characters', toCharacter, id, adv.id)!;
  const token = (id: string) => getOne(srv.db, 'tokens', toToken, id, adv.id)!;
  const lost = (id: string, name: string) => sheet(id).items.find((x) => x.name === name)?.lost;
  const hit = (id: string, delta: number) => run(g, { type: 'token.hpDelta', ids: [id], delta });
  const cast = (c: Client, as: string, item: string, extra = {}) =>
    run(c, { type: 'spell.check', as, item, ...extra });
  return { g, a, b, adv, run, ada, bo, npc, sheet, token, lost, hit, cast };
}

describe('Shadowdark: Zauberprobe', () => {
  it('gelungen: Wirkung folgt sofort, natürliche 20 verdoppelt die Würfel', async () => {
    const t = await setup();
    dice.push(8, 4);
    const [check, effect] = messages((await t.cast(t.a, t.ada.id, 'Frostpfeil')).bea);
    expect(check!.check).toMatchObject({
      dc: 11,
      spell: { name: 'Frostpfeil', tier: 1 },
      targets: [{ name: 'Ada', outcome: 'success', roll: { total: 11 } }],
    });
    expect(effect!.roll!.total).toBe(4);
    dice.push(20, 3, 5);
    const crit = messages((await t.cast(t.a, t.ada.id, 'Frostpfeil')).bea);
    expect(crit[0]!.check!.spell!.crit).toBe(true);
    expect(crit[1]!.roll!.total).toBe(8);
    expect(t.lost(t.ada.id, 'Frostpfeil')).toBeUndefined();
  });

  it('misslungen: gesperrt bis zur langen Rast', async () => {
    const t = await setup();
    dice.push(7);
    expect(messages((await t.cast(t.a, t.ada.id, 'Frostpfeil')).alex)).toHaveLength(1);
    expect(t.lost(t.ada.id, 'Frostpfeil')).toBe('rest');
    expect(errors((await t.cast(t.a, t.ada.id, 'Frostpfeil')).alex)).toEqual(['spellLost']);
    await t.run(t.a, { type: 'character.rest', id: t.ada.id, kind: 'long' });
    expect(t.lost(t.ada.id, 'Frostpfeil')).toBeUndefined();
  });

  it('natürliche 1: Missgeschick bei Magiern, Buße bei Priestern', async () => {
    const t = await setup();
    dice.push(1, 6);
    const [m] = messages((await t.cast(t.a, t.ada.id, 'Frostpfeil')).bea);
    expect(m!.check!.spell).toMatchObject({ lost: 'rest', mishap: { table: 'low', n: 6 } });
    dice.push(1);
    await t.cast(t.b, t.bo.id, 'Frostpfeil');
    expect(t.lost(t.bo.id, 'Frostpfeil')).toBe('penance');
    await t.run(t.b, { type: 'character.rest', id: t.bo.id, kind: 'long' });
    expect(t.lost(t.bo.id, 'Frostpfeil')).toBe('penance');
  });

  it('nur mit eigenem Bogen und vorhandenem Zauber', async () => {
    const t = await setup();
    expect(errors((await t.cast(t.a, t.bo.id, 'Frostpfeil')).alex)).toHaveLength(1);
    expect(errors((await t.cast(t.a, t.ada.id, 'Feuerball')).alex)).toEqual(['notFound']);
    expect(t.lost(t.bo.id, 'Frostpfeil')).toBeUndefined();
  });

  it('Licht, Arkane Haut und Konzentration wirken von selbst', async () => {
    const t = await setup();
    dice.push(15);
    await t.cast(t.a, t.ada.id, 'Licht');
    expect(t.token(t.ada.token).burn).toMatchObject({ source: 'light', lit: true });
    dice.push(15);
    await t.cast(t.a, t.ada.id, 'Arkane Haut');
    expect(t.sheet(t.ada.id).values).toMatchObject({ mageArmor: true, ac: 14 });
    dice.push(15);
    await t.cast(t.a, t.ada.id, 'Zwielichtmantel');
    expect(t.sheet(t.ada.id).conditions).toContain('concentrating');
    // Schaden: neue Zauberprobe gegen SG 12 statt KO-Rettung.
    dice.push(8);
    expect(keys((await t.hit(t.ada.token, -1)).alex)).toContain('logFocusFail');
    expect(t.sheet(t.ada.id).conditions).not.toContain('concentrating');
  });

  it('Glücksmarke rettet eine misslungene Probe', async () => {
    const t = await setup();
    await t.run(t.g, { type: 'character.update', id: t.ada.id, values: { luck: true } });
    dice.push(2);
    const failed = messages((await t.cast(t.a, t.ada.id, 'Frostpfeil')).alex).at(-1)!;
    expect(failed.reroll).toEqual([t.ada.id]);
    dice.push(16, 5);
    const again = messages(
      (await t.run(t.a, { type: 'luck.spend', messageId: failed.id, characterId: t.ada.id })).alex,
    );
    expect(again[0]!.check!.targets[0]!.outcome).toBe('success');
    expect(again[0]!.check!.spell!.lost).toBeUndefined();
    expect(again[1]!.roll!.total).toBe(5);
    expect(t.lost(t.ada.id, 'Frostpfeil')).toBeUndefined();
    expect(t.sheet(t.ada.id).values['luck']).toBe(false);
  });

  it('Schriftrolle: Zauberprobe, zerfällt immer und sperrt nichts', async () => {
    const t = await setup();
    const scroll = (name: string, qty: number, extra = {}) => ({
      ...spell(`Schriftrolle: ${name}`, 0),
      kind: 'item' as const,
      qty,
      spells: [{ name, note: '', level: 2, cost: 1, roll: '', ...extra }],
    });
    const items = [
      ...SPELLS,
      scroll('Glutball', 3, { roll: '1d6' }),
      scroll('Schleier', 1, { concentration: true }),
    ];
    await t.run(t.g, { type: 'character.update', id: t.ada.id, items, values: { luck: true } });
    const qty = (name: string) => t.sheet(t.ada.id).items.find((x) => x.name === name)!.qty;
    dice.push(9, 4);
    const [check, effect] = messages((await t.cast(t.a, t.ada.id, 'Schriftrolle: Glutball')).alex);
    expect(check!.check).toMatchObject({ dc: 12, spell: { scroll: true, tier: 2 } });
    expect(effect!.roll!.total).toBe(4);
    expect(qty('Schriftrolle: Glutball')).toBe(2);

    // Natürliche 1: Missgeschick, aber keine Sperre. Die Glücksmarke holt die Wirkung nach.
    dice.push(1, 6);
    const failed = messages((await t.cast(t.a, t.ada.id, 'Schriftrolle: Glutball')).alex)[0]!;
    expect(failed.check!.spell).toMatchObject({ mishap: { n: 6 }, scroll: true });
    expect(failed.check!.spell!.lost).toBeUndefined();
    dice.push(16, 5);
    const again = messages(
      (await t.run(t.a, { type: 'luck.spend', messageId: failed.id, characterId: t.ada.id })).alex,
    );
    expect(again.at(-1)!.roll!.total).toBe(5);
    expect(qty('Schriftrolle: Glutball')).toBe(1);

    // Konzentration aus der zerfallenen Rolle: Schaden verlangt die Zauberprobe gegen SG 12.
    dice.push(15);
    await t.cast(t.a, t.ada.id, 'Schriftrolle: Schleier');
    expect(t.sheet(t.ada.id).conditions).toContain('concentrating');
    expect(errors((await t.cast(t.a, t.ada.id, 'Schriftrolle: Schleier')).alex)).toEqual([
      'notFound',
    ]);
    dice.push(8);
    expect(keys((await t.hit(t.ada.token, -1)).alex)).toContain('logFocusFail');
  });

  it('NSC: Bogen und Name stehen nicht in der Probe, verdeckt liest nur die SL', async () => {
    const t = await setup();
    dice.push(5);
    const shown = messages((await t.cast(t.g, t.npc.token, 'Frostpfeil')).alex);
    expect(shown[0]!.check!.targets[0]).toMatchObject({ characterId: '', name: '' });
    dice.push(15, 3);
    const secret = await t.cast(t.g, t.npc.token, 'Licht', { hidden: true });
    expect(messages(secret.alex)).toHaveLength(0);
    expect(messages(secret.gm).length).toBeGreaterThan(0);
  });
});

describe('Shadowdark: Zauberprobe, Geheimes', () => {
  it('Licht trifft nur sichtbare Figuren', async () => {
    const t = await setup();
    await t.run(t.g, { type: 'token.update', id: t.npc.token, hidden: true });
    dice.push(15);
    const r = await t.cast(t.a, t.ada.id, 'Licht', { targetId: t.npc.token });
    expect(errors(r.alex)).toEqual(['notFound']);
    expect(t.lost(t.ada.id, 'Licht')).toBeUndefined();
  });

  it('verdeckt gezaubert bleibt auch nach der Glücksmarke verdeckt', async () => {
    const t = await setup();
    await t.run(t.g, {
      type: 'character.update',
      id: t.ada.id,
      values: { ...t.sheet(t.ada.id).values, luck: true },
    });
    dice.push(3);
    const failed = messages((await t.cast(t.a, t.ada.id, 'Frostpfeil', { hidden: true })).alex)[0]!;
    dice.push(15, 4);
    const again = await t.run(t.a, {
      type: 'luck.spend',
      messageId: failed.id,
      characterId: t.ada.id,
    });
    expect(messages(again.gm).some((m) => m.roll?.total === 4 && m.text === 'Frostpfeil')).toBe(
      true,
    );
    expect(messages(again.bea).filter((m) => m.text.includes('Frostpfeil'))).toEqual([]);
  });
});

describe('Shadowdark: Konzentration je Zug', () => {
  type Setup = Awaited<ReturnType<typeof setup>>;
  const FOCUS = 'Zwielichtmantel';
  /** Kampf in der Reihenfolge der Einträge. */
  const fight = (t: Setup, ...who: { id: string; token: string }[]) =>
    t.run(t.g, {
      type: 'combat.add',
      entries: who.map((x, i) => ({
        name: t.sheet(x.id).name,
        tokenId: x.token,
        characterId: x.id,
        hidden: false,
        initiative: 20 - i,
      })),
    });
  const next = (t: Setup, c = t.g) => t.run(c, { type: 'combat.next' });
  /** Kampfstand der SL. */
  const combatOf = (t: Setup) => t.g.messages.findLast((m) => m.type === 'combat')!.state;
  const focused = (t: Setup, id: string) => t.sheet(id).conditions.includes('concentrating');

  it('Probe nur zu Beginn des eigenen Zugs; Fehlschlag beendet, sperrt aber nicht', async () => {
    const t = await setup();
    await fight(t, t.ada, t.bo);
    await t.run(t.g, { type: 'combat.start' });
    dice.push(15);
    await t.cast(t.a, t.ada.id, FOCUS);
    expect(keys((await next(t)).bea)).not.toContain('logFocusOk');
    dice.push(9);
    const ok = (await next(t)).bea;
    expect(messages(ok).find((m) => m.i18n?.key === 'logFocusOk')).toMatchObject({
      i18n: { params: { name: 'Ada', dc: 12 } },
      roll: { total: 12 },
    });
    expect(focused(t, t.ada.id)).toBe(true);
    await next(t);
    dice.push(8);
    expect(keys((await next(t)).bea)).toEqual(
      expect.arrayContaining(['logFocusFail', 'logConcBroken']),
    );
    expect(focused(t, t.ada.id)).toBe(false);
    expect(t.lost(t.ada.id, FOCUS)).toBeUndefined();
    await next(t);
    expect(keys((await next(t)).bea)).not.toContain('logFocusFail');
  });

  it('auch der erste Zug des Kampfs zählt', async () => {
    const t = await setup();
    dice.push(15);
    await t.cast(t.a, t.ada.id, FOCUS);
    await fight(t, t.ada, t.bo);
    dice.push(9);
    const started = await t.run(t.g, { type: 'combat.start' });
    expect(keys(started.alex)).toContain('logFocusOk');
  });

  it('Gruppe aus zwei Figuren desselben Bogens: eine Probe', async () => {
    const t = await setup();
    dice.push(15);
    await t.cast(t.g, t.npc.token, FOCUS);
    await t.run(t.g, { type: 'combat.settings', groupNpcs: true });
    await fight(t, t.npc, t.npc, t.bo);
    dice.push(19, 19);
    const started = await t.run(t.g, { type: 'combat.start' });
    expect(turnMembers(combatOf(t)).length).toBe(2);
    expect(keys(started.gm).filter((k) => k === 'logFocusOk')).toHaveLength(1);
  });

  it('Glücksmarke hält den Zauber doch', async () => {
    const t = await setup();
    await t.run(t.g, { type: 'character.update', id: t.ada.id, values: { luck: true } });
    dice.push(15);
    await t.cast(t.a, t.ada.id, FOCUS);
    await fight(t, t.ada, t.bo);
    dice.push(2);
    const started = await t.run(t.g, { type: 'combat.start' });
    expect(focused(t, t.ada.id)).toBe(false);
    const failed = messages(started.alex).findLast((m) => m.reroll)!;
    dice.push(18);
    await t.run(t.a, { type: 'luck.spend', messageId: failed.id, characterId: t.ada.id });
    expect(focused(t, t.ada.id)).toBe(true);
  });

  it('verdeckter Wirker: Wer den Zug davor beendet, liest nichts mit', async () => {
    const t = await setup();
    await t.run(t.g, { type: 'token.update', id: t.npc.token, hidden: true });
    dice.push(15);
    await t.cast(t.g, t.npc.token, FOCUS);
    await fight(t, t.ada, t.npc);
    await t.run(t.g, { type: 'combat.start' });
    dice.push(2);
    const r = await next(t, t.a);
    expect(keys(r.gm)).toEqual(expect.arrayContaining(['logFocusFail', 'logConcBroken']));
    expect(messages(r.alex)).toEqual([]);
    expect(messages(r.bea)).toEqual([]);
  });

  it('nur im Kampf verdeckter NSC und gelöschte Figur', async () => {
    const t = await setup();
    for (const [c, x] of [
      [t.g, t.npc],
      [t.b, t.bo],
    ] as const) {
      dice.push(15);
      await t.cast(c, x.id, FOCUS);
    }
    await fight(t, t.ada, t.npc, t.bo);
    const npc = combatOf(t).combatants.find((c) => c.characterId === t.npc.id)!;
    await t.run(t.g, { type: 'combat.update', id: npc.id, hidden: true });
    await t.run(t.g, { type: 'combat.start' });
    dice.push(2);
    const hidden = await next(t, t.a);
    expect(keys(hidden.gm)).toEqual(expect.arrayContaining(['logFocusFail', 'logConcBroken']));
    expect(messages(hidden.alex)).toEqual([]);
    await t.run(t.g, { type: 'token.delete', id: t.bo.token });
    dice.push(18);
    expect(keys((await next(t)).bea)).toContain('logFocusOk');
  });

  it('verdeckt gewirkter Zauber eines sichtbaren NSC verrät seinen SG nicht', async () => {
    const t = await setup();
    dice.push(15);
    await t.cast(t.g, t.npc.token, FOCUS, { hidden: true });
    await fight(t, t.ada, t.npc);
    await t.run(t.g, { type: 'combat.start' });
    dice.push(18);
    const r = await next(t, t.a);
    expect(keys(r.gm)).toContain('logFocusOk');
    expect(messages(r.alex)).toEqual([]);
  });
});

describe('Shadowdark: Heilung von Hand', () => {
  it('am Bogen und an der Figur weckt sofort, auch wer stabil liegt', async () => {
    const t = await setup();
    await t.hit(t.ada.token, -5);
    dice.push(2);
    await t.run(t.a, { type: 'death.save', as: t.ada.id });
    await t.run(t.a, { type: 'character.update', id: t.ada.id, values: { hp: 2 } });
    expect(t.token(t.ada.token)).toMatchObject({ hp: 2, conditions: [] });
    expect(t.sheet(t.ada.id).values['deathTimer']).toBe('');
    await t.hit(t.ada.token, -2);
    dice.push(12);
    await t.run(t.b, { type: 'death.stabilize', as: t.bo.id, targetId: t.ada.token });
    expect(t.token(t.ada.token).conditions).toEqual(['unconscious']);
    await t.run(t.g, { type: 'token.update', id: t.ada.token, hp: 3 });
    expect(t.sheet(t.ada.id)).toMatchObject({ conditions: [], values: { hp: 3 } });
  });

  it('zurückgenommen liegt die Figur wieder im Sterben', async () => {
    const t = await setup();
    await t.hit(t.ada.token, -5);
    const healed = await t.run(t.g, { type: 'token.update', id: t.ada.token, hp: 3 });
    await t.run(t.g, {
      type: 'hp.undo',
      messageId: messages(healed.gm).find((m) => m.hp)!.id,
    });
    expect(t.token(t.ada.token)).toMatchObject({ hp: 0 });
    expect(t.sheet(t.ada.id).conditions).toEqual(expect.arrayContaining(['unconscious', 'dying']));
  });

  it('Tote bleiben tot, andere Änderungen wecken niemanden', async () => {
    const t = await setup();
    await t.run(t.g, { type: 'token.update', id: t.npc.token, conditions: ['dying'] });
    await t.run(t.g, { type: 'token.update', id: t.npc.token, hp: 4 });
    expect(t.token(t.npc.token).conditions).toEqual(['dying']);
    await t.hit(t.ada.token, -5);
    await t.run(t.g, {
      type: 'token.update',
      id: t.ada.token,
      conditions: ['unconscious', 'dead'],
    });
    await t.run(t.g, { type: 'token.update', id: t.ada.token, hp: 3 });
    expect(t.token(t.ada.token).conditions).toContain('dead');
  });
});

describe('Shadowdark: Sterbeuhr', () => {
  it('fällt, würfelt die Uhr, läuft ab und stirbt', async () => {
    const t = await setup();
    expect(keys((await t.hit(t.ada.token, -5)).bea)).toContain('sdDying');
    expect(t.token(t.ada.token).conditions).toEqual(
      expect.arrayContaining(['unconscious', 'dying']),
    );
    const pass = () => t.run(t.a, { type: 'death.save', as: t.ada.id });
    dice.push(1);
    await pass();
    expect(t.sheet(t.ada.id).values['deathTimer']).toBe(3);
    dice.push(10);
    await pass();
    expect(t.sheet(t.ada.id).values['deathTimer']).toBe(2);
    // Treffer am Boden kostet eine Runde.
    await t.hit(t.ada.token, -1);
    dice.push(10);
    expect(keys((await pass()).bea)).toEqual(['sdDeathDead']);
    expect(t.sheet(t.ada.id).conditions).toEqual(expect.arrayContaining(['dead']));
    expect(t.sheet(t.ada.id).conditions).not.toContain('dying');
    expect(errors((await pass()).alex)).toEqual(['notDying']);
  });

  it('Glücksmarke: eine natürliche 20 rettet, auch wenn die Uhr gerade ablief', async () => {
    const t = await setup();
    const luck = () =>
      t.run(t.g, { type: 'character.update', id: t.ada.id, values: { luck: true } });
    const pass = () => t.run(t.a, { type: 'death.save', as: t.ada.id });
    const spend = async (list: ServerMessage[]) => {
      const m = messages(list).findLast((x) => x.reroll)!;
      return (await t.run(t.a, { type: 'luck.spend', messageId: m.id, characterId: t.ada.id }))
        .alex;
    };
    await luck();
    await t.hit(t.ada.token, -5);
    dice.push(1);
    expect(messages((await pass()).alex).some((m) => m.reroll)).toBe(false);
    dice.push(10);
    const tick = (await pass()).alex;
    dice.push(5);
    expect(keys(await spend(tick))).toEqual(['sdDeathTick']);
    expect(t.sheet(t.ada.id).values).toMatchObject({ luck: false, deathTimer: 2 });
    await t.hit(t.ada.token, -1);
    await luck();
    dice.push(10);
    const dead = (await pass()).alex;
    expect(t.sheet(t.ada.id).conditions).toContain('dead');
    dice.push(20);
    expect(keys(await spend(dead))).toEqual(['sdDeathRise']);
    expect(t.token(t.ada.token)).toMatchObject({ hp: 1, conditions: [] });
  });

  it('natürliche 20 und Heilung wecken auf', async () => {
    const t = await setup();
    const pass = () => t.run(t.a, { type: 'death.save', as: t.ada.id });
    await t.hit(t.ada.token, -5);
    dice.push(2, 20);
    await pass();
    await pass();
    expect(t.token(t.ada.token)).toMatchObject({ hp: 1, conditions: [] });
    await t.hit(t.ada.token, -3);
    await t.hit(t.ada.token, 2);
    expect(t.token(t.ada.token).conditions).toEqual([]);
  });

  it('zurückgenommener Schaden weckt auch nach gewürfelter Uhr auf', async () => {
    const t = await setup();
    const hit = messages((await t.hit(t.ada.token, -5)).gm).find((m) => m.hp)!;
    dice.push(2);
    await t.run(t.a, { type: 'death.save', as: t.ada.id });
    await t.run(t.g, { type: 'hp.undo', messageId: hit.id });
    expect(t.token(t.ada.token)).toMatchObject({ hp: 5, conditions: [] });
    expect(t.sheet(t.ada.id).values['deathTimer'] ?? '').toBe('');
  });

  it('Rücknahme: stabil bleibt stabil, nach dem Tod wieder lebendig', async () => {
    const t = await setup();
    const undo = (list: ServerMessage[]) =>
      t.run(t.g, { type: 'hp.undo', messageId: messages(list).find((m) => m.hp)!.id });
    const fall = await t.hit(t.ada.token, -5);
    dice.push(12);
    await t.run(t.b, { type: 'death.stabilize', as: t.bo.id, targetId: t.ada.token });
    await undo((await t.hit(t.ada.token, 3)).gm);
    expect(t.token(t.ada.token)).toMatchObject({ hp: 0, conditions: ['unconscious'] });
    await undo(fall.gm);

    const deadly = await t.hit(t.ada.token, -5);
    dice.push(1, 5, 5, 5);
    for (let i = 0; i < 4; i++) await t.run(t.a, { type: 'death.save', as: t.ada.id });
    expect(t.sheet(t.ada.id).conditions).toContain('dead');
    await undo(deadly.gm);
    expect(t.token(t.ada.token)).toMatchObject({ hp: 5, conditions: [] });
  });

  it('Verborgene Sterbende verraten sich nicht', async () => {
    const t = await setup();
    await t.hit(t.ada.token, -5);
    const scene = t.token(t.ada.token).sceneId;
    await t.run(t.g, { type: 'fog.update', sceneId: scene, enabled: true });
    const aid = await t.run(t.b, {
      type: 'death.stabilize',
      as: t.bo.id,
      targetId: t.npc.token,
    });
    expect(errors(aid.bea)).toEqual(['notFound']);
  });

  it('NSC mit laufender Uhr werden im Kampf nicht übersprungen', async () => {
    const t = await setup();
    await t.run(t.g, {
      type: 'combat.add',
      entries: [t.bo, t.npc].map((x) => ({
        name: 'X',
        tokenId: x.token,
        characterId: x.id,
        hidden: false,
      })),
    });
    await t.run(t.g, { type: 'combat.start' });
    await t.hit(t.npc.token, -5);
    await t.run(t.g, { type: 'token.update', id: t.npc.token, conditions: ['dying'] });
    dice.push(3);
    const first = await t.run(t.g, { type: 'combat.next' });
    const second = await t.run(t.g, { type: 'combat.next' });
    expect([...keys(first.gm), ...keys(second.gm)]).toContain('sdDeathTimer');
    expect([...keys(first.bea), ...keys(second.bea)]).not.toContain('sdDeathTimer');
  });

  it('im Kampf läuft sie am Zugende', async () => {
    const t = await setup();
    await t.run(t.g, {
      type: 'combat.add',
      entries: [{ name: 'Ada', tokenId: t.ada.token, characterId: t.ada.id, hidden: false }],
    });
    await t.run(t.g, { type: 'combat.start' });
    await t.hit(t.ada.token, -5);
    expect(errors((await t.run(t.a, { type: 'death.save', as: t.ada.id })).alex)).toEqual([
      'deathTimerAuto',
    ]);
    dice.push(3);
    expect(keys((await t.run(t.g, { type: 'combat.next' })).bea)).toContain('sdDeathTimer');
    dice.push(9);
    expect(keys((await t.run(t.g, { type: 'combat.next' })).bea)).toContain('sdDeathTick');
    expect(t.sheet(t.ada.id).values['deathTimer']).toBe(4);
  });

  it('stabilisieren: daneben, IN SG 15, danach bewusstlos ohne Uhr', async () => {
    const t = await setup();
    const aid = (c: Client, as: string, targetId = t.ada.token) =>
      t.run(c, { type: 'death.stabilize', as, targetId });
    expect(errors((await aid(t.b, t.bo.id)).bea)).toEqual(['notDying']);
    await t.hit(t.ada.token, -5);
    expect(errors((await aid(t.a, t.ada.id)).alex)).toEqual(['forbidden']);
    dice.push(5);
    const failed = messages((await aid(t.b, t.bo.id)).alex)[0]!;
    expect(failed.check).toMatchObject({ aid: 'Ada', dc: 15, targets: [{ outcome: 'fail' }] });
    dice.push(12);
    await aid(t.b, t.bo.id);
    expect(t.token(t.ada.token).conditions).toEqual(['unconscious']);
    // Weiterer Treffer: wieder im Sterben.
    await t.hit(t.ada.token, -1);
    expect(t.token(t.ada.token).conditions).toContain('dying');
    const { x } = t.token(t.bo.token);
    await t.run(t.g, { type: 'token.move', id: t.bo.token, x: x + 500, y: 2000 });
    expect(errors((await aid(t.b, t.bo.id)).bea)).toEqual(['outOfReach']);
  });

  it('NSC sterben nicht nach Uhr', async () => {
    const t = await setup();
    await t.hit(t.npc.token, -5);
    expect(t.token(t.npc.token).conditions).toEqual([]);
  });
});
