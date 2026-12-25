import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Character, ClientMessage, Message, ReactionSpell, SheetItem } from '@vtt/shared';
import { ability, heroFight, item, latest } from './heroFight';
import { startServer, type Client, type Server } from './helpers';

let srv: Server;
const open: Client[] = [];

beforeEach(async () => {
  srv = await startServer();
});
afterEach(async () => {
  open.splice(0).forEach((c) => c.close());
  await srv.close();
});

type Hero = { values: Character['values']; items: SheetItem[] };
type Options = Parameters<typeof heroFight>[3];
const fight = async (hero: Partial<Hero>, opts?: Options) => {
  const x = await heroFight(srv, open, { values: {}, items: [], ...hero }, opts);
  /** Wie `attack`, danach haben auch die Spieler den Treffer. */
  const attack: typeof x.attack = async (...args) => {
    const m = await x.attack(...args);
    await Promise.all([x.g, x.a, x.b].map((c) => c.settle(0, 20)));
    return m;
  };
  return { ...x, attack };
};
type Fight = Awaited<ReturnType<typeof fight>>;

const kinds = (m: Message | undefined): ReactionSpell[] =>
  (m?.reactions?.offers ?? []).map((o) => o.spell);
const react = (
  m: Message,
  tokenId: string,
  spell: ReactionSpell,
  more: object = {},
): ClientMessage =>
  ({ type: 'reaction.cast', messageId: m.id, tokenId, spell, ...more }) as ClientMessage;
const texts = (c: Client): string[] =>
  c.messages.flatMap((m) => (m.type === 'message' ? [m.item.i18n?.key ?? m.item.text] : []));
const melee = { range: { melee: 1.5 } };
const strike = (x: Fight, extra: object = {}) => ({
  attack: { targetIds: [x.held.token], damage: '1d8+3', damageType: 'slashing' as const, ...extra },
});
const reacted = (x: Fight, id: string) =>
  latest(x.g).combat.combatants.find((c) => c.characterId === id)?.reaction;

const ROGUE = { class: 'Schurke 5' };
const MONK = { class: 'Mönch 5', dex: 20, wis: 14, prof: 3 };
const LORE = { class: 'Barde (Kolleg des Wissens) 5' };
const inspiration = (n = 3) => ability('Bardische Inspiration', n);
const rebuke = item({ kind: 'ability', name: 'Höllischer Tadel', level: 1 });

describe('Unglaubliches Ausweichen', { timeout: 30_000 }, () => {
  it('halbiert den Schaden, kostet die Reaktion, nur der Besitzer sieht das Angebot', async () => {
    const x = await fight({ values: ROGUE });
    const hit = await x.attack(x.g, x.orc, x.held, strike(x, melee));
    expect(kinds(hit)).toEqual(['dodge']);
    expect(kinds(latest(x.a).message(hit.id))).toEqual(['dodge']);
    expect(latest(x.b).message(hit.id)!.reactions).toBeNull();
    expect(latest(x.a).message(hit.id)!.reactions).not.toHaveProperty('caster');
    expect(await x.run(x.b, react(hit, x.held.token, 'dodge'))).not.toBeNull();
    expect(await x.run(x.a, react(hit, x.held.token, 'dodge'))).toBeNull();
    const after = latest(x.a).message(hit.id)!;
    expect(after.attack!.targets[0]).toMatchObject({ outcome: 'hit', cut: { half: true } });
    expect(kinds(after)).toEqual([]);
    expect(reacted(x, x.held.id)).toBe(true);
    const next = await x.attack(x.g, x.orc, x.held, strike(x, melee));
    expect(kinds(next)).toEqual([]);
  });

  it('nicht gegen verborgene Angreifer, verdeckte Würfe oder nach gebuchtem Schaden', async () => {
    const x = await fight({ values: ROGUE });
    expect(kinds(await x.attack(x.g, x.orc, x.held, { ...strike(x), hidden: true }))).toEqual([]);
    const hit = await x.attack(x.g, x.orc, x.held, strike(x));
    await x.run(x.g, {
      type: 'token.hpDelta',
      ids: [x.held.token],
      delta: -hit.attack!.damage!.total,
      source: hit.id,
    });
    expect(await x.run(x.a, react(hit, x.held.token, 'dodge'))).toBe('featureDamage');
    await x.run(x.g, { type: 'token.update', id: x.orc.token, hidden: true });
    expect(kinds(await x.attack(x.g, x.orc, x.held, strike(x)))).toEqual([]);
  });
});

describe('Parieren', { timeout: 30_000 }, () => {
  const foe = { features: 'Reaktion: Parieren: +4 RK gegen einen Nahkampftreffer.', ac: 14 };

  it('Gegner pariert einen knappen Nahkampftreffer; Spieler sehen kein Angebot', async () => {
    const x = await fight({}, { foe });
    const swing = (range: object) => ({
      attack: { targetIds: [x.orc.token], damage: '1d8', ...range },
    });
    const hit = await x.attack(
      x.g,
      x.held,
      x.orc,
      { ...swing(melee), expression: 'd20+2' },
      (m) => m.attack!.targets[0]!.outcome === 'hit' && m.roll!.total < 18,
    );
    expect(latest(x.a).message(hit.id)!.reactions).toBeNull();
    expect(kinds(latest(x.g).message(hit.id))).toEqual(['parry']);
    expect(await x.run(x.g, react(hit, x.orc.token, 'parry'))).toBeNull();
    expect(latest(x.g).message(hit.id)!.attack).toMatchObject({
      damage: null,
      targets: [{ outcome: 'miss', ac: 18, parried: 4 }],
    });
    expect(latest(x.a).message(hit.id)!.attack!.targets[0]).toMatchObject({
      ac: null,
      outcome: 'miss',
    });
    // Nur gegen diesen einen Angriff.
    const next = await x.attack(x.g, x.held, x.orc, { ...swing(melee), expression: 'd20+20' });
    expect(latest(x.g).message(next.id)!.attack!.targets[0]!.ac).toBe(14);
  });

  it('kein Angebot im Fernkampf oder wenn es nicht reicht', async () => {
    const x = await fight({}, { foe });
    const attack = { targetIds: [x.orc.token], damage: '1d8' };
    const shot = await x.attack(
      x.g,
      x.held,
      x.orc,
      { expression: 'd20+4', attack: { ...attack, range: { normal: 24, long: 96 } } },
      (m) => m.attack!.targets[0]!.outcome === 'hit' && m.roll!.total < 18,
    );
    expect(kinds(latest(x.g).message(shot.id))).toEqual([]);
    const sure = await x.attack(x.g, x.held, x.orc, {
      expression: 'd20+20',
      attack: { ...attack, ...melee },
    });
    expect(kinds(latest(x.g).message(sure.id))).toEqual([]);
  });
});

describe('Nach einem parierten Angriff', { timeout: 30_000 }, () => {
  it('ist der Hinterhältige Angriff in diesem Zug wieder frei', async () => {
    const foe = { features: 'Reaktion: Parieren: +4 RK gegen einen Nahkampftreffer.', ac: 14 };
    const rapier = item({ name: 'Rapier', roll: '1d8', weapon: 'finesse', equipped: true });
    const x = await fight({ values: ROGUE, items: [rapier] }, { foe, friendCell: 4 });
    const hit = await x.attack(
      x.g,
      x.held,
      x.orc,
      {
        label: 'Rapier',
        expression: 'd20+2',
        attack: { targetIds: [x.orc.token], damage: '1d8', ...melee },
      },
      (m) => m.attack!.targets[0]!.outcome === 'hit' && m.roll!.total < 18,
    );
    expect(
      await x.run(x.g, {
        type: 'feature.strike',
        messageId: hit.id,
        feature: 'sneak',
      } as ClientMessage),
    ).toBeNull();
    const sneaked = () =>
      latest(x.g).combat.combatants.find((c) => c.characterId === x.held.id)!.sneaked;
    expect(sneaked()).toBeTruthy();
    expect(await x.run(x.g, react(hit, x.orc.token, 'parry'))).toBeNull();
    expect(sneaked()).toBeFalsy();
    expect(latest(x.g).message(hit.id)!.attack!.extras).toBeUndefined();
  });
});

describe('Geschosse abwehren, Angriffe umleiten', { timeout: 30_000 }, () => {
  const bow = { range: { normal: 24, long: 96 }, damage: '1', damageType: 'piercing' as const };

  it('2014: Geschoss auf 0, Rückwurf kostet 1 Ki und keine zweite Reaktion', async () => {
    const x = await fight({ values: MONK, items: [ability('Ki', 5)] });
    const sword = await x.attack(x.g, x.orc, x.held, strike(x, melee));
    expect(kinds(sword)).toEqual([]);
    const shot = await x.attack(x.g, x.orc, x.held, strike(x, bow));
    expect(kinds(shot)).toEqual(['deflect']);
    expect(await x.run(x.a, react(shot, x.held.token, 'deflect'))).toBeNull();
    const after = latest(x.a).message(shot.id)!;
    expect(after.attack!.targets[0]!.cut!.less).toBeGreaterThanOrEqual(11);
    expect(kinds(after)).toEqual(['redirect']);
    expect(await x.run(x.a, react(shot, x.held.token, 'redirect'))).toBe('redirectPick');
    const from = x.a.messages.length;
    const back = react(shot, x.held.token, 'redirect', { targetId: x.orc.token, lang: 'de' });
    expect(await x.run(x.a, back)).toBeNull();
    const thrown = x.a.messages
      .slice(from)
      .find((m) => m.type === 'message' && m.item.text === 'Umgeleiteter Angriff');
    expect(thrown).toMatchObject({ item: { attack: { kind: 'ranged' } } });
    expect(
      latest(x.a)
        .char(x.held.id)
        .items.find((it) => it.name === 'Ki')!.uses,
    ).toBe(4);
    expect(await x.run(x.a, back)).toBe('reactionExpired');
  });

  it('2014: Zauber lassen sich nicht abwehren', async () => {
    const x = await fight({ values: MONK });
    const bolt = await x.attack(x.g, x.orc, x.held, { ...strike(x, bow), label: 'Feuerpfeil' });
    expect(kinds(bolt)).toEqual([]);
  });

  it('2024: auch Nahkampf; Umlenken verlangt eine GE-Rettung direkt daneben', async () => {
    const x = await fight(
      { values: MONK, items: [ability('Fokuspunkte', 5)] },
      { edition: '2024' },
    );
    const hit = await x.attack(x.g, x.orc, x.held, strike(x, { ...melee, damage: '1' }));
    expect(kinds(hit)).toEqual(['deflect']);
    expect(await x.run(x.a, react(hit, x.held.token, 'deflect'))).toBeNull();
    const far = react(hit, x.held.token, 'redirect', { targetId: x.friend.token });
    expect(await x.run(x.a, far)).toBe('redirectTarget');
    // Ein verborgenes Ziel daneben antwortet genauso.
    await x.run(x.g, { type: 'token.update', id: x.orc.token, hidden: true });
    const near = react(hit, x.held.token, 'redirect', { targetId: x.orc.token });
    expect(await x.run(x.a, near)).toBe('redirectTarget');
    await x.run(x.g, { type: 'token.update', id: x.orc.token, hidden: false });
    const from = x.g.messages.length;
    expect(
      await x.run(x.a, react(hit, x.held.token, 'redirect', { targetId: x.orc.token })),
    ).toBeNull();
    const saves = x.g.messages
      .slice(from)
      .flatMap((m) => (m.type === 'message' && m.item.save ? [m.item] : []));
    expect(saves[0]).toMatchObject({
      save: { ability: 'dex', dc: 13, half: false, damageType: 'slashing' },
      roll: { expression: '2d8+5' },
    });
    const ki = latest(x.a)
      .char(x.held.id)
      .items.find((it) => it.name === 'Fokuspunkte');
    expect(ki!.uses).toBe(4);
  });
});

describe('Schneidende Worte', { timeout: 30_000 }, () => {
  const bard = { values: LORE, items: [inspiration()] };

  it('Barde in 18 m zieht den Würfel vom Angriff ab', async () => {
    const x = await fight({ values: { ac: 20 } }, { friend: bard, friendCell: 6 });
    const hit = await x.attack(
      x.g,
      x.orc,
      x.held,
      { ...strike(x, melee), expression: 'd20+10' },
      (m) => m.attack!.targets[0]!.outcome === 'hit' && m.roll!.total === 20,
    );
    expect(kinds(latest(x.b).message(hit.id))).toEqual(['cutAttack', 'cutDamage']);
    expect(latest(x.a).message(hit.id)!.reactions).toBeNull();
    expect(await x.run(x.b, react(hit, x.friend.token, 'cutAttack'))).toBeNull();
    const after = latest(x.g).message(hit.id)!;
    expect(after.roll!.total).toBeLessThan(20);
    expect(after.attack).toMatchObject({ damage: null, targets: [{ outcome: 'miss' }] });
    expect(kinds(after)).toEqual([]);
    expect(latest(x.b).char(x.friend.id).items[0]!.uses).toBe(2);
    expect(reacted(x, x.friend.id)).toBe(true);
  });

  it('… oder vom Schaden', async () => {
    const x = await fight({}, { friend: bard, friendCell: 6 });
    const hit = await x.attack(x.g, x.orc, x.held, strike(x, melee));
    expect(await x.run(x.b, react(hit, x.friend.token, 'cutDamage'))).toBeNull();
    const { cut } = latest(x.g).message(hit.id)!.attack!.targets[0]!;
    expect(cut!.less).toBeGreaterThanOrEqual(1);
    expect(cut!.less).toBeLessThanOrEqual(8);
  });

  it.each([
    ['außer Reichweite', 20, 3],
    ['ohne Inspiration', 6, 0],
  ])('%s: kein Angebot', async (_, friendCell, uses) => {
    const friend = { values: LORE, items: [inspiration(uses)] };
    const x = await fight({}, { friend, friendCell });
    expect(kinds(await x.attack(x.g, x.orc, x.held, strike(x)))).toEqual([]);
  });

  it('2014: Wer immun gegen Bezauberung ist, bleibt ungerührt; der Würfel ist trotzdem weg', async () => {
    const foe = { features: 'Immun gegen Zustände: bezaubert.' };
    const x = await fight({}, { friend: bard, friendCell: 6, foe });
    const hit = await x.attack(x.g, x.orc, x.held, strike(x, melee));
    expect(await x.run(x.b, react(hit, x.friend.token, 'cutDamage'))).toBeNull();
    expect(latest(x.g).message(hit.id)!.attack!.targets[0]).not.toHaveProperty('cut');
    expect(latest(x.b).char(x.friend.id).items[0]!.uses).toBe(2);
    expect(texts(x.b)).toContain('logCutNothing');
  });

  it('ein verborgener Barde der SL bleibt namenlos', async () => {
    const x = await fight({}, { foe: LORE });
    await x.run(x.g, { type: 'character.update', id: x.orc.id, items: [inspiration()] });
    await x.run(x.g, { type: 'token.update', id: x.orc.token, hidden: true });
    // Ein zweiter Gegner (NSC ohne Bogen) wird getroffen.
    const { adventure } = x.g.state;
    const dummy = await x.g.act(
      {
        type: 'token.create',
        sceneId: adventure.activeSceneId!,
        name: 'Puppe',
        assetId: null,
        color: '#aa3333',
        x: 6200,
        y: 6200,
        size: 1,
        hidden: false,
        ownerPlayerId: null,
      },
      (m) => m.type === 'upsert' && m.kind === 'token' && m.item.name === 'Puppe',
    );
    const token = (dummy as { item: { id: string } }).item.id;
    const hit = await x.attack(
      x.g,
      x.held,
      { id: '', token },
      { attack: { targetIds: [token], damage: '1d8' } },
      (m) => m.attack!.targets[0]!.outcome !== 'miss',
    );
    expect(kinds(hit)).toContain('cutDamage');
    const from = x.a.messages.length;
    expect(await x.run(x.g, react(hit, x.orc.token, 'cutDamage'))).toBeNull();
    expect(JSON.stringify(x.a.messages.slice(from))).not.toContain('Ork');
  });

  it('gegen ein verborgenes Ziel erfährt der Barde nichts', async () => {
    const x = await fight({}, { friend: bard, friendCell: 6 });
    await x.run(x.g, { type: 'token.update', id: x.held.token, hidden: true });
    const hit = await x.attack(x.g, x.orc, x.held, strike(x, melee));
    expect(kinds(hit)).toEqual([]);
  });
});

describe('Höllischer Tadel', { timeout: 30_000 }, () => {
  const lock = { values: { slotMax1: 1, slotMax2: 1, spellDc: 14 }, items: [rebuke] };
  const saveOf = (c: Client, from: number) =>
    c.messages.slice(from).flatMap((m) => (m.type === 'message' && m.item.save ? [m.item] : []))[0];

  it('nach gebuchtem Schaden mit gewähltem Platz: GE-Rettung, 3W10 Feuer', async () => {
    const x = await fight(lock);
    const hit = await x.attack(x.g, x.orc, x.held, strike(x, melee));
    expect(kinds(hit)).toEqual(['rebuke']);
    await x.run(x.g, {
      type: 'token.hpDelta',
      ids: [x.held.token],
      delta: -3,
      source: hit.id,
    });
    const from = x.g.messages.length;
    expect(await x.run(x.a, react(hit, x.held.token, 'rebuke', { slot: 2 }))).toBeNull();
    expect(saveOf(x.g, from)).toMatchObject({
      text: 'Höllischer Tadel',
      roll: { expression: '3d10' },
      save: { ability: 'dex', dc: 14, half: true, damageType: 'fire' },
    });
    expect(latest(x.a).char(x.held.id).values['slot2']).toBe(0);
    expect(reacted(x, x.held.id)).toBe(true);
  });

  it('nicht aus dem Dunkel und nicht bei 0 TP', async () => {
    const x = await fight(lock);
    const hit = await x.attack(x.g, x.orc, x.held, strike(x));
    await x.run(x.g, { type: 'token.hpDelta', ids: [x.held.token], delta: -100, source: hit.id });
    expect(await x.run(x.a, react(hit, x.held.token, 'rebuke'))).toBe('reactionExpired');
    await x.run(x.g, { type: 'token.hpDelta', ids: [x.held.token], delta: 20 });
    await x.run(x.g, { type: 'token.update', id: x.orc.token, hidden: true });
    expect(kinds(await x.attack(x.g, x.orc, x.held, strike(x)))).toEqual([]);
  });

  it('auch nach dem Rettungswurf gegen einen Schadenszauber; eigene Nutzung statt Platz', async () => {
    const own = { ...rebuke, uses: 1, usesMax: 1 };
    const x = await fight({ values: { spellDc: 14 }, items: [own] });
    const from = x.g.messages.length;
    await x.run(x.g, {
      type: 'spell.cast',
      as: x.orc.id,
      label: 'Feuerball',
      ability: 'dex',
      dc: 13,
      targetIds: [x.held.token],
      half: true,
      damage: '8d6',
    } as ClientMessage);
    const fire = saveOf(x.g, from)!;
    expect(latest(x.a).message(fire.id)!.reactions).toBeNull();
    await x.run(x.a, { type: 'save.roll', messageId: fire.id, tokenIds: [x.held.token] });
    expect(kinds(latest(x.a).message(fire.id))).toEqual(['rebuke']);
    expect(await x.run(x.a, react(fire, x.held.token, 'rebuke'))).toBeNull();
    expect(latest(x.a).char(x.held.id).items[0]!.uses).toBe(0);
  });
});

describe('Echte Würfel', { timeout: 30_000 }, () => {
  const asks = (c: Client, from: number) =>
    c.messages.slice(from).flatMap((m) => (m.type === 'dice.ask' ? [m] : []));

  it('Abwehren fragt vor dem Bezahlen und rechnet mit den Augen', async () => {
    const x = await fight({ values: MONK });
    await x.run(x.g, { type: 'rights.update', rights: { ownDice: true } });
    const bow = { range: { normal: 24, long: 96 }, damage: '30' };
    const shot = await x.attack(x.g, x.orc, x.held, strike(x, bow));
    const from = x.a.messages.length;
    expect(await x.run(x.a, react(shot, x.held.token, 'deflect'))).toBeNull();
    expect(asks(x.a, from)[0]!.parts).toEqual([{ part: 'roll', expression: '1d10+10' }]);
    expect(reacted(x, x.held.id)).toBeFalsy();
    await x.run(x.a, react(shot, x.held.token, 'deflect', { hand: [7] }));
    expect(latest(x.a).message(shot.id)!.attack!.targets[0]!.cut).toEqual({ less: 17 });
  });

  /** Ada (2024) wirkt Feuerball, der Ork unterbricht; sie rettet mit eigenen Würfeln. */
  const countered = async () => {
    const ball = item({ kind: 'ability', name: 'Feuerball', level: 3 });
    const x = await fight(
      { values: { slotMax3: 2, con: 10 }, items: [ball] },
      { edition: '2024', foe: { slotMax3: 1, spellDc: 15 } },
    );
    await x.run(x.g, { type: 'rights.update', rights: { ownDice: true } });
    const counter = item({ kind: 'ability', name: 'Gegenzauber', level: 3 });
    await x.run(x.g, { type: 'character.update', id: x.orc.id, items: [counter] });
    const from = x.g.messages.length;
    await x.run(x.a, {
      type: 'spell.cast',
      as: x.held.id,
      label: 'Feuerball',
      ability: 'dex',
      dc: 13,
      targetIds: [x.orc.token],
      half: true,
      damage: '8d6',
      hand: 'server',
      use: { item: 'Feuerball', slot: 3 },
    } as ClientMessage);
    const fire = x.g.messages
      .slice(from)
      .flatMap((m) => (m.type === 'message' && m.item.save ? [m.item] : []))[0]!;
    expect(await x.run(x.g, react(fire, x.orc.token, 'counterspell'))).toBeNull();
    return { ...x, fire };
  };

  it('Gegenzauber 2024: Der Unterbrochene wirft selbst, bis dahin ruht der Zauber', async () => {
    const x = await countered();
    const save = (hand?: number[]) =>
      ({ type: 'reaction.save', messageId: x.fire.id, ...(hand ? { hand } : {}) }) as ClientMessage;
    expect(latest(x.a).message(x.fire.id)!.reactions!.saving).toEqual({ dc: 15 });
    expect(latest(x.b).message(x.fire.id)!.reactions).toBeNull();
    const roll: ClientMessage = {
      type: 'save.roll',
      messageId: x.fire.id,
      tokenIds: [x.orc.token],
    };
    expect(await x.run(x.g, roll)).toBe('counterPending');
    expect(await x.run(x.b, save([20]))).not.toBeNull();
    const from = x.a.messages.length;
    await x.run(x.a, save());
    expect(asks(x.a, from)).toHaveLength(1);
    expect(await x.run(x.a, save([3]))).toBeNull();
    expect(latest(x.a).message(x.fire.id)!.reactions!.countered).toMatchObject({ ok: true });
    expect(latest(x.a).char(x.held.id).values['slot3']).toBe(2);
    expect(await x.run(x.a, save([20]))).toBe('reactionExpired');
  });

  it('… gelingt die Rettung, wirkt er; die SL darf einspringen', async () => {
    const x = await countered();
    expect(await x.run(x.g, { type: 'reaction.save', messageId: x.fire.id })).toBeNull();
    const { countered: c, saving } = latest(x.g).message(x.fire.id)!.reactions!;
    expect(saving).toBeUndefined();
    expect(typeof c!.ok).toBe('boolean');
  });
});
