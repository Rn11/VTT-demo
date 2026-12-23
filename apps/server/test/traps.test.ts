import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_PIT,
  DEFAULT_TRAP,
  newLootInput,
  newRegionInput,
  type Character,
  type ClientMessage,
  type LootInput,
  type Message,
  type Region,
  type Scene,
  type ServerMessage,
  type Token,
} from '@vtt/shared';
import { getAdventure, getOne, toCharacter, toScene, toToken } from '../src/repo';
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

const messages = (list: readonly ServerMessage[]): Message[] =>
  list.flatMap((m) => (m.type === 'message' ? [m.item] : []));
const errors = (list: readonly ServerMessage[]) =>
  list.flatMap((m) => (m.type === 'error' ? [m.code] : []));
const created = <T>(list: readonly ServerMessage[], kind: string): T =>
  list.flatMap((m) => (m.type === 'upsert' && m.kind === kind ? [m.item as T] : [])).at(-1)!;
const rect = (x0: number, y0: number, x1: number, y1: number) => [x0, y0, x1, y0, x1, y1, x0, y1];

const CELL = 70;
/** Mitte von Feld n. */
const c = (n: number) => n * CELL + CELL / 2;
/** Feld (3, 0). */
const SPOT = rect(3 * CELL, 0, 4 * CELL, CELL);

/** Alrik (Spieler Alex) auf Feld (0, 0). */
async function setup(values: Character['values'] = {}) {
  const gm = await setupGm(srv.base);
  const adv = await createAdventure(gm);
  const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
  const g = await Client.connect(srv.base, adv.id, gm);
  const a = await Client.connect(srv.base, adv.id, alex);
  open.push(g, a);
  const run = async (who: Client, msg: ClientMessage) => {
    const since = who.messages.length;
    who.send(msg);
    return who.settle(since, 0);
  };
  const ownerPlayerId = a.state.me.playerId!;
  const sceneId = created<Scene>(await run(g, { type: 'scene.create', name: 'Gruft' }), 'scene').id;
  const sheet = created<Character>(
    await run(g, { type: 'character.create', name: 'Alrik', templateId: 'dnd5e', ownerPlayerId }),
    'character',
  ).id;
  await run(g, { type: 'character.update', id: sheet, values: { hp: 40, hpMax: 40, ...values } });
  const makeToken = async (over: Partial<Extract<ClientMessage, { type: 'token.create' }>> = {}) =>
    created<Token>(
      await run(g, {
        ...{ type: 'token.create', sceneId, name: 'Alrik', assetId: null, color: '#666666' },
        ...{ x: c(0), y: c(0), size: 1, hidden: false, ownerPlayerId },
        ...over,
      }),
      'token',
    ).id;
  const token = await makeToken();
  await run(g, { type: 'token.update', id: token, characterId: sheet });
  const scene = () => getOne(srv.db, 'scenes', toScene, sceneId, adv.id)!;
  const tokenNow = (id = token) => getOne(srv.db, 'tokens', toToken, id, adv.id)!;
  const hp = () => Number(getOne(srv.db, 'characters', toCharacter, sheet, adv.id)!.values['hp']);
  const region = async (patch: Partial<Region>) => {
    const input = { ...newRegionInput(SPOT, 'Streng geheim'), visible: false, ...patch };
    await run(g, { type: 'region.save', sceneId, region: input });
    return scene().regions.at(-1)!.id;
  };
  const chest = async (patch: Partial<LootInput>) => {
    const pile = { ...newLootInput(c(1), c(0)), title: 'Truhe', coins: 50, ...patch };
    await run(g, { type: 'loot.save', sceneId, pile });
    return scene().loot.at(-1)!.id;
  };
  const move = (x: number, y = c(0), who = a) => run(who, { type: 'token.move', id: token, x, y });
  const search = () => run(a, { type: 'door.search', tokenId: token });
  const disarm = (id: string) => run(a, { type: 'trap.disarm', sceneId, id, tokenId: token });
  const crack = (id: string, way: 'pick' | 'force' = 'pick') =>
    run(a, { type: 'chest.try', sceneId, id, way });
  return {
    ...{ adv, g, a, run, sceneId, sheet, token, makeToken, scene, tokenNow, hp },
    ...{ region, chest, move, search, disarm, crack },
  };
}

const TRAP = { effect: 'trap', trap: DEFAULT_TRAP } as const;
const PIT = { effect: 'opening', fall: 4, pit: DEFAULT_PIT } as const;

describe('Truhe knacken', () => {
  it('Spieler sieht die Versuche, nie SG oder Inhalt; Erfolg öffnet', async () => {
    const { a, chest, crack, scene } = await setup();
    const from = a.messages.length;
    const id = await chest({ state: 'closed', pickDc: 17 });
    await a.settle(from, 0);
    const seen = created<Scene>(a.messages.slice(from), 'scene').loot[0]!;
    expect(seen).toMatchObject({ ways: ['pick'], coins: 0, items: [] });
    expect(errors(await crack(id, 'force'))).toEqual(['doorNoWay']);
    dice.push(16);
    const miss = messages(await crack(id)).at(-1)!;
    expect(miss.check).toMatchObject({ deed: 'pick', dcHidden: true });
    expect(miss.check!.targets[0]!.outcome).toBe('fail');
    expect(JSON.stringify(a.messages.slice(from))).not.toMatch(/pickDc|"dc":|"coins":50/);
    const { rev } = scene().loot[0]!;
    dice.push(17);
    await crack(id);
    // Neuer Stand: ein offenes Formular der SL schließt sie nicht aus Versehen wieder.
    expect(scene().loot[0]).toMatchObject({ state: 'open', rev: rev + 1, coins: 50 });
  });

  it('nur daneben, nicht durch eine Wand, nicht als SL, nicht im angehaltenen Spiel', async () => {
    const { g, run, sceneId, chest, crack, move } = await setup();
    const id = await chest({ state: 'closed', forceDc: 1 });
    expect(errors(await run(g, { type: 'chest.try', sceneId, id, way: 'force' }))).toEqual([
      'forbidden',
    ]);
    await run(g, { type: 'walls.update', sceneId, add: [CELL, -50, CELL, 200] });
    expect(errors(await crack(id, 'force'))).toEqual(['thingTooFar']);
    await run(g, { type: 'walls.update', sceneId, undo: 1 });
    await move(c(6), c(0), g);
    expect(errors(await crack(id, 'force'))).toEqual(['thingTooFar']);
    await run(g, { type: 'game.pause', paused: true });
    expect(errors(await crack(id, 'force'))).toEqual(['gamePaused']);
  });

  it('verborgene Truhe antwortet wie eine, die es nicht gibt', async () => {
    const { chest, crack } = await setup();
    const id = await chest({ state: 'hidden', pickDc: 1 });
    const [hidden, unknown] = [await crack(id), await crack('gibt-es-nicht')];
    expect(errors(hidden)).toEqual(['notFound']);
    expect(hidden).toEqual(unknown);
  });

  it('Inspiration: der neue Wurf öffnet die Truhe', async () => {
    const { a, g, run, sceneId, sheet, chest, crack, scene } = await setup({ inspiration: true });
    const id = await chest({ state: 'closed', pickDc: 15 });
    dice.push(4);
    const m = messages(await crack(id)).at(-1)!;
    expect(m.reroll).toEqual([sheet]);
    dice.push(18);
    const spend = () => run(a, { type: 'luck.spend', messageId: m.id, characterId: sheet });
    // Inzwischen weggeschoben: aus der Ferne öffnet der neue Wurf nichts.
    await run(g, { type: 'loot.set', sceneId, id, x: c(9), y: c(0) });
    expect(errors(await spend())).toEqual(['rerollGone']);
    await run(g, { type: 'loot.set', sceneId, id, x: c(1), y: c(0) });
    dice.push(18);
    await spend();
    expect(scene().loot[0]!.state).toBe('open');
  });
});

describe('Verborgene Falle', () => {
  it('Spieler erfahren bis zum Fund nichts: weder ID noch Name noch beim Suchen', async () => {
    const { a, region, search, disarm, scene } = await setup();
    const from = a.messages.length;
    const id = await region(TRAP);
    dice.push(12);
    const miss = messages(await search()).at(-1)!;
    expect(miss.check!.targets[0]!.outcome).toBe('fail');
    // Fehlschlag sieht genauso aus, wenn es nichts zu finden gibt.
    expect(miss.check).not.toHaveProperty('dcHidden');
    const [hidden, unknown] = [await disarm(id), await disarm('gibt-es-nicht')];
    expect(errors(hidden)).toEqual(['notFound']);
    expect(hidden).toEqual(unknown);
    expect(JSON.stringify(a.messages.slice(from))).not.toMatch(
      new RegExp(`${id}|Streng geheim|findDc|disarmDc`),
    );
    dice.push(13);
    const hit = await search();
    expect(messages(hit).at(-1)!.check!.targets[0]!.outcome).toBe('success');
    const [seen] = created<Scene>(hit, 'scene').regions;
    expect(seen).toMatchObject({ id, trap: null, disarm: true });
    expect(JSON.stringify(a.messages.slice(from))).not.toMatch(/findDc|disarmDc/);
    expect(scene().regions[0]!.trap!.armed).toBe(true);
  });

  it('ein frisch verbundener Spieler bekommt Fallen und Gruben auch im Schnappschuss nicht', async () => {
    const { adv, region, chest, scene } = await setup();
    await region(TRAP);
    await region(PIT);
    await chest({ state: 'closed', pickDc: 12 });
    const eve = await joinPlayer(srv.base, adv.inviteToken, 'Eve');
    const e = await Client.connect(srv.base, adv.id, eve);
    expect(e.state.scenes.map((x) => x.id)).toEqual([scene().id]);
    open.push(e);
    expect(JSON.stringify(e.state)).not.toMatch(/Streng geheim|"pit"|findDc|pickDc/);
  });

  it('entschärfen: Erfolg macht sie unschädlich', async () => {
    const { g, region, disarm, move, scene, hp } = await setup();
    const id = await region({ ...TRAP, visible: true });
    expect(errors(await disarm(id))).toEqual(['thingTooFar']);
    await move(c(2), c(0), g);
    dice.push(13);
    const m = messages(await disarm(id)).at(-1)!;
    expect(m.check).toMatchObject({ deed: 'disarm', dcHidden: true });
    expect(m.check).not.toHaveProperty('dc');
    expect(scene().regions[0]!.trap!.armed).toBe(false);
    await move(c(3));
    expect(hp()).toBe(40);
  });

  it('Fehlschlag löst sie an der Figur aus, ohne Wiederwurf', async () => {
    const { a, region, disarm, move, scene, token } = await setup({ inspiration: true });
    const id = await region({ ...TRAP, visible: true });
    await move(c(2));
    dice.push(12);
    const seen = messages(await disarm(id));
    expect(seen.find((m) => m.check)!.check!.targets[0]!.outcome).toBe('fail');
    expect(seen.some((m) => !!m.reroll?.length)).toBe(false);
    expect(seen.find((m) => m.save)!.save!.targets[0]).toMatchObject({
      tokenId: token,
      outcome: 'pending',
    });
    expect(scene().regions[0]!.trap!.armed).toBe(false);
    expect(created<Scene>(a.messages, 'scene').regions[0]).not.toHaveProperty('disarm');
  });

  it('kostet im Kampf die Aktion', async () => {
    const { g, run, token, sheet, region, disarm, move } = await setup();
    const id = await region({ ...TRAP, visible: true, trap: { ...DEFAULT_TRAP, once: false } });
    await move(c(2));
    await run(g, {
      type: 'combat.add',
      entries: [
        { name: 'Alrik', tokenId: token, characterId: sheet, hidden: false, initiative: 9 },
      ],
    });
    await run(g, { type: 'combat.start' });
    dice.push(2);
    expect(errors(await disarm(id))).toEqual([]);
    expect(errors(await disarm(id))).toEqual(['actionSpent']);
  });
});

describe('Verborgene Fallgrube', () => {
  it('geschafft: im Vorbeigehen am Rand stehen geblieben, Grube offen', async () => {
    const { a, region, move, tokenNow, scene, hp } = await setup();
    const from = a.messages.length;
    const id = await region(PIT);
    await a.settle(from, 0);
    expect(JSON.stringify(a.messages.slice(from))).not.toMatch(
      new RegExp(`${id}|Streng geheim|"pit"`),
    );
    dice.push(13);
    const seen = await move(c(6));
    const [target] = messages(seen).findLast((m) => m.save)!.save!.targets;
    // Der Spieler sieht den eigenen Wurf.
    expect(target).toMatchObject({ outcome: 'success', roll: { total: 13 } });
    expect(tokenNow()).toMatchObject({ x: c(2), y: c(0) });
    expect(created<Token>(seen, 'token')).toMatchObject({ x: c(2), y: c(0) });
    expect(scene().regions[0]!.visible).toBe(true);
    expect(hp()).toBe(40);
    const [open] = created<Scene>(seen, 'scene').regions;
    for (const key of ['pit', 'fall']) expect(open).not.toHaveProperty(key);
  });

  it('misslungen ohne Stockwerk darunter: Sturz auf den Grund', async () => {
    const { region, move, tokenNow, hp } = await setup();
    await region(PIT);
    // Rettung 5, Fallhöhe 4 Felder = 6 m: 2W6.
    dice.push(5, 3, 4);
    await move(c(6));
    expect(tokenNow()).toMatchObject({ x: c(3), y: c(0) });
    expect(tokenNow().conditions).toContain('prone');
    expect(hp()).toBe(33);
  });

  it('misslungen mit Stockwerk darunter: Landung dort', async () => {
    const { g, run, sceneId, region, move, tokenNow, hp } = await setup();
    const eg = created<Scene>(
      await run(g, { type: 'floor.add', sceneId, where: 'below', name: 'Unten' }),
      'scene',
    );
    await region(PIT);
    dice.push(5, 3, 4);
    await move(c(6));
    expect(tokenNow().sceneId).not.toBe(sceneId);
    expect(eg.id).toBeTruthy();
    expect(hp()).toBe(33);
  });

  it('Fallen hinter der Grube bleiben scharf, davor lösen sie aus', async () => {
    const { region, move, scene } = await setup();
    await region(PIT);
    const cell = (n: number) => rect(n * CELL, 0, (n + 1) * CELL, CELL);
    await region({ ...TRAP, name: 'davor', points: cell(1) });
    await region({ ...TRAP, name: 'dahinter', points: cell(5) });
    dice.push(5, 5, 20);
    await move(c(6));
    const armed = Object.fromEntries(scene().regions.map((r) => [r.name, r.trap?.armed]));
    expect(armed).toMatchObject({ davor: false, dahinter: true });
  });

  it('wer fliegt oder versteckt ist, verrät sie nicht', async () => {
    const { g, run, region, move, scene, token, makeToken } = await setup();
    await region(PIT);
    await run(g, { type: 'token.update', id: token, conditions: ['flying'] });
    await move(c(6));
    const spy = await makeToken({ name: 'Spion', hidden: true, ownerPlayerId: null });
    await run(g, { type: 'token.move', id: spy, x: c(3), y: c(0) });
    expect(scene().regions[0]!.visible).toBe(false);
  });

  it('im Kampf zählt nur die Strecke bis zum Rand, Wegpunkte dahinter entfallen', async () => {
    const { adv, g, a, run, token, sheet, region, tokenNow } = await setup();
    await region(PIT);
    await run(g, {
      type: 'combat.add',
      entries: [
        { name: 'Alrik', tokenId: token, characterId: sheet, hidden: false, initiative: 9 },
      ],
    });
    await run(g, { type: 'combat.start' });
    dice.push(20);
    const path = [
      { x: c(1), y: c(0) },
      { x: c(5), y: c(0) },
    ];
    expect(errors(await run(a, { type: 'token.move', id: token, x: c(5), y: c(1), path }))).toEqual(
      [],
    );
    expect(tokenNow()).toMatchObject({ x: c(2), y: c(0) });
    // Zwei Felder je 1,5 m.
    expect(getAdventure(srv.db, adv.id)!.combat.combatants[0]!.moved).toBe(3);
  });

  it('Ziehen über Grube oder Falle hinweg lässt sich nicht an der Prüfung vorbeischleusen', async () => {
    const { g, a, run, sceneId, token, region, search, scene, tokenNow } = await setup();
    await region(PIT);
    await run(g, { type: 'walls.update', sceneId, add: [8 * CELL, -50, 8 * CELL, 200] });
    const drag = (x: number, on: boolean) =>
      run(a, { type: 'token.move', id: token, x, y: c(0), drag: on });
    await drag(c(6), true);
    // Mitten im Ziehen gibt es nichts zu suchen.
    expect(errors(await search())).toEqual(['tokenMoving']);
    expect(errors(await drag(c(9), true))).toEqual(['blockedByWall']);
    expect(errors(await drag(c(9), false))).toEqual(['blockedByWall']);
    dice.push(20);
    await drag(c(6), false);
    expect(scene().regions[0]!.visible).toBe(true);
    expect(tokenNow()).toMatchObject({ x: c(2) });
  });

  it('wer auf der Figur sitzt, stürzt ohne Stockwerk darunter ebenfalls', async () => {
    const { g, run, token, region, move, makeToken, tokenNow } = await setup();
    await region(PIT);
    const rider = await makeToken({ name: 'Kobold', ownerPlayerId: null });
    await run(g, { type: 'token.update', id: token, rideable: true });
    expect(errors(await run(g, { type: 'token.mount', ids: [rider], carrierId: token }))).toEqual(
      [],
    );
    dice.push(5);
    await move(c(6));
    expect(tokenNow().conditions).toContain('prone');
    const fallen = tokenNow(rider);
    expect(fallen.conditions).toEqual(['prone']);
    expect(Math.hypot(fallen.x - c(3), fallen.y - c(0))).toBeLessThan(CELL);
    expect(fallen).not.toHaveProperty('carrier');
  });

  it('Suchen deckt sie auf; NSC-Wurf bleibt verdeckt', async () => {
    const { g, a, run, region, search, scene, makeToken } = await setup();
    await region(PIT);
    dice.push(13);
    await search();
    expect(scene().regions[0]!.visible).toBe(true);
    await run(g, {
      type: 'region.save',
      sceneId: scene().id,
      region: { ...scene().regions[0]!, visible: false },
    });
    const orc = await makeToken({ name: 'Ork', y: c(0), x: c(5), ownerPlayerId: null });
    const from = a.messages.length;
    await run(g, { type: 'token.move', id: orc, x: c(3), y: c(0) });
    const seen = messages(await a.settle(from, 0)).findLast((m) => m.save)!;
    expect(seen.save!.targets[0]).toMatchObject({ roll: null, byGm: true });
  });
});
