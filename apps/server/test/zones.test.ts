import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  zoneSpot,
  type Character,
  type ClientMessage,
  type Scene,
  type ServerMessage,
  type Token,
  type ZoneInput,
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

type Upsert = Extract<ServerMessage, { type: 'upsert' }>;
const upserts = (list: ServerMessage[], kind: string) =>
  list.filter((m): m is Upsert => m.type === 'upsert' && m.kind === kind);
const itemOf = <T>(m: ServerMessage) => (m as unknown as { item: T }).item;
const isKind = (kind: string) => (m: ServerMessage) => m.type === 'upsert' && m.kind === kind;
const errorOf = (list: ServerMessage[]) =>
  list.flatMap((m) => (m.type === 'error' ? [m.code] : [])).at(-1);

const ZONES = [
  { name: 'Theke', gap: 'near' },
  { name: 'Tür', gap: 'near' },
  { name: 'Galerie', gap: 'far' },
  { name: 'Hinterhalt', gap: 'far', hidden: true },
] as const;

async function setup(list: ZoneInput[] = [...ZONES]) {
  const gm = await setupGm(srv.base);
  const adv = await createAdventure(gm);
  const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
  const g = await Client.connect(srv.base, adv.id, gm);
  const a = await Client.connect(srv.base, adv.id, alex);
  open.push(g, a);
  const alexId = g.state.players.find((p) => p.name === 'Alex')!.id;
  const shown = a.next((m) => m.type === 'snapshot');
  const made = await g.act({ type: 'scene.create', name: 'Schänke', zones: list }, isKind('scene'));
  await shown;
  const scene = itemOf<Scene>(made);
  const at = (i: number) => zoneSpot(scene.zones![i]!);
  const token = async (name: string, zone: number, more: Partial<Token> = {}) =>
    itemOf<Token>(
      await g.act(
        {
          type: 'token.create',
          sceneId: scene.id,
          name,
          assetId: null,
          color: '#666666',
          size: 1,
          hidden: false,
          ownerPlayerId: null,
          ...at(zone),
          ...more,
        },
        (m) => m.type === 'upsert' && m.kind === 'token' && m.item.name === name,
      ),
    );
  /** Schickt und liefert alles, was danach bei beiden ankam. */
  const run = async (who: Client, msg: ClientMessage) => {
    const [gs, as] = [g.messages.length, a.messages.length];
    who.send(msg);
    return { gm: await g.settle(gs, 50), player: await a.settle(as, 0) };
  };
  const now = async (id: string) => {
    const c = await Client.connect(srv.base, adv.id, gm);
    open.push(c);
    return c.state.tokens.find((t) => t.id === id)!;
  };
  return { g, a, gm, alex, adv, alexId, scene, at, token, run, now };
}

describe('Szene ohne Karte', () => {
  it('Spieler erfahren nichts von verborgenen Gruppen und wer darin steht', async () => {
    const { a, alex, adv, scene, token, run, g, at } = await setup();
    const ghoul = await token('Ghul', 3);
    const wirt = await token('Wirt', 0);
    const sc = a.state.scenes[0]!;
    expect(sc.zones!.map((z) => z.name)).toEqual(['Theke', 'Tür', 'Galerie']);
    expect(sc.zones!.some((z) => 'gap' in z || 'hidden' in z)).toBe(false);
    expect(sc.fog).toEqual({ enabled: false, shapes: [] });
    await a.settle(0, 50);
    const heard = JSON.stringify(a.messages);
    expect(heard).not.toContain('Hinterhalt');
    expect(heard).not.toContain('Ghul');
    expect(heard).toContain('Wirt');

    // In die verborgene Gruppe geschoben: verschwindet, auch bei neuem Verbinden.
    const gone = await run(g, { type: 'token.move', id: wirt.id, ...at(3) });
    expect(gone.player.some((m) => m.type === 'remove' && m.id === wirt.id)).toBe(true);
    const again = await Client.connect(srv.base, adv.id, alex);
    open.push(again);
    expect(again.state.tokens).toEqual([]);

    // Kurz verrückte Figuren bleiben verborgen.
    const spot = at(3);
    const nudge = await run(g, { type: 'token.move', id: ghoul.id, x: spot.x - 60, y: 100 });
    expect(JSON.stringify(nudge.player)).not.toContain('Ghul');

    // Aufgedeckt: Gruppe und Figuren tauchen auf.
    const zones = scene.zones!.map(({ id, name, gap }) => ({ id, name, gap: gap! }));
    const reveal = await run(g, { type: 'zones.save', sceneId: scene.id, zones });
    expect(JSON.stringify(reveal.player)).toContain('Hinterhalt');
    expect(JSON.stringify(reveal.player)).toContain('Ghul');
  });

  it('Verborgenes bleibt verborgen, wenn seine Gruppe wegfällt', async () => {
    const { g, scene, token, run, now, at } = await setup();
    const ghoul = await token('Ghul', 3);
    const zones = scene.zones!.slice(0, 3).map(({ id, name, gap }) => ({ id, name, gap: gap! }));
    const { player } = await run(g, { type: 'zones.save', sceneId: scene.id, zones });
    expect(JSON.stringify(player)).not.toContain('Ghul');
    expect(await now(ghoul.id)).toMatchObject({ hidden: true, ...at(2) });
    // Zurückgenommen: wieder in der verborgenen Gruppe.
    const back = await run(g, { type: 'history.undo' });
    expect(JSON.stringify(back.player)).not.toContain('Ghul');
    expect(await now(ghoul.id)).toMatchObject({ hidden: false, ...at(3) });
  });

  it('Rückgängig nimmt später Dazugekommene mit ihrer Gruppe mit', async () => {
    const { g, scene, run, now } = await setup();
    const [a, b, c, d] = scene.zones!.map(({ id, name, gap, hidden }) => ({
      ...{ id, name, gap: gap! },
      ...(hidden ? { hidden } : {}),
    }));
    // Hinterhalt steht jetzt an zweiter Stelle.
    const { gm: list } = await run(g, {
      type: 'zones.save',
      sceneId: scene.id,
      zones: [a!, d!, b!, c!],
    });
    const next = itemOf<Scene>(upserts(list, 'scene').at(-1)!);
    const spot = zoneSpot(next.zones!.find((z) => z.id === d!.id)!);
    // Gesetzte Monster sind kein eigener Schritt im Verlauf.
    const made = await g.act(
      {
        type: 'compendium.spawn',
        entryId: 'srd-m-goblin',
        sceneId: scene.id,
        ...spot,
        hidden: false,
        assetId: null,
      },
      isKind('token'),
    );
    const goblin = itemOf<Token>(made);
    const undone = await run(g, { type: 'history.undo' });
    expect(JSON.stringify(undone.player)).not.toContain('Goblin');
    expect((await now(goblin.id)).x).toBe(zoneSpot(scene.zones![3]!).x);
  });

  it('Spieler ziehen nur die eigene Figur und nur in bekannte Gruppen', async () => {
    const { a, alexId, token, run, now, at } = await setup();
    const ada = await token('Ada', 0, { ownerPlayerId: alexId });
    const wirt = await token('Wirt', 0);
    await run(a, { type: 'token.move', id: ada.id, ...at(1) });
    expect(await now(ada.id)).toMatchObject(at(1));
    // Knapp daneben: rückt an die Stelle der Gruppe. Zwischenstände zählen nicht.
    await run(a, { type: 'token.move', id: ada.id, x: at(0).x + 40, y: 3 });
    expect(await now(ada.id)).toMatchObject(at(0));
    await run(a, { type: 'token.move', id: ada.id, ...at(1), drag: true });
    expect(await now(ada.id)).toMatchObject(at(0));
    // Verborgene Gruppe: ohne Fehler in die nächste bekannte, nichts verrät sie.
    const blind = await run(a, { type: 'token.move', id: ada.id, ...at(3) });
    expect(errorOf(blind.player)).toBeUndefined();
    expect(await now(ada.id)).toMatchObject(at(2));
    const foreign = await run(a, { type: 'token.move', id: wirt.id, ...at(1) });
    expect(errorOf(foreign.player)).toBe('forbidden');
    const zones = [{ name: 'x', gap: 'near' as const }];
    const { player } = await run(a, { type: 'zones.save', sceneId: ada.sceneId, zones });
    expect(errorOf(player)).toBe('forbidden');
  });

  it('Reichweite folgt den Stufen, Bewegung zählt keine Meter, Weglaufen provoziert', async () => {
    const { g, a, alexId, token, run, now, at } = await setup();
    const sheet = itemOf<Character>(
      await g.act(
        { type: 'character.create', name: 'Ada', templateId: 'dnd5e', ownerPlayerId: alexId },
        isKind('character'),
      ),
    );
    await run(g, { type: 'character.update', id: sheet.id, values: { speed: 9, hp: 20 } });
    const ada = await token('Ada', 0, { ownerPlayerId: alexId });
    await run(g, { type: 'token.update', id: ada.id, characterId: sheet.id });
    const ork = await token('Ork', 0);
    const attack = (range: { melee?: number; normal?: number }): ClientMessage => ({
      type: 'dice.roll',
      expression: '1d20+5',
      label: 'Angriff',
      as: sheet.id,
      attack: { targetIds: [ork.id], damage: '1d6', range },
    });
    expect(errorOf((await run(a, attack({ melee: 1.5 }))).player)).toBeUndefined();

    await run(g, {
      type: 'combat.add',
      entries: [
        { name: 'Ada', tokenId: ada.id, characterId: sheet.id, hidden: false, initiative: 20 },
        { name: 'Ork', tokenId: ork.id, characterId: null, hidden: false, initiative: 5 },
      ],
    } as ClientMessage);
    await run(g, { type: 'combat.start' });
    // Galerie liegt 27 m weit weg: ohne Karte trotzdem ein Schritt.
    const away = await run(a, { type: 'token.move', id: ada.id, ...at(2) });
    expect(errorOf(away.player)).toBeUndefined();
    expect(await now(ada.id)).toMatchObject(at(2));
    expect(JSON.stringify(away.gm)).toContain('logOpportunity');
    expect(errorOf((await run(a, attack({ melee: 1.5 }))).player)).toBe('outOfReach');
    expect(errorOf((await run(a, attack({ normal: 18 }))).player)).toBe('outOfRange');
    expect(errorOf((await run(a, attack({ normal: 30 }))).player)).toBeUndefined();

    // Festgehalten: keine Bewegung.
    await run(g, { type: 'token.update', id: ada.id, conditions: ['restrained'] });
    const stuck = await run(a, { type: 'token.move', id: ada.id, ...at(1) });
    expect(errorOf(stuck.player)).toBe('cannotMove');
    expect(await now(ada.id)).toMatchObject(at(2));
  });

  it('lehnt ab, was eine Karte braucht, und Gruppen auf Szenen mit Karte', async () => {
    const { g, a, scene, run } = await setup();
    const wall = { type: 'walls.update', sceneId: scene.id, add: [0, 0, 100, 0] } as ClientMessage;
    expect(errorOf((await run(g, wall)).gm)).toBe('needsMap');
    const ping = { type: 'map.ping', sceneId: scene.id, x: 5, y: 5 } as const;
    expect(errorOf((await run(a, ping)).player)).toBe('needsMap');
    const map = itemOf<Scene>(
      await g.act({ type: 'scene.create', name: 'Karte' }, isKind('scene')),
    );
    expect(map.zones).toBeUndefined();
    const zones = [{ name: 'x', gap: 'near' as const }];
    const { gm } = await run(g, { type: 'zones.save', sceneId: map.id, zones });
    expect(errorOf(gm)).toBe('needsZones');
  });

  it('Kopie und Export nehmen die Gruppen mit', async () => {
    const { g, gm, adv, scene, token, at } = await setup();
    await token('Ghul', 3);
    const copy = itemOf<Scene>(
      await g.act(
        { type: 'scene.copy', id: scene.id, name: 'Kopie', npcs: true },
        (m) => m.type === 'upsert' && m.kind === 'scene' && m.item.name === 'Kopie',
      ),
    );
    expect(copy.zones).toEqual(scene.zones);
    const zip = await gm.get(`/api/adventures/${adv.id}/export`);
    const form = new FormData();
    form.append('file', new Blob([await zip.raw.arrayBuffer()]), 'a.zip');
    const imported = await gm.post('/api/import', form);
    expect(imported.status).toBeLessThan(300);
    const c = await Client.connect(srv.base, imported.json.adventure.id, gm);
    open.push(c);
    const back = c.state.scenes.find((s) => s.name === 'Schänke')!;
    expect(back.zones!.map(({ name, at: spot, hidden }) => [name, spot, hidden])).toEqual(
      scene.zones!.map(({ name, at: spot, hidden }) => [name, spot, hidden]),
    );
    expect(c.state.tokens.find((t) => t.sceneId === back.id)).toMatchObject(at(3));
  });

  it('Auf- und Absteigen bleibt in der Gruppe, auch neben einer verborgenen', async () => {
    const { a, g, token, run, now, at } = await setup([
      { name: 'Vorn', gap: 'near' },
      { name: 'Geheim', gap: 'beside', hidden: true },
      { name: 'Hinten', gap: 'beside' },
    ]);
    const cart = await token('Karren', 1, { size: 3 });
    const spy = await token('Spitzel', 1);
    const guard = await token('Wache', 1);
    const riders = [spy.id, guard.id];
    await run(g, { type: 'token.mount', ids: riders, carrierId: cart.id });
    expect(await now(guard.id)).toMatchObject({ carrier: cart.id, ...at(1) });
    await run(g, { type: 'token.mount', ids: riders, carrierId: null });
    expect(await now(spy.id)).toMatchObject(at(1));
    expect((await now(spy.id)).carrier).toBeUndefined();
    // Allein in die Gruppe daneben gezogen: abgestiegen, obwohl der Karren so breit ist.
    await run(g, { type: 'token.mount', ids: [guard.id], carrierId: cart.id });
    await run(g, { type: 'token.update', id: guard.id, hidden: true });
    await run(g, { type: 'token.move', id: guard.id, ...at(2) });
    expect((await now(guard.id)).carrier).toBeUndefined();
    const heard = JSON.stringify(a.messages);
    for (const name of ['Karren', 'Spitzel', 'Wache', 'Geheim']) expect(heard).not.toContain(name);
  });

  it('Zurücknehmen führt nach einem Umbau nicht in eine falsche Gruppe', async () => {
    const { a, g, alexId, scene, token, run, now, at } = await setup();
    const ada = await token('Ada', 0, { ownerPlayerId: alexId });
    await run(a, { type: 'token.move', id: ada.id, ...at(1) });
    await run(a, { type: 'token.move', id: ada.id, ...at(0) });
    const [first, ...rest] = scene.zones!.map(({ id, name }) => ({
      id,
      name,
      gap: 'far' as const,
    }));
    await run(g, { type: 'zones.save', sceneId: scene.id, zones: [first!, ...rest] });
    const { player } = await run(a, { type: 'token.undoMove', id: ada.id });
    expect(errorOf(player)).toBe('nothingToUndo');
    expect(await now(ada.id)).toMatchObject(at(0));
  });
});
