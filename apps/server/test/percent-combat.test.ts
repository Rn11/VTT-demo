import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Character, ClientMessage, Message, ServerMessage, Token } from '@vtt/shared';
import { getOne, toCharacter } from '../src/repo';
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

const weapon = (name: string, roll: string, note: string) => ({
  kind: 'item' as const,
  name,
  qty: 1,
  note,
  roll,
  uses: null,
  usesMax: null,
});
const KNIFE = weapon('Messer', '1d4', 'Nahkampf');
const GUN = weapon('Revolver', '1d10', 'Faustfeuerwaffe, 3 m');
const IVY = { brawl: 50, dodge: 40, handgun: 50, con: 50, siz: 50, str: 50, dex: 60, hp: 10 };
const CULTIST = { ...IVY, brawl: 47, dodge: 33, dex: 45, armor: 2 };

/** Ivy (Alex) neben einem Kultisten der SL; Bea schaut zu. */
async function setup(templateId = 'coc7', o: { distance?: number; hiddenNpc?: boolean } = {}) {
  const gm = await setupGm(srv.base);
  const adv = await createAdventure(gm, true);
  const g = await Client.connect(srv.base, adv.id, gm);
  const a = await Client.connect(
    srv.base,
    adv.id,
    await joinPlayer(srv.base, adv.inviteToken, 'Alex'),
  );
  const b = await Client.connect(
    srv.base,
    adv.id,
    await joinPlayer(srv.base, adv.inviteToken, 'Bea'),
  );
  open.push(g, a, b);
  /** Schickt und liefert, was die drei danach empfangen. */
  const run = async (c: Client, msg: ClientMessage) => {
    const since = [g, a, b].map((x) => x.messages.length);
    c.send(msg);
    await c.settle(0, 0);
    const [gm_, alex, bea] = [g, a, b].map((x, i) => x.messages.slice(since[i]));
    return { gm: gm_!, alex: alex!, bea: bea! };
  };
  const scene = g.state.scenes.find((s) => s.id === g.state.adventure.activeSceneId)!;
  await run(g, { type: 'fog.update', sceneId: scene.id, enabled: false });
  const cell = scene.gridSize;
  const fighter = async (
    name: string,
    owner: string | null,
    values: Record<string, number>,
    col: number,
    hidden = false,
  ) => {
    const made = await run(g, {
      type: 'character.create',
      name,
      templateId,
      ownerPlayerId: owner,
    });
    const { id } = made.gm.flatMap((m) =>
      m.type === 'upsert' && m.kind === 'character' ? [m.item as Character] : [],
    )[0]!;
    await run(g, { type: 'character.update', id, values, items: [KNIFE, GUN] });
    const placed = await run(g, {
      type: 'token.create',
      sceneId: scene.id,
      name,
      assetId: null,
      color: '#aa3333',
      x: (col + 60) * cell + cell / 2,
      y: 62 * cell + cell / 2,
      size: 1,
      hidden,
      ownerPlayerId: owner,
    });
    const token = placed.gm.flatMap((m) =>
      m.type === 'upsert' && m.kind === 'token' ? [m.item as Token] : [],
    )[0]!;
    await run(g, { type: 'token.update', id: token.id, characterId: id });
    return { id, token: token.id };
  };
  const ivy = await fighter('Ivy', a.state.me.playerId!, IVY, 2);
  const npc = await fighter('Kultist', null, CULTIST, 2 + (o.distance ?? 1), o.hiddenNpc);
  const sheet = (id: string) => getOne(srv.db, 'characters', toCharacter, id, adv.id)!;
  const attack = (c: Client, as: string, targetId: string, label = 'Messer', extra = {}) =>
    run(c, { type: 'percent.attack', as, label, targetId, ...extra });
  const defend = (
    c: Client,
    m: Message,
    choice: 'dodge' | 'fight' | 'none',
    thrown: number[] = [],
    label?: string,
  ) => {
    dice.push(...thrown);
    return run(c, { type: 'percent.defend', messageId: m.id, choice, ...(label ? { label } : {}) });
  };
  return { g, a, b, ivy, npc, run, sheet, attack, defend };
}

const last = (list: ServerMessage[]) => messages(list).at(-1)!;

const entry = (f: { id: string; token: string }) => ({
  name: 'Figur',
  tokenId: f.token,
  characterId: f.id,
  hidden: false,
});

describe('Nahkampf mit Verteidigung', () => {
  it('sagt an, wartet auf das Ziel und würfelt dann beide Seiten', async () => {
    const { a, g, ivy, npc, attack, defend, sheet } = await setup();
    const said = last((await attack(a, ivy.id, npc.token)).gm);
    expect(said).toMatchObject({ roll: null, attack: { duel: { open: true } } });
    // Angriff 20 (schwierig), Ausweichen 30 (normal), Schaden 3.
    const done = last((await defend(g, said, 'dodge', [20, 30, 3])).gm);
    expect(done).toMatchObject({
      characterName: 'Ivy',
      target: 50,
      roll: { total: 20 },
      attack: {
        damage: { total: 3 },
        targets: [{ outcome: 'hit', armor: 2 }],
        duel: { level: 2, defense: { choice: 'dodge', level: 1 } },
      },
    });
    expect(sheet(ivy.id).values['tick_brawl']).toBe(true);
  });

  it('Zurückschlagen trifft den Angreifer', async () => {
    const { a, g, ivy, npc, attack, defend } = await setup();
    const said = last((await attack(g, npc.id, ivy.token)).gm);
    const done = last((await defend(a, said, 'fight', [90, 40, 2])).gm);
    expect(done.attack).toMatchObject({
      damage: { total: 2 },
      duel: { counter: true, defense: { weapon: 'Messer' } },
      targets: [
        { tokenId: ivy.token, outcome: 'miss' },
        { tokenId: npc.token, outcome: 'hit', armor: 2 },
      ],
    });
  });

  it('nur das Ziel und die SL verteidigen, und nur einmal', async () => {
    const { a, b, g, ivy, npc, attack, defend } = await setup();
    const said = last((await attack(a, ivy.id, npc.token)).gm);
    expect(errors((await defend(a, said, 'none')).alex)).toEqual(['forbidden']);
    expect(errors((await defend(b, said, 'none')).bea)).toEqual(['forbidden']);
    await defend(g, said, 'none');
    expect(errors((await defend(g, said, 'none')).gm)).toEqual(['reactionExpired']);
  });

  it('Spieler greifen nur mit eigenen Bögen, echten Waffen und in Reichweite an', async () => {
    const { a, ivy, npc, attack } = await setup('coc7', { distance: 3 });
    expect(errors((await attack(a, npc.id, ivy.token)).alex)).toHaveLength(1);
    expect(errors((await attack(a, ivy.id, npc.token, 'Kanone')).alex)).toEqual([
      'percentNoAttack',
    ]);
    expect(errors((await attack(a, ivy.id, npc.token)).alex)).toEqual(['outOfReach']);
  });

  it('Überzahl: Wer sich schon gewehrt hat, gibt dem nächsten Angriff einen Bonuswürfel', async () => {
    const { a, g, ivy, npc, attack, defend, run } = await setup();
    await run(g, { type: 'combat.start' });
    await run(g, { type: 'combat.add', entries: [entry(ivy), entry(npc)] });
    const hit = async () => {
      const said = last((await attack(g, npc.id, ivy.token)).gm);
      return last((await defend(a, said, 'dodge')).gm);
    };
    expect((await hit()).attack?.duel?.reasons).toBeUndefined();
    const second = await hit();
    expect(second.attack?.duel?.reasons).toEqual(['outnumbered']);
    expect(second.roll?.expression).toBe('d100b1');
  });
});

describe('Fernkampf', () => {
  it('würfelt sofort; Entfernung verlangt einen schwierigen Erfolg', async () => {
    // 4 Felder = 6 m bei 3 m Grundreichweite.
    const { a, ivy, npc, attack } = await setup('coc7', { distance: 4 });
    dice.push(40);
    const m = last((await attack(a, ivy.id, npc.token, 'Revolver')).gm);
    expect(m.attack).toMatchObject({
      kind: 'ranged',
      targets: [{ outcome: 'miss' }],
      duel: { need: 'hard', reasons: ['far'], level: 1 },
    });
  });

  it('Delta Green: weite Entfernung kostet 20 %', async () => {
    const { a, ivy, npc, attack, run, g } = await setup('deltagreen', { distance: 4 });
    await run(g, { type: 'character.update', id: ivy.id, values: { firearms: 60 } });
    dice.push(41);
    const m = last((await attack(a, ivy.id, npc.token, 'Revolver')).gm);
    expect(m).toMatchObject({ target: 40, attack: { targets: [{ outcome: 'miss' }] } });
  });
});

describe('Sichtbarkeit', () => {
  it('Spieler sehen weder Werte noch Panzerung der SL-Figur', async () => {
    const { a, g, ivy, npc, attack, defend } = await setup();
    const said = await attack(a, ivy.id, npc.token);
    expect(JSON.stringify(said.alex)).not.toContain('pending');
    expect(last(said.alex).attack?.duel).not.toHaveProperty('defender');
    const done = await defend(g, last(said.gm), 'dodge', [20, 30, 3]);
    const seen = last(done.alex);
    expect(seen.attack?.duel?.defense).toMatchObject({ level: 1, roll: null, target: null });
    expect(seen.attack?.targets[0]).not.toHaveProperty('armor');

    const back = await attack(g, npc.id, ivy.token);
    expect(last(back.alex).attack?.duel?.defender).toBe(ivy.id);
    const hit = last((await defend(a, last(back.gm), 'none', [20, 3])).alex);
    expect(hit.target).toBeNull();
    expect(last(done.gm).attack?.duel?.defense?.target).toBe(33);
  });

  it('verstecktes Ziel: Spieler können es nicht angreifen und erfahren nichts vom Treffer', async () => {
    const { a, g, ivy, npc, attack } = await setup('coc7', { hiddenNpc: true, distance: 2 });
    expect(errors((await attack(a, ivy.id, npc.token, 'Revolver')).alex)).toEqual(['notFound']);
    // Nächste Nähe: Einer 1, Zehner 0 und 5 = 01; Schaden 10 + 3.
    dice.push(1, 0, 5, 3);
    const shot = await attack(g, ivy.id, npc.token, 'Revolver');
    expect(last(shot.gm).attack?.duel?.extreme).toBe(true);
    const seen = last(shot.bea);
    expect(seen.attack).toMatchObject({ targets: [], damage: null, crit: false });
    expect(seen.attack?.duel).not.toHaveProperty('extreme');
    expect(JSON.stringify(shot.bea)).not.toContain('Kultist');
  });
});

it('verdeckt stehende Spielerfigur: Besitzer kann sich wehren, andere erfahren nichts', async () => {
  const { a, b, g, ivy, npc, attack, defend, run } = await setup();
  await run(g, { type: 'token.update', id: ivy.token, hidden: true });
  const said = await attack(g, npc.id, ivy.token);
  expect(last(said.alex).attack).toMatchObject({
    targets: [{ tokenId: ivy.token }],
    duel: { open: true, defender: ivy.id },
  });
  expect(last(said.alex).attack?.duel).not.toHaveProperty('owner');
  expect(last(said.bea).attack).toMatchObject({ targets: [] });
  expect(errors((await defend(b, last(said.gm), 'dodge')).bea)).toEqual(['forbidden']);
  expect(errors((await defend(a, last(said.gm), 'dodge')).alex)).toEqual([]);
});

describe('Wunden', () => {
  const hurt = (id: string, delta: number): ClientMessage => ({
    type: 'token.hpDelta',
    ids: [id],
    delta,
  });

  it('schwere Wunde: zu Boden, misslungene Konstitution = bewusstlos; Rücknahme hebt alles auf', async () => {
    const { g, ivy, run, sheet } = await setup();
    dice.push(90);
    const seen = await run(g, hurt(ivy.token, -5));
    expect(sheet(ivy.id).values['majorWound']).toBe(true);
    expect(sheet(ivy.id).conditions).toEqual(expect.arrayContaining(['prone', 'unconscious']));
    const entry = messages(seen.gm).find((m) => m.hp)!;
    await run(g, { type: 'hp.undo', messageId: entry.id });
    expect(sheet(ivy.id).conditions).toEqual([]);
    expect(sheet(ivy.id).values['majorWound']).not.toBe(true);
  });

  it('im Sterben: Konstitutionswurf am Zugende entscheidet', async () => {
    const { g, ivy, run, sheet } = await setup();
    await run(g, { type: 'combat.add', entries: [{ ...entry(ivy), initiative: 60 }] });
    await run(g, { type: 'combat.start' });
    await run(g, hurt(ivy.token, -10));
    expect(sheet(ivy.id).values['dying']).toBe(true);
    dice.push(95);
    await run(g, { type: 'combat.next' });
    expect(sheet(ivy.id).conditions).toContain('dead');
  });

  it('im Sterben, aber von Hand geheilt: kein Todeswurf', async () => {
    const { g, ivy, run, sheet } = await setup();
    await run(g, { type: 'combat.add', entries: [{ ...entry(ivy), initiative: 60 }] });
    await run(g, { type: 'combat.start' });
    await run(g, hurt(ivy.token, -10));
    await run(g, { type: 'character.update', id: ivy.id, values: { hp: 3 } });
    const seen = await run(g, { type: 'combat.next' });
    expect(messages(seen.gm).some((m) => m.i18n?.key === 'logConDying')).toBe(false);
    expect(sheet(ivy.id).values['dying']).toBe(false);
  });

  it('NSC: Meldungen liest nur die SL', async () => {
    const { g, npc, run } = await setup();
    const seen = await run(g, hurt(npc.token, -10));
    expect(messages(seen.gm).some((m) => m.i18n?.key === 'logWoundDying')).toBe(true);
    expect(JSON.stringify(seen.alex)).not.toContain('logWound');
  });
});

it('Initiative ist die Geschicklichkeit, ohne Wurf', async () => {
  const { a, g, ivy, run } = await setup();
  await run(g, { type: 'combat.start' });
  const added = await run(g, { type: 'combat.add', entries: [entry(ivy)] });
  const combat = added.gm.flatMap((m) => (m.type === 'combat' ? [m.state] : [])).at(-1);
  expect(combat).toBeDefined();
  const id = combat!.combatants[0]!.id;
  const rolled = await run(a, { type: 'combat.roll', ids: [id] });
  const after = rolled.gm.flatMap((m) => (m.type === 'combat' ? [m.state] : [])).at(-1);
  expect(after?.combatants[0]?.initiative).toBe(60);
});
