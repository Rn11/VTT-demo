import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  newRegionInput,
  type ClientMessage,
  type Combat,
  type Region,
  type Scene,
  type ServerMessage,
  type Snapshot,
  type Token,
} from '@vtt/shared';
import { Client, createAdventure, joinPlayer, setupGm, startServer, type Server } from './helpers';

let srv: Server;
const open: Client[] = [];
beforeEach(async () => {
  srv = await startServer();
});
afterEach(async () => {
  open.splice(0).forEach((c) => c.close());
  await srv.close();
});

const tokOf = (m: ServerMessage): Token | null =>
  m.type === 'upsert' && m.kind === 'token' ? (m.item as Token) : null;
const sceneOf = (m: ServerMessage): Scene | null =>
  m.type === 'upsert' && m.kind === 'scene' ? (m.item as Scene) : null;
const errorOf = (seen: readonly ServerMessage[]) =>
  seen.flatMap((m) => (m.type === 'error' ? [m.code] : []))[0];
const lastOf = (seen: readonly ServerMessage[], id: string) =>
  seen.map(tokOf).findLast((t) => t?.id === id);
const combatOf = (seen: readonly ServerMessage[]) =>
  seen.flatMap((m) => (m.type === 'combat' ? [m.state as Combat] : [])).at(-1);
const G = 100;
const cell = (c: number, r: number) => ({ x: (c + 0.5) * G, y: (r + 0.5) * G });

async function setup() {
  const gm = await setupGm(srv.base);
  const adv = await createAdventure(gm);
  const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
  const bea = await joinPlayer(srv.base, adv.inviteToken, 'Bea');
  const g = await Client.connect(srv.base, adv.id, gm);
  const a = await Client.connect(srv.base, adv.id, alex);
  const b = await Client.connect(srv.base, adv.id, bea);
  open.push(g, a, b);
  const made = sceneOf(await g.act({ type: 'scene.create', name: 'Feld' }, (m) => !!sceneOf(m)))!;
  /** Aktion ausführen; liefert, was `c` und was die SL danach sieht. */
  const run = async (c: Client, msg: ClientMessage) => {
    const [from, fromGm] = [c.messages.length, g.messages.length];
    c.send(msg);
    const own = await c.settle(from);
    return { own, gm: c === g ? own : await g.settle(fromGm), error: errorOf(own) };
  };
  await run(g, { type: 'scene.update', id: made.id, gridSize: G });
  const token = async (name: string, at: { x: number; y: number }, over: object = {}) =>
    tokOf(
      await g.act(
        {
          type: 'token.create',
          sceneId: made.id,
          name,
          assetId: null,
          color: '#aa3333',
          ...at,
          size: 1,
          hidden: false,
          ownerPlayerId: null,
          ...over,
        },
        (m) => tokOf(m)?.name === name,
      ),
    )!;
  const ada = await token('Ada', cell(3, 4), { ownerPlayerId: a.state.me.playerId });
  const bo = await token('Bo', cell(3, 5), { ownerPlayerId: b.state.me.playerId });
  // Großes Pferd: Mitte auf einer Gitterkreuzung.
  const horse = await token('Pferd', { x: 500, y: 500 }, { size: 2 });
  const allow = () => run(g, { type: 'token.update', id: horse.id, rideable: true });
  const mount = (c: Client, ids: string[], carrierId: string | null) =>
    run(c, { type: 'token.mount', ids, carrierId });
  const state = async (c = g) => {
    const fresh = await Client.connect(srv.base, adv.id, c === g ? gm : c === a ? alex : bea);
    const s = fresh.state as Snapshot;
    fresh.close();
    return Object.fromEntries(s.tokens.map((t) => [t.name, t]));
  };
  return { g, a, b, scene: made, ada, bo, horse, token, run, mount, allow, state };
}

describe('Aufsteigen und mitziehen', () => {
  it('SL setzt auf, Reiter zieht mit; Absteigen setzt daneben', async () => {
    const { g, ada, horse, run, mount, state } = await setup();
    await mount(g, [ada.id], horse.id);
    expect((await state()).Ada).toMatchObject({ x: 500, y: 500, carrier: horse.id });
    await run(g, { type: 'token.move', id: horse.id, x: 800, y: 600 });
    expect((await state()).Ada).toMatchObject({ x: 800, y: 600, carrier: horse.id });
    await mount(g, [ada.id], null);
    const { Ada } = await state();
    expect(Ada!.carrier).toBeUndefined();
    expect(Math.max(Math.abs(Ada!.x - 800), Math.abs(Ada!.y - 600))).toBe(150);
    expect([Ada!.x % G, Ada!.y % G]).toEqual([50, 50]);
  });

  it('Spieler steigt nur auf freigegebene Reittiere direkt daneben und lenkt sie dann', async () => {
    const { a, b, ada, bo, horse, run, mount, allow, state } = await setup();
    expect((await mount(a, [ada.id], horse.id)).error).toBe('forbidden');
    await allow();
    expect((await run(a, { type: 'token.move', id: horse.id, x: 600, y: 500 })).error).toBe(
      'forbidden',
    );
    await run(a, { type: 'token.move', id: ada.id, ...cell(1, 4) });
    expect((await mount(a, [ada.id], horse.id)).error).toBe('mountTooFar');
    await run(a, { type: 'token.move', id: ada.id, ...cell(3, 4) });
    expect((await mount(a, [bo.id], horse.id)).error).toBe('forbidden');
    expect((await mount(a, [ada.id], horse.id)).error).toBeUndefined();
    expect((await run(a, { type: 'token.move', id: horse.id, x: 600, y: 500 })).error).toBe(
      undefined,
    );
    expect(await state()).toMatchObject({ Ada: { x: 600 }, Pferd: { x: 600 }, Bo: { x: 350 } });
    // Bea sitzt nicht darauf.
    expect((await run(b, { type: 'token.move', id: horse.id, x: 700, y: 500 })).error).toBe(
      'forbidden',
    );
  });

  it('hebt bewusstlose Mitspieler auf und setzt sie wieder ab', async () => {
    const { g, a, b, ada, bo, run, mount, state } = await setup();
    expect((await mount(a, [bo.id], ada.id)).error).toBe('forbidden');
    await run(g, { type: 'token.update', id: bo.id, conditions: ['unconscious'] });
    expect((await mount(a, [bo.id], ada.id)).error).toBeUndefined();
    await run(a, { type: 'token.move', id: ada.id, ...cell(1, 1) });
    expect((await state()).Bo).toMatchObject({ x: 185, y: 115, carrier: ada.id });
    // Auch der Getragene selbst darf absteigen, sobald er mag.
    expect((await mount(b, [bo.id], null)).error).toBeUndefined();
    expect((await state()).Bo!.carrier).toBeUndefined();
  });

  it('Herunterziehen steigt ab, Verschieben auf dem Träger nicht', async () => {
    const { g, ada, horse, run, mount, state } = await setup();
    await mount(g, [ada.id], horse.id);
    await run(g, { type: 'token.move', id: ada.id, x: 550, y: 450 });
    expect((await state()).Ada).toMatchObject({ x: 550, y: 450, carrier: horse.id });
    await run(g, { type: 'token.move', id: ada.id, ...cell(7, 4) });
    expect((await state()).Ada!.carrier).toBeUndefined();
    // Zurücknehmen setzt wieder auf.
    await run(g, { type: 'token.undoMove', id: ada.id });
    expect((await state()).Ada).toMatchObject({ x: 550, y: 450, carrier: horse.id });
  });

  it('keine Kreise; Boot trägt Pferd samt Reiter', async () => {
    const { g, ada, horse, token, run, mount, state } = await setup();
    const boat = await token('Boot', { x: 1050, y: 550 }, { size: 5 });
    await mount(g, [ada.id], horse.id);
    await mount(g, [horse.id, ada.id], boat.id);
    expect((await mount(g, [boat.id], ada.id)).error).toBe('forbidden');
    const before = await state();
    expect(before.Ada!.carrier).toBe(horse.id);
    expect(before.Pferd!.carrier).toBe(boat.id);
    await run(g, { type: 'token.move', id: boat.id, x: 1050, y: 850 });
    const after = await state();
    for (const n of ['Ada', 'Pferd', 'Boot']) {
      expect(after[n]).toMatchObject({ x: before[n]!.x, y: before[n]!.y + 300 });
    }
  });

  it('Gruppe zieht Reiter nicht doppelt; Rückgängig stellt alles her', async () => {
    const { g, ada, bo, horse, run, mount, state } = await setup();
    await mount(g, [ada.id], horse.id);
    await run(g, {
      type: 'token.moveMany',
      moves: [
        { id: ada.id, x: 700, y: 500 },
        { id: horse.id, x: 700, y: 500 },
        { id: bo.id, x: 550, y: 550 },
      ],
    });
    expect(await state()).toMatchObject({
      Ada: { x: 700, y: 500, carrier: horse.id },
      Pferd: { x: 700 },
      Bo: { x: 550 },
    });
    await run(g, { type: 'history.undo' });
    expect(await state()).toMatchObject({ Ada: { x: 500, carrier: horse.id }, Pferd: { x: 500 } });
    await run(g, { type: 'token.delete', id: horse.id });
    expect((await state()).Ada!.carrier).toBeUndefined();
    await run(g, { type: 'history.undo' });
    expect(await state()).toMatchObject({ Ada: { carrier: horse.id }, Pferd: { size: 2 } });
  });

  it('kein Fernlenken: Zurücknehmen und Zwischenstände lösen vom Reittier', async () => {
    const { a, ada, horse, run, mount, allow, state } = await setup();
    await allow();
    // Genau auf den Sitzplatz laufen, aufsteigen (Stelle bleibt), dann zurücknehmen.
    await run(a, { type: 'token.move', id: ada.id, x: 500, y: 500 });
    await mount(a, [ada.id], horse.id);
    await run(a, { type: 'token.undoMove', id: ada.id });
    expect((await state()).Ada).toMatchObject(cell(3, 4));
    expect((await state()).Ada!.carrier).toBeUndefined();
    await mount(a, [ada.id], horse.id);
    await run(a, { type: 'token.move', id: ada.id, x: 1500, y: 500, drag: true });
    const steer = await run(a, { type: 'token.move', id: horse.id, x: 600, y: 500 });
    expect(steer.error).toBe('forbidden');
  });

  it('Absteigen auf dem Balkon bleibt auf dem Balkon', async () => {
    const { g, ada, horse, run, mount, state } = await setup();
    await mount(g, [ada.id], horse.id);
    await run(g, { type: 'token.elevate', id: horse.id, elevation: 4 });
    await mount(g, [ada.id], null);
    expect((await state()).Ada).toMatchObject({ elevation: 4, conditions: [] });
  });

  it('abgelehnter Zug schickt auch den Reiter zurück', async () => {
    const { g, a, scene, ada, horse, run, mount, allow } = await setup();
    await allow();
    await mount(a, [ada.id], horse.id);
    await run(g, { type: 'walls.update', sceneId: scene.id, add: [700, 100, 700, 900] });
    const no = await run(a, { type: 'token.move', id: horse.id, x: 900, y: 500 });
    expect(no.error).toBe('blockedByWall');
    expect(lastOf(no.own, ada.id)).toMatchObject({ x: 500, y: 500 });
  });

  it('kopiert Reiter und Reittier zusammen', async () => {
    const { g, scene, horse, token, run, mount, state } = await setup();
    const orc = await token('Ork', cell(6, 4));
    await mount(g, [orc.id], horse.id);
    await run(g, {
      type: 'token.paste',
      sceneId: scene.id,
      copies: [
        { id: orc.id, x: 900, y: 900 },
        { id: horse.id, x: 900, y: 900 },
      ],
    });
    const s = await state();
    expect(s['Ork 2']!.carrier).toBe(s['Pferd 2']!.id);
    await run(g, {
      type: 'token.paste',
      sceneId: scene.id,
      copies: [{ id: orc.id, x: 1200, y: 900 }],
    });
    expect((await state())['Ork 3']!.carrier).toBeUndefined();
  });

  it('Höhe, Wand: Reiter steigt mit und bleibt auf der Seite des Reittiers', async () => {
    const { g, scene, ada, bo, horse, run, mount, state } = await setup();
    await mount(g, [ada.id, bo.id], horse.id);
    const seat = (await state()).Bo!;
    expect(seat).toMatchObject({ x: 500, y: 450 });
    await run(g, { type: 'token.elevate', id: horse.id, elevation: 3 });
    expect((await state()).Bo!.elevation).toBe(3);
    await run(g, { type: 'token.elevate', id: horse.id, elevation: 0 });
    // Wand knapp über der neuen Mitte, zwischen ihr und Bos Platz.
    await run(g, { type: 'walls.update', sceneId: scene.id, add: [800, 480, 1000, 480] });
    await run(g, { type: 'token.move', id: horse.id, x: 900, y: 500 });
    expect((await state()).Bo).toMatchObject({ x: 900, y: 500 });
  });
});

describe('Kampf', () => {
  async function fight() {
    const s = await setup();
    const { g, a, ada, horse, run, allow } = s;
    await allow();
    const sheet = async (name: string, tokenId: string, speed: number, ownerPlayerId?: string) => {
      const seen = (
        await run(g, {
          type: 'character.create',
          name,
          templateId: 'dnd5e',
          ownerPlayerId: ownerPlayerId ?? null,
        } as ClientMessage)
      ).gm;
      const c = seen.flatMap((m) =>
        m.type === 'upsert' && m.kind === 'character' ? [m.item as { id: string }] : [],
      )[0]!;
      await run(g, { type: 'character.update', id: c.id, values: { speed } } as ClientMessage);
      await run(g, { type: 'token.update', id: tokenId, characterId: c.id });
    };
    await sheet('Ada', ada.id, 9, a.state.me.playerId!);
    await sheet('Pferd', horse.id, 18);
    await run(g, {
      type: 'combat.add',
      entries: [{ name: 'Ada', tokenId: ada.id, characterId: null, hidden: false, initiative: 10 }],
    });
    await run(g, { type: 'combat.start' });
    return s;
  }

  it('Aufsteigen kostet die halbe Rate, danach zählt die des Reittiers', async () => {
    const { a, ada, horse, run, mount, state } = await fight();
    const up = await mount(a, [ada.id], horse.id);
    expect(up.error).toBeUndefined();
    expect(combatOf(up.gm)!.combatants[0]).toMatchObject({ moved: 4.5 });
    const ride = await run(a, { type: 'token.move', id: horse.id, x: 1500, y: 500 });
    expect(ride.error).toBeUndefined();
    expect(combatOf(ride.gm)!.combatants[0]).toMatchObject({ moved: 4.5, rode: 15 });
    // 3 m übrig, 6 m gewollt: Pferd und Reiterin bleiben stehen.
    const far = await run(a, { type: 'token.move', id: horse.id, x: 1500, y: 900 });
    expect(far.error).toBe('movementExceeded');
    expect(await state()).toMatchObject({ Ada: { y: 500 }, Pferd: { y: 500 } });
    // Absteigen kostet noch einmal die Hälfte; ein drittes Mal geht nicht.
    expect((await mount(a, [ada.id], null)).error).toBeUndefined();
    expect((await mount(a, [ada.id], horse.id)).error).toBe('movementExceeded');
  });

  it('Zurücknehmen schreibt die Strecke dem Ritt gut', async () => {
    const { a, ada, horse, run, mount } = await fight();
    await mount(a, [ada.id], horse.id);
    await run(a, { type: 'token.move', id: horse.id, x: 1000, y: 500 });
    const back = await run(a, { type: 'token.undoMove', id: horse.id });
    expect(combatOf(back.gm)!.combatants[0]).toMatchObject({ moved: 4.5, rode: 0 });
  });
});

describe('Regionen und Stockwerke', () => {
  const rect = (x0: number, y0: number, x1: number, y1: number) => [x0, y0, x1, y0, x1, y1, x0, y1];

  it('Reiter kommt mit über die Treppe, sein Spieler folgt', async () => {
    const { g, a, scene, ada, horse, run, mount, allow } = await setup();
    await allow();
    const eg = (
      await run(g, { type: 'floor.add', sceneId: scene.id, where: 'below', name: 'Unten' })
    ).gm
      .map(sceneOf)
      .find((s) => s?.name === 'Unten')!;
    const region = async (sceneId: string, patch: Partial<Region>, points: number[]) =>
      (
        await run(g, {
          type: 'region.save',
          sceneId,
          region: { ...newRegionInput(points, 'R'), ...patch },
        })
      ).gm
        .map(sceneOf)
        .findLast((s) => s?.id === sceneId)!
        .regions.at(-1)!;
    const down = await region(eg.id, {}, rect(200, 200, 600, 600));
    await region(scene.id, { effect: 'teleport', targetId: down.id }, rect(700, 400, 900, 600));
    await mount(a, [ada.id], horse.id);
    const seen = await run(a, { type: 'token.move', id: horse.id, x: 800, y: 500 });
    expect(seen.error).toBeUndefined();
    const [r, h] = [lastOf(seen.gm, ada.id)!, lastOf(seen.gm, horse.id)!];
    expect(r).toMatchObject({ sceneId: eg.id, carrier: horse.id, x: h.x, y: h.y });
    expect(h.sceneId).toBe(eg.id);
    const snap = seen.own.flatMap((m) => (m.type === 'snapshot' ? [m.state] : [])).at(-1);
    expect(snap?.adventure.activeSceneId).toBe(eg.id);
  });
});

describe('Sichtbarkeit', () => {
  it('verborgener Träger verrät sich nicht, auch nicht durch das Aufdecken', async () => {
    const { g, b, ada, horse, run, mount, state } = await setup();
    await run(g, { type: 'token.update', id: horse.id, hidden: true });
    await mount(g, [ada.id], horse.id);
    expect((await state(b)).Ada!.carrier).toBeUndefined();
    expect(JSON.stringify(b.messages.filter((m) => m.type === 'upsert'))).not.toContain(
      `"carrier":"${horse.id}"`,
    );
    const from = b.messages.length;
    await run(g, { type: 'token.update', id: horse.id, hidden: false });
    expect(lastOf(await b.settle(from), ada.id)!.carrier).toBe(horse.id);
  });
});
