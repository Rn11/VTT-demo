import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AttackResult, Message } from '@vtt/shared';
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
const fighter = (...names: string[]): Hero => ({
  values: { class: 'Kämpfer 5', prof: 3 },
  items: names.map((n) => weapon(n)),
});
const missed = (m: Message) => m.attack!.targets[0]!.outcome === 'miss';
const foe = (x: Table) => latest(x.g).combat.combatants.find((c) => c.name === 'Ork')!;
const kinds = (c: { marks?: { kind: string }[] | undefined }) => (c.marks ?? []).map((m) => m.kind);
const attackOf = (c: Client, id: string): AttackResult => latest(c).message(id)!.attack!;
const master = (
  x: Table,
  c: Client,
  messageId: string,
  effect: 'topple' | 'push' | 'cleave' | 'forceful',
  targetId?: string,
) => x.run(c, { type: 'feature.mastery', messageId, effect, ...(targetId ? { targetId } : {}) });

describe('Waffenbeherrschung 2024', { timeout: 30_000 }, () => {
  it('Umstoßen: Rettungswurf auf Konstitution, einmal je Treffer; Mitspieler sehen nichts', async () => {
    const x = await setup(fighter('Streitaxt'));
    const hit = await x.attack(x.g, x.held, x.orc, { label: 'Streitaxt' });
    await x.a.settle(0);
    expect(attackOf(x.a, hit.id).features).toMatchObject({
      mastery: 'topple',
      effects: ['topple'],
      dc: 14,
    });
    expect(attackOf(x.b, hit.id).features).toBeUndefined();
    expect(await master(x, x.b, hit.id, 'topple')).toBe('forbidden');
    expect(await master(x, x.a, hit.id, 'push')).toBe('featureGone');
    expect(await master(x, x.a, hit.id, 'topple')).toBeNull();
    const save = x.g.messages.flatMap((m) =>
      m.type === 'message' && m.item.save ? [m.item.save] : [],
    )[0]!;
    expect(save).toMatchObject({ ability: 'con', dc: 14, condition: 'prone' });
    expect(save.targets.map((t) => t.tokenId)).toEqual([x.orc.token]);
    expect(await master(x, x.a, hit.id, 'topple')).toBe('featureGone');
  });

  it('2014 gibt es keine Beherrschung', async () => {
    const x = await setup(fighter('Streitaxt'), { edition: '2014' });
    const hit = await x.attack(x.g, x.held, x.orc, { label: 'Streitaxt' });
    expect(attackOf(x.g, hit.id).features).toBeUndefined();
  });

  it('Stoßen: 3 m weg, zu große Ziele nicht', async () => {
    const x = await setup(fighter('Kriegshammer'));
    const before = latest(x.g).token(x.orc.token);
    const hit = await x.attack(x.g, x.held, x.orc, { label: 'Kriegshammer' });
    expect(await master(x, x.a, hit.id, 'push')).toBeNull();
    const after = latest(x.g).token(x.orc.token);
    const cell = x.g.state.scenes[0]!.gridSize;
    expect(after.x - before.x).toBe(2 * cell);
    expect(after.y).toBe(before.y);
    await x.run(x.g, { type: 'token.update', id: x.orc.token, size: 3 });
    const huge = await x.attack(x.g, x.held, x.orc, { label: 'Kriegshammer' });
    expect(attackOf(x.g, huge.id).features?.effects).toBeUndefined();
  });

  it('Streifen: Fehlschlag macht Schaden, Treffer nicht', async () => {
    const x = await setup(fighter('Glefe'));
    const miss = await x.attack(
      x.g,
      x.held,
      x.orc,
      { label: 'Glefe', expression: 'd20-10' },
      missed,
    );
    expect(attackOf(x.g, miss.id)).toMatchObject({
      damage: null,
      graze: { amount: 3, damageType: 'slashing' },
    });
    const hit = await x.attack(x.g, x.held, x.orc, { label: 'Glefe' });
    expect(attackOf(x.g, hit.id).graze).toBeUndefined();
  });

  it('Auslaugen: nächster Angriff des Ziels mit Nachteil, dann vorbei', async () => {
    const x = await setup(fighter('Langschwert'));
    await x.attack(x.g, x.held, x.orc, { label: 'Langschwert' });
    expect(foe(x).marks).toMatchObject([{ kind: 'sap' }]);
    await x.a.settle(0);
    // Spieler sehen nur die Art der Marke.
    expect(latest(x.a).combat.combatants.find((c) => c.name === 'Ork')!.marks).toEqual([
      { kind: 'sap' },
    ]);
    const back = await x.attack(x.g, x.orc, x.held, {}, () => true);
    expect(attackOf(x.g, back.id).advantage).toMatchObject({
      mode: 'disadvantage',
      sources: [{ reason: 'sapped' }],
    });
    expect(kinds(foe(x))).toEqual([]);
  });

  it('Auslaugen endet mit dem nächsten eigenen Zug', async () => {
    const x = await setup(fighter('Langschwert'));
    await x.attack(x.g, x.held, x.orc, { label: 'Langschwert' });
    await x.next();
    await x.next();
    expect(kinds(foe(x))).toEqual(['sap']);
    await x.next();
    expect(kinds(foe(x))).toEqual([]);
  });

  it('Plagen: eigener nächster Angriff mit Vorteil, hält bis zum Ende des nächsten Zugs', async () => {
    const x = await setup(fighter('Rapier'));
    await x.attack(x.g, x.held, x.orc, { label: 'Rapier' });
    await x.next();
    await x.next();
    await x.next();
    expect(kinds(foe(x))).toEqual(['vex']);
    const other = await x.attack(x.g, x.friend, x.orc, {}, () => true);
    expect(attackOf(x.g, other.id).advantage).toBeUndefined();
    const again = await x.attack(
      x.g,
      x.held,
      x.orc,
      { label: 'Rapier', expression: 'd20-10' },
      () => true,
    );
    expect(attackOf(x.g, again.id).advantage?.sources).toMatchObject([{ reason: 'vexed' }]);
  });

  it('Verlangsamen: 3 m weniger, mehrere Treffer zählen nicht doppelt', async () => {
    const x = await setup(fighter('Knüppel'), { foe: { speed: 9 } });
    await x.attack(x.g, x.held, x.orc, { label: 'Knüppel' });
    await x.attack(x.g, x.held, x.orc, { label: 'Knüppel' });
    expect(kinds(foe(x))).toEqual(['slow']);
  });

  it('Spalten: zweites Ziel daneben, ohne Modifikator, einmal je Zug', async () => {
    const x = await setup(
      { values: { class: 'Kämpfer 5' }, items: [weapon('Hellebarde', 'Nahkampf, 3 m')] },
      { friendCell: 4 },
    );
    const hit = await x.attack(x.g, x.held, x.orc, { label: 'Hellebarde' });
    expect(await master(x, x.a, hit.id, 'cleave')).toBe('cleaveTarget');
    expect(await master(x, x.a, hit.id, 'cleave', x.orc.token)).toBe('cleaveTarget');
    const from = x.g.messages.length;
    expect(await master(x, x.a, hit.id, 'cleave', x.friend.token)).toBeNull();
    await x.g.settle(from);
    const second = x.g.messages
      .slice(from)
      .flatMap((m) => (m.type === 'message' && m.item.attack ? [m.item.attack] : []))
      .find((a) => a.targets[0]!.tokenId === x.friend.token)!;
    expect(second.features?.effects ?? []).not.toContain('cleave');
    if (second.damage && !second.crit) expect(second.damage.expression).toBe('1d8');
    expect(x.me().cleaved).toBe(true);
    const more = await x.attack(x.g, x.held, x.orc, { label: 'Hellebarde' });
    expect(await master(x, x.a, more.id, 'cleave', x.friend.token)).toBe('cleaveUsed');
  });

  it('Unsichtbares Ziel: weder Stoßen noch Spalten verraten es', async () => {
    const x = await setup(
      { values: { class: 'Kämpfer 5' }, items: [weapon('Hellebarde', 'Nahkampf, 3 m')] },
      { friendCell: 4 },
    );
    const hit = await x.attack(x.g, x.held, x.orc, { label: 'Hellebarde' });
    await x.run(x.g, {
      type: 'token.update',
      id: x.friend.token,
      hidden: true,
      ownerPlayerId: null,
    });
    const hidden = await master(x, x.a, hit.id, 'cleave', x.friend.token);
    expect(hidden).toBe(await master(x, x.a, hit.id, 'cleave', 'gibtsnicht'));
    await x.run(x.g, { type: 'token.update', id: x.orc.token, hidden: true });
    expect(await master(x, x.a, hit.id, 'cleave', x.friend.token)).not.toBeNull();
    expect(x.me().cleaved).toBeUndefined();
  });

  it('Gleichartige NSC mit einem Bogen: die Marke trifft nur den Getroffenen', async () => {
    const x = await setup(fighter('Langschwert'));
    const cell = x.g.state.scenes[0]!.gridSize;
    const orc = latest(x.g).token(x.orc.token);
    const made = await x.g.act(
      {
        type: 'token.create',
        sceneId: orc.sceneId,
        name: 'Ork 2',
        assetId: null,
        color: '#aa3333',
        x: orc.x - cell,
        y: orc.y + cell,
        size: 1,
        hidden: false,
        ownerPlayerId: null,
      },
      (m) => m.type === 'upsert' && m.kind === 'token' && m.item.name === 'Ork 2',
    );
    const twin = (made as { item: { id: string } }).item.id;
    await x.run(x.g, { type: 'token.update', id: twin, characterId: x.orc.id });
    const entry = { name: 'Ork 2', tokenId: twin, characterId: x.orc.id, hidden: false };
    await x.run(x.g, { type: 'combat.add', entries: [{ ...entry, initiative: 8 }] });
    await x.attack(x.g, x.held, { id: x.orc.id, token: twin }, { label: 'Langschwert' });
    const second = () => latest(x.g).combat.combatants.find((c) => c.name === 'Ork 2')!;
    expect([kinds(foe(x)), kinds(second())]).toEqual([[], ['sap']]);
    await x.next();
    const first = await x.attack(x.g, x.orc, x.held, {}, () => true);
    expect(attackOf(x.g, first.id).advantage).toBeUndefined();
    await x.next();
    const sapped = await x.attack(x.g, x.orc, x.held, {}, () => true);
    expect(attackOf(x.g, sapped.id).advantage?.sources).toMatchObject([{ reason: 'sapped' }]);
    expect(kinds(second())).toEqual([]);
  });

  it('Einkerben: zweite Waffe ohne Bonusaktion, aber nur einmal je Zug', async () => {
    const x = await setup({
      values: { class: 'Schurke 1', dex: 16 },
      items: [weapon('Kurzschwert', 'leicht'), weapon('Dolch', 'leicht')],
    });
    const swing = (label: string, cost: 'attack' | 'bonus') =>
      x.run(x.a, {
        type: 'dice.roll',
        expression: 'd20',
        label,
        as: x.held.id,
        rollKind: 'attack',
        cost,
        attack: { targetIds: [x.orc.token], damage: '1d6' },
      });
    expect(await swing('Kurzschwert', 'attack')).toBeNull();
    expect(await swing('Dolch (BA)', 'bonus')).toBeNull();
    expect(x.me().bonus).toBeFalsy();
    expect(await swing('Dolch (BA)', 'bonus')).toBe('offhandUsed');
  });
});

describe('Klassenmerkmale 2024', { timeout: 30_000 }, () => {
  const barbarian = (level: number): Hero => ({
    values: { class: `Barbar ${level}`, prof: 4 },
    items: [ability('Kampfrausch', 4), weapon('Speer')],
  });

  it('Kampfrausch: 100 Runden, Bonusaktion hält ihn, erlittener Schaden nicht', async () => {
    const x = await setup(barbarian(5));
    const rage = () => latest(x.g).char(x.held.id).values['rage'];
    const round = async () => {
      await x.next();
      await x.next();
      await x.next();
    };
    await x.use(x.a, 'rage');
    expect(rage()).toBe(100);
    await round();
    expect(await x.use(x.a, 'rageHold')).toBeNull();
    expect(x.me().bonus).toBeTruthy();
    await round();
    expect(rage()).toBe(98);
    await x.run(x.g, { type: 'token.hpDelta', ids: [x.held.token], delta: -4 });
    await x.next();
    expect(rage()).toBe(0);
  });

  it('Brutaler Hieb: kein Vorteil, dafür Schaden und Wirkung, einmal je Zug', async () => {
    const x = await setup(barbarian(9));
    expect(await x.use(x.a, 'brutalForceful')).toBe('brutalLate');
    await x.use(x.a, 'reckless');
    expect(await x.use(x.a, 'brutalForceful')).toBeNull();
    // Der Hieb gilt für genau einen Angriff, eine natürliche 1 ginge daneben.
    dice.push(10);
    const hit = await x.attack(x.a, x.held, x.orc, { label: 'Speer' }, () => true);
    expect(hit.roll!.expression).toBe('d20+15');
    expect(attackOf(x.g, hit.id).extras).toMatchObject([
      { feature: 'brutalStrike', damageType: 'slashing' },
    ]);
    const before = latest(x.g).token(x.orc.token);
    expect(await master(x, x.a, hit.id, 'forceful')).toBeNull();
    expect(latest(x.g).token(x.orc.token).x).toBeGreaterThan(before.x);
    expect(await x.use(x.a, 'brutalHamstring')).toBe('brutalLate');
    const next = await x.attack(x.g, x.held, x.orc, { label: 'Speer' }, () => true);
    expect(next.roll!.expression).toContain('2d20kh1');
  });

  it('Niederstrecken: Bonusaktion, einmal ohne Platz, ein Platz je Zug', async () => {
    const x = await setup({
      values: { class: 'Paladin 2', slotMax1: 2, slot1: 2 },
      items: [weapon('Speer')],
    });
    const smite = (messageId: string, free?: boolean) =>
      x.run(x.a, {
        type: 'feature.strike',
        messageId,
        feature: 'smite',
        ...(free ? { free } : {}),
      });
    const hit = () => x.attack(x.g, x.held, x.orc, { label: 'Speer' });
    const values = () => latest(x.g).char(x.held.id).values;
    const first = await hit();
    expect(await smite(first.id, true)).toBeNull();
    expect(values()).toMatchObject({ slot1: 2, smiteUsed: true });
    expect(x.me().bonus).toBeTruthy();
    const second = await hit();
    expect(await smite(second.id, true)).toBe('noUses');
    // Zweites Niederstrecken im Zug: Die Bonusaktion ist verbraucht.
    expect(await smite(second.id)).not.toBeNull();
    expect(values()['slot1']).toBe(2);
    await x.next();
    await x.next();
    await x.next();
    const third = await hit();
    expect(await smite(third.id)).toBeNull();
    expect(values()['slot1']).toBe(1);
    expect(values()['slotTurn']).toBeTruthy();
  });

  it('Magierrüstung vom Bogen zählt als Zauberplatz des Zugs', async () => {
    const x = await setup({ values: { class: 'Magier 3', slotMax1: 4, slot1: 4 }, items: [] });
    const ward = { mageArmor: true, slot1: 3 };
    await x.run(x.a, { type: 'character.update', id: x.held.id, values: ward });
    expect(latest(x.g).char(x.held.id).values).toMatchObject({ mageArmor: true, slot1: 3 });
    expect(latest(x.g).char(x.held.id).values['slotTurn']).toBeTruthy();
    await x.run(x.a, { type: 'character.update', id: x.held.id, values: { mageArmor: false } });
    const again = { mageArmor: true, slot1: 2 };
    expect(await x.run(x.a, { type: 'character.update', id: x.held.id, values: again })).toBe(
      'slotThisTurn',
    );
  });

  it('Raffinierter Schlag: Würfel gegen Wirkung', async () => {
    const x = await setup(
      {
        values: { class: 'Schurke 5', dex: 16, prof: 3, speed: 9 },
        items: [{ ...weapon('Rapier'), weapon: 'finesse' }],
      },
      { friendCell: 4 },
    );
    const strike = (messageId: string, cunning: ('trip' | 'withdraw' | 'knockOut')[]) =>
      x.run(x.a, { type: 'feature.strike', messageId, feature: 'sneak', cunning });
    const hit = await x.attack(x.g, x.held, x.orc, { label: 'Rapier' });
    expect(attackOf(x.g, hit.id).features).toMatchObject({ sneak: 3 });
    expect(await strike(hit.id, ['trip', 'withdraw'])).toBe('cunningPick');
    expect(await strike(hit.id, ['knockOut'])).toBe('cunningPick');
    expect(await strike(hit.id, ['trip'])).toBeNull();
    expect(attackOf(x.g, hit.id).extras).toMatchObject([{ feature: 'sneak', dice: '2d6' }]);
    const save = x.g.messages.flatMap((m) =>
      m.type === 'message' && m.item.save ? [m.item.save] : [],
    )[0]!;
    expect(save).toMatchObject({ ability: 'dex', dc: 14, condition: 'prone' });
  });

  it('Betäubender Schlag: einmal je Zug, endet mit dem eigenen Zug', async () => {
    const x = await setup(
      { values: { class: 'Mönch 5', wis: 30, prof: 6 }, items: [ability('Fokuspunkte', 5)] },
      { foe: { con: 1 } },
    );
    const hit = () => x.attack(x.g, x.held, x.orc, { label: 'Waffenloser Schlag' });
    const first = await hit();
    const stun = (messageId: string) =>
      x.run(x.a, { type: 'caster.boost', messageId, boost: 'stun' });
    expect(await stun(first.id)).toBeNull();
    const save = [...x.g.messages]
      .reverse()
      .flatMap((m) => (m.type === 'message' && m.item.save ? [m.item] : []))[0]!;
    await x.a.settle(0);
    expect(latest(x.a).message(save.id)!.save).not.toHaveProperty('until');
    const second = await hit();
    expect(await stun(second.id)).toBe('stunUsed');
    await x.run(x.g, { type: 'save.roll', messageId: save.id, tokenIds: [x.orc.token] });
    expect(latest(x.g).token(x.orc.token).conditions).toContain('stunned');
    await x.next();
    await x.next();
    expect(latest(x.g).token(x.orc.token).conditions).toContain('stunned');
    await x.next();
    expect(latest(x.g).token(x.orc.token).conditions).not.toContain('stunned');
  });
});
