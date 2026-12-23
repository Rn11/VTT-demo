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
const keys = (list: readonly ServerMessage[]) =>
  messages(list).flatMap((m) => (m.i18n ? [m.i18n.key] : []));
const errors = (list: readonly ServerMessage[]) =>
  list.flatMap((m) => (m.type === 'error' ? [m.code] : []));
const created = <T>(list: readonly ServerMessage[], kind: string): T =>
  list.flatMap((m) => (m.type === 'upsert' && m.kind === kind ? [m.item as T] : [])).at(-1)!;

const CELL = 70;
/** Mitte von Feld n. */
const c = (n: number) => n * CELL + CELL / 2;
/** Felder x0 bis x1 (ausschließlich) der obersten Reihe. */
const cells = (x0: number, x1: number) => [x0, 0, x1, 0, x1, 1, x0, 1].map((n) => n * CELL);

/** Alrik (Spieler Alex) auf Feld (0, 0), jede Probe gewonnen (ST 60). */
async function setup() {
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
  const sceneId = created<Scene>(await run(g, { type: 'scene.create', name: 'Burg' }), 'scene').id;
  const figure = async (name: string, x: number, str: number, owner: string | null) => {
    const sheet = created<Character>(
      await run(g, { type: 'character.create', name, templateId: 'dnd5e', ownerPlayerId: owner }),
      'character',
    ).id;
    const values = { hp: 60, hpMax: 60, str, dex: str, speed: '30 m' };
    await run(g, { type: 'character.update', id: sheet, values });
    const token = created<Token>(
      await run(g, {
        ...{ type: 'token.create', sceneId, name, assetId: null, color: '#666666' },
        ...{ x: c(x), y: c(0), size: 1, hidden: false, ownerPlayerId: owner },
      }),
      'token',
    ).id;
    await run(g, { type: 'token.update', id: token, characterId: sheet });
    return { sheet, token };
  };
  const alrik = await figure('Alrik', 0, 60, ownerPlayerId);
  const scene = () => getOne(srv.db, 'scenes', toScene, sceneId, adv.id)!;
  const tokenNow = (id = alrik.token) => getOne(srv.db, 'tokens', toToken, id, adv.id)!;
  const hp = (id = alrik.sheet) =>
    Number(getOne(srv.db, 'characters', toCharacter, id, adv.id)!.values['hp']);
  const region = async (patch: Partial<Region>, points = cells(3, 4)) => {
    const input = { ...newRegionInput(points, 'Bereich'), ...patch };
    await run(g, { type: 'region.save', sceneId, region: input });
    return scene().regions.at(-1)!.id;
  };
  const move = (x: number, id = alrik.token, who = a) =>
    run(who, { type: 'token.move', id, x: c(x), y: c(0) });
  const raise = (elevation: number, id = alrik.token) =>
    run(g, { type: 'token.elevate', id, elevation });
  /** Ork auf Feld 1 im Kampf; Alrik am Zug. */
  const fight = async () => {
    const orc = await figure('Ork', 1, 1, null);
    const entry = (name: string, f: typeof orc, initiative: number) => ({
      ...{ name, tokenId: f.token, characterId: f.sheet, hidden: false, initiative },
    });
    const entries = [entry('Alrik', alrik, 20), entry('Ork', orc, 5)];
    await run(g, { type: 'combat.add', entries });
    await run(g, { type: 'combat.start' });
    const push = () =>
      run(a, { type: 'combat.maneuver', maneuver: 'shove', mode: 'push', targetId: orc.token });
    return { orc, push };
  };
  return {
    ...{ adv, g, a, run, sceneId, ...alrik, figure, scene, tokenNow, hp },
    ...{ region, move, raise, fight },
  };
}

const OPEN = { effect: 'opening', visible: true, fall: 4 } as const;
const PIT = { ...OPEN, visible: false, pit: DEFAULT_PIT } as const;
const TRAP = { effect: 'trap', visible: false, trap: { ...DEFAULT_TRAP, damage: '' } } as const;

describe('Offene Grube ohne Stockwerk darunter', () => {
  it('Sturz auf den Grund einmal beim Betreten, nicht beim Bewegen darin', async () => {
    const { region, move, tokenNow, hp } = await setup();
    await region(OPEN, cells(3, 6));
    dice.push(5, 4);
    const seen = await move(3);
    expect(keys(seen)).toContain('logFall');
    expect(hp()).toBe(51);
    expect(tokenNow()).toMatchObject({ x: c(3), conditions: ['prone'] });
    expect(keys(await move(5))).not.toContain('logFall');
    expect(hp()).toBe(51);
    // Hinausgeklettert und wieder hinein: neuer Sturz.
    await move(1);
    expect(keys(await move(4))).toContain('logFall');
  });

  it('ohne Fallhöhe, fliegend oder hinweggezogen passiert nichts', async () => {
    const { region, move, run, g, token, hp } = await setup();
    await region(OPEN);
    await move(5);
    await region({ effect: 'opening', visible: true }, cells(6, 7));
    await move(6);
    await run(g, { type: 'token.update', id: token, conditions: ['flying'] });
    await move(3);
    expect(hp()).toBe(60);
  });

  it('Absturz aus der Luft zählt Höhe und Grube zusammen, in einem Sturz', async () => {
    const { region, move, raise, run, g, token, hp } = await setup();
    await region(OPEN);
    await run(g, { type: 'token.update', id: token, conditions: ['flying'] });
    await raise(4);
    await move(3);
    dice.push(1, 1, 1, 1);
    const seen = await run(g, { type: 'token.update', id: token, conditions: [] });
    expect(keys(seen).filter((k) => k === 'logFall')).toHaveLength(1);
    expect(hp()).toBe(56);
  });

  it('wer im Loch vom Pferd steigt, stürzt nicht noch einmal', async () => {
    const { region, move, run, g, token, figure, hp, tokenNow } = await setup();
    const horse = await figure('Pferd', 3, 10, null);
    await run(g, { type: 'token.update', id: horse.token, rideable: true, size: 2 });
    await region(OPEN, cells(3, 6));
    await move(2);
    await run(g, { type: 'token.mount', ids: [token], carrierId: horse.token });
    expect(tokenNow().carrier).toBe(horse.token);
    await run(g, { type: 'token.mount', ids: [token], carrierId: null });
    expect(tokenNow().carrier).toBeUndefined();
    expect(hp()).toBe(60);
  });
});

describe('Erhöhung', () => {
  const LEDGE = { effect: 'ledge', top: 4 } as const;

  it('wer die Fläche verlässt, stürzt; darauf laufen und darunter hindurch nicht', async () => {
    const { region, move, raise, tokenNow, hp } = await setup();
    await region(LEDGE, cells(2, 5));
    await move(2);
    expect(tokenNow().elevation ?? 0).toBe(0);
    await move(1);
    await move(2);
    await raise(4);
    expect(keys(await move(4))).not.toContain('logFall');
    dice.push(3, 3);
    expect(keys(await move(6))).toContain('logFall');
    expect(tokenNow()).toMatchObject({ x: c(6), conditions: ['prone'] });
    expect(tokenNow().elevation ?? 0).toBe(0);
    expect(hp()).toBe(54);
  });

  it('landet auf der niedrigeren Erhöhung daneben; fliegend bleibt oben', async () => {
    const { region, move, raise, tokenNow, run, g, token, hp } = await setup();
    await region(LEDGE, cells(2, 3));
    await region({ effect: 'ledge', top: 2 }, cells(3, 4));
    await move(2);
    await raise(4);
    dice.push(6);
    await move(3);
    expect(tokenNow().elevation).toBe(2);
    expect(hp()).toBe(54);
    await run(g, { type: 'token.update', id: token, conditions: ['flying'] });
    await move(5);
    expect(tokenNow().elevation).toBe(2);
  });

  it('Balkon per Druckplatte abgeschaltet: Wer darauf steht, stürzt', async () => {
    const { region, move, raise, figure, run, g, tokenNow } = await setup();
    const balcony = await region(LEDGE, cells(5, 6));
    const guard = await figure('Wache', 5, 10, null);
    await raise(4, guard.token);
    await region({ effect: 'plate', visible: false, lever: [{ kind: 'region', id: balcony }] });
    await move(3);
    expect(tokenNow(guard.token)).toMatchObject({ conditions: ['prone'] });
    expect(tokenNow(guard.token).elevation ?? 0).toBe(0);
    await run(g, { type: 'history.undo' });
  });
});

describe('Sturz mit Anhang', () => {
  const LEDGE = { effect: 'ledge', top: 4 } as const;

  it('stürzt das Pferd vom Balkon, stürzt auch die Reiterin', async () => {
    const { region, move, raise, run, g, token, figure, tokenNow } = await setup();
    const horse = await figure('Pferd', 1, 10, null);
    await run(g, { type: 'token.update', id: horse.token, rideable: true, size: 2 });
    await region(LEDGE, cells(0, 3));
    await raise(4);
    await raise(4, horse.token);
    await run(g, { type: 'token.mount', ids: [token], carrierId: horse.token });
    expect(tokenNow().carrier).toBe(horse.token);
    const seen = await move(6, horse.token, g);
    expect(keys(seen).filter((k) => k === 'logFall')).toHaveLength(2);
    expect(tokenNow().elevation ?? 0).toBe(0);
    expect(tokenNow(horse.token).elevation ?? 0).toBe(0);
  });

  it('wer gepackt vom Balkon gezerrt wird, stürzt mit', async () => {
    const { region, fight, move, raise, run, a, tokenNow } = await setup();
    const { orc } = await fight();
    await region(LEDGE, cells(0, 2));
    await raise(4);
    await raise(4, orc.token);
    dice.push(20, 1);
    await run(a, { type: 'combat.maneuver', maneuver: 'grapple', targetId: orc.token });
    expect(tokenNow(orc.token).conditions).toContain('grappled');
    await move(5);
    expect(tokenNow().elevation ?? 0).toBe(0);
    expect(tokenNow(orc.token).elevation ?? 0).toBe(0);
  });
});

describe('Wegstoßen', () => {
  it('in eine offene Grube', async () => {
    const { region, fight, tokenNow, hp } = await setup();
    const { orc, push } = await fight();
    await region(OPEN, cells(2, 3));
    dice.push(20, 1, 2, 2);
    expect(keys(await push())).toEqual(expect.arrayContaining(['logShovePush', 'logFall']));
    expect(tokenNow(orc.token)).toMatchObject({ x: c(2), conditions: ['prone'] });
    expect(hp(orc.sheet)).toBe(56);
  });

  it('in eine verborgene Fallgrube: Rettung am Rand, sonst Sturz', async () => {
    const { region, fight, tokenNow, scene } = await setup();
    const { orc, push } = await fight();
    await region(PIT, cells(2, 3));
    dice.push(20, 1, 20);
    expect(keys(await push())).toContain('logPit');
    expect(scene().regions[0]!.visible).toBe(true);
    expect(tokenNow(orc.token)).toMatchObject({ x: c(1), conditions: [] });
  });

  it('auf eine Falle, aber nicht durch einen Teleport', async () => {
    const { region, fight, tokenNow, scene } = await setup();
    const { orc, push } = await fight();
    const goal = await region({ effect: 'teleport' }, cells(9, 10));
    await region({ effect: 'teleport', targetId: goal }, cells(2, 3));
    await region(TRAP, cells(2, 3));
    dice.push(20, 1);
    expect(keys(await push())).toContain('logTrap');
    expect(scene().regions[2]!.trap!.armed).toBe(false);
    expect(tokenNow(orc.token).x).toBe(c(2));
  });

  it('von der Mauer', async () => {
    const { region, fight, tokenNow, raise } = await setup();
    const { orc, push } = await fight();
    await region({ effect: 'ledge', top: 2 }, cells(0, 2));
    await raise(2);
    await raise(2, orc.token);
    dice.push(20, 1);
    expect(keys(await push())).toContain('logFall');
    expect(tokenNow(orc.token).elevation ?? 0).toBe(0);
    expect(tokenNow().elevation).toBe(2);
  });
});

describe('Druckplatte', () => {
  it('schaltet auch im Vorbeigehen, zeigt sich, verrät Spielern aber kein Ziel', async () => {
    const { region, move, run, g, a, sceneId, scene } = await setup();
    await run(g, { type: 'walls.update', sceneId, addDoor: [500, 200, 500, 300] });
    const door = scene().doors[0]!.id;
    const lever = [{ kind: 'door' as const, id: door }];
    await region({ effect: 'plate', visible: false, lever });
    const from = a.messages.length;
    expect(keys(await move(5))).toContain('logPlate');
    expect(scene().doors[0]!.open).toBe(true);
    expect(scene().regions[0]!.visible).toBe(true);
    const seen = JSON.stringify(a.messages.slice(from));
    expect(seen).toContain('"plate"');
    expect(seen).not.toContain('"lever"');
    await move(0);
    expect(scene().doors[0]!.open).toBe(false);
  });

  it('einmalig, fliegend und an sich selbst gehängt', async () => {
    const { region, move, run, g, sceneId, scene, token } = await setup();
    await run(g, { type: 'walls.update', sceneId, addDoor: [500, 200, 500, 300] });
    const lever = [{ kind: 'door' as const, id: scene().doors[0]!.id }];
    const id = await region({ effect: 'plate', visible: false, once: true, lever });
    const self = [...lever, { kind: 'region' as const, id }];
    const plate = { ...scene().regions[0]!, lever: self };
    await run(g, { type: 'region.save', sceneId, region: plate });
    expect(scene().regions[0]!.lever).toEqual(lever);
    await run(g, { type: 'token.elevate', id: token, elevation: 3 });
    await move(5);
    expect(scene().doors[0]!.open).toBe(false);
    await run(g, { type: 'token.elevate', id: token, elevation: 0 });
    await move(1);
    expect(scene().doors[0]!.open).toBe(true);
    expect(scene().regions[0]!.off).toBe(true);
    await move(5);
    expect(scene().doors[0]!.open).toBe(true);
  });

  it('öffnet die Falltür unter der eigenen Figur: ein Sturz, nicht zwei', async () => {
    const { region, move, hp } = await setup();
    const hatch = await region(PIT);
    // Die Falltür liegt unter der Platte: Die Grube bricht zuerst am Rand, darum woanders öffnen.
    await region({ effect: 'plate', visible: false, lever: [{ kind: 'region', id: hatch }] }, [
      ...cells(2, 3),
    ]);
    dice.push(1);
    const seen = await move(2);
    expect(keys(seen)).toContain('logPlate');
    expect(hp()).toBe(60);
    dice.length = 0;
    dice.push(1, 1);
    expect(keys(await move(3)).filter((k) => k === 'logFall')).toHaveLength(1);
    expect(hp()).toBe(58);
  });

  it('Falltür und Platte übereinander: ein Sturz', async () => {
    const { region, move, hp } = await setup();
    const hatch = await region({ ...OPEN, visible: true, off: true });
    await region({ effect: 'plate', visible: false, lever: [{ kind: 'region', id: hatch }] });
    dice.push(1, 1);
    expect(keys(await move(3)).filter((k) => k === 'logFall')).toHaveLength(1);
    expect(hp()).toBe(58);
  });

  it('bleibt in der Szenenkopie mit den neuen Dingen verbunden', async () => {
    const { region, run, g, sceneId, scene } = await setup();
    await run(g, { type: 'walls.update', sceneId, addDoor: [500, 200, 500, 300] });
    await region({ effect: 'plate', lever: [{ kind: 'door', id: scene().doors[0]!.id }] });
    const twin = created<Scene>(
      await run(g, { type: 'scene.copy', id: sceneId, name: 'Zwei', npcs: false }),
      'scene',
    );
    expect(twin.doors[0]!.id).not.toBe(scene().doors[0]!.id);
    expect(twin.regions[0]!.lever).toEqual([{ kind: 'door', id: twin.doors[0]!.id }]);
  });
});

describe('Truhe mit eingebauter Falle', () => {
  const withChest = async (patch: Partial<LootInput> = {}) => {
    const s = await setup();
    const { run, g, a, sceneId, token, scene } = s;
    await run(g, { type: 'character.update', id: s.sheet, values: { dex: 10 } });
    const from = a.messages.length;
    const pile = {
      ...newLootInput(c(1), c(0)),
      ...{ title: 'Truhe', state: 'closed' as const, pickDc: 10 },
      ...{ trap: { ...DEFAULT_TRAP, damage: '2d10' }, ...patch },
    };
    await run(g, { type: 'loot.save', sceneId, pile });
    await a.settle(from, 0);
    const { id } = scene().loot[0]!;
    return {
      ...{ ...s, id, from },
      now: () => scene().loot[0]!,
      seen: () => created<Scene>(a.messages.slice(from), 'scene').loot[0]!,
      crack: () => run(a, { type: 'chest.try', sceneId, id, way: 'pick' }),
      search: () => run(a, { type: 'door.search', tokenId: token }),
      disarm: () => run(a, { type: 'trap.disarm', sceneId, id, tokenId: token }),
    };
  };

  it('geknackt: Truhe offen, Falle trifft; vorher erfahren Spieler nichts', async () => {
    const { a, from, seen, disarm, crack, now, token } = await withChest();
    expect(seen()).toMatchObject({ ways: ['pick'] });
    expect(errors(await disarm())).toEqual(['notFound']);
    expect(JSON.stringify(a.messages.slice(from))).not.toMatch(/"(trap|found|trapped|disarm)"/);
    dice.push(15);
    const log = messages(await crack());
    expect(log.map((m) => m.i18n?.key)).toContain('logTrap');
    expect(log.at(-1)!.save!.targets[0]!.tokenId).toBe(token);
    expect(now()).toMatchObject({ state: 'open', found: true, trap: { armed: false } });
    expect(seen()).not.toHaveProperty('trap');
  });

  it('misslungen geknackt löst nichts aus', async () => {
    const { crack, now } = await withChest();
    dice.push(2);
    expect(keys(await crack())).not.toContain('logTrap');
    expect(now()).toMatchObject({ state: 'closed', trap: { armed: true } });
  });

  it('gesucht, gefunden, entschärft: danach gefahrlos', async () => {
    const { search, seen, disarm, crack, now } = await withChest();
    dice.push(3);
    await search();
    expect(seen()).not.toHaveProperty('trapped');
    dice.push(19);
    await search();
    expect(seen()).toMatchObject({ trapped: true, disarm: true });
    expect(JSON.stringify(seen())).not.toMatch(/Dc|damage/);
    dice.push(19);
    await disarm();
    expect(now()).toMatchObject({ state: 'closed', trap: { armed: false } });
    expect(seen()).not.toHaveProperty('trapped');
    dice.push(19);
    expect(keys(await crack())).not.toContain('logTrap');
    expect(now().state).toBe('open');
  });

  it('Entschärfen misslungen: Falle geht los, Truhe bleibt zu', async () => {
    const { disarm, now } = await withChest({ found: true });
    dice.push(2);
    expect(keys(await disarm())).toContain('logTrap');
    expect(now()).toMatchObject({ state: 'closed', trap: { armed: false } });
  });

  it('per Wiederwurf geöffnet trifft sie auch; unwürfelbarer Schaden wird abgelehnt', async () => {
    const { crack, now, run, g, a, sheet, sceneId } = await withChest();
    await run(g, { type: 'character.update', id: sheet, values: { inspiration: true } });
    dice.push(2);
    const m = messages(await crack()).at(-1)!;
    dice.push(18);
    const seen = await run(a, { type: 'luck.spend', messageId: m.id, characterId: sheet });
    expect(keys(seen)).toContain('logTrap');
    expect(now().state).toBe('open');
    const { ways: _w, ...pile } = now();
    const bad = { ...pile, trap: { ...DEFAULT_TRAP, damage: 'viel' } };
    expect(errors(await run(g, { type: 'loot.save', sceneId, pile: bad }))).toEqual([
      'diceExpression',
    ]);
  });
});

it('Kampfstand übersteht Stoß mit Sturz (Aktion verbraucht, Runde bleibt)', async () => {
  const { region, fight, adv } = await setup();
  const { push } = await fight();
  await region(OPEN, cells(2, 3));
  dice.push(20, 1);
  await push();
  expect(getAdventure(srv.db, adv.id)!.combat).toMatchObject({ active: true, round: 1 });
});
