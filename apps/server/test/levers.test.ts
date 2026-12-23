import sharp from 'sharp';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  LIGHT_PRESETS,
  newRegionInput,
  type ClientMessage,
  type LeverTarget,
  type Prefab,
  type PropPatch,
  type Region,
  type Scene,
  type ServerMessage,
  type Token,
} from '@vtt/shared';
import { adventureJson } from '../src/exporter';
import { copyAdventure } from '../src/adventureCopy';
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

const itemsOf = <T>(messages: ServerMessage[], kind: string): T[] =>
  messages.flatMap((m) => (m.type === 'upsert' && m.kind === kind ? [m.item as T] : []));
const sceneIn = (messages: ServerMessage[]) => itemsOf<Scene>(messages, 'scene').at(-1);
const codeOf = (list: ServerMessage[]) =>
  list.flatMap((m) => (m.type === 'error' ? [m.code] : []))[0];

async function setup() {
  const gm = await setupGm(srv.base);
  const adv = await createAdventure(gm);
  const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
  const png = await sharp({ create: { width: 20, height: 20, channels: 3, background: '#a52' } })
    .png()
    .toBuffer();
  const form = new FormData();
  form.append('file', new Blob([new Uint8Array(png)], { type: 'image/png' }), 'hebel.png');
  const assetId = (await gm.request('POST', `/api/adventures/${adv.id}/assets`, form)).json.asset
    .id as string;
  const g = await Client.connect(srv.base, adv.id, gm);
  open.push(g);
  const isScene = (m: ServerMessage) => m.type === 'upsert' && m.kind === 'scene';
  const made = await g.act({ type: 'scene.create', name: 'Halle' }, isScene);
  const sceneId = itemsOf<Scene>([made], 'scene')[0]!.id;
  await g.act({ type: 'scene.update', id: sceneId, gridSize: 50 }, isScene);
  g.send({ type: 'scene.activate', id: sceneId });
  await g.settle(g.messages.length);
  const a = await Client.connect(srv.base, adv.id, alex);
  open.push(a);
  const by = (who: Client) => async (msg: ClientMessage) => {
    const [from, fromA] = [g.messages.length, a.messages.length];
    who.send(msg);
    await who.settle(who === g ? from : fromA);
    await (who === g ? a : g).settle(who === g ? fromA : from);
    return { gm: g.messages.slice(from), player: a.messages.slice(fromA) };
  };
  const [run, play] = [by(g), by(a)];
  const now = () =>
    JSON.parse(
      JSON.stringify(srv.db.prepare('SELECT * FROM scenes WHERE id = ?').get(sceneId)),
      (k, v) => (['doors', 'lights', 'regions', 'props'].includes(k) ? JSON.parse(v) : v),
    ) as Pick<Scene, 'doors' | 'lights' | 'regions' | 'props'>;
  const token = async (x: number, y: number, owner: string | null = a.state.me.playerId!) =>
    itemsOf<Token>(
      (
        await run({
          type: 'token.create',
          ...{ sceneId, name: 'Held', assetId: null, color: '#aa3333', x, y, size: 1 },
          ...{ hidden: false, ownerPlayerId: owner },
        })
      ).gm,
      'token',
    )[0]!;
  /** Hebel bei (200, 200), Tür rechts daneben, Licht und Region. */
  const wire = async (patch: PropPatch = { usable: true }) => {
    await run({ type: 'prop.add', sceneId, assetId, x: 200, y: 200 });
    await run({ type: 'walls.update', sceneId, addDoor: [600, 0, 600, 100], doorLocked: true });
    await run({ type: 'light.add', sceneId, x: 900, y: 900, look: LIGHT_PRESETS.torch });
    const points = [700, 700, 800, 700, 800, 800];
    await run({ type: 'region.save', sceneId, region: newRegionInput(points, 'Sumpf') });
    const s = now();
    const lever: LeverTarget[] = [
      { kind: 'door', id: s.doors[0]!.id },
      { kind: 'light', id: s.lights[0]!.id },
      { kind: 'region', id: s.regions[0]!.id },
    ];
    const id = s.props[0]!.id;
    const done = await run({ type: 'prop.update', sceneId, id, patch: { lever, ...patch } });
    return { id, done };
  };
  const use = (id: string): ClientMessage => ({ type: 'prop.use', sceneId, id });
  return { gm, adv, g, a, run, play, now, token, wire, use, sceneId };
}

describe('Hebel', () => {
  it('Spieler legt Tür, Licht und Region um, ohne zu erfahren, woran der Hebel hängt', async () => {
    const { wire, token, play, now, use } = await setup();
    const { id, done } = await wire();
    const shown = sceneIn(done.player)!.props[0]!;
    expect(shown.usable).toBe(true);
    expect(shown).not.toHaveProperty('lever');
    await token(150, 200);
    const pulled = await play(use(id));
    expect(codeOf(pulled.player)).toBeUndefined();
    expect(now().doors[0]!.open).toBe(true);
    expect(now().lights[0]!.on).toBe(false);
    expect(now().regions[0]!.off).toBe(true);
    expect(JSON.stringify(pulled.player)).not.toContain('"lever"');
    expect(JSON.stringify(pulled.player)).not.toContain('Sumpf');
    // Zweiter Zug: alles zurück, das Schloss ist wieder zu.
    await play(use(id));
    expect(now().doors[0]).toMatchObject({ open: false, locked: true });
    expect(now().lights[0]!.on).toBe(true);
    expect(now().regions[0]!.off).toBeUndefined();
  });

  it('lehnt Entferntes, Nichtfreigegebenes, Verborgenes und Bearbeiten durch Spieler ab', async () => {
    const { wire, token, play, run, now, use, sceneId } = await setup();
    const { id } = await wire();
    const hero = await token(700, 200);
    expect(codeOf((await play(use(id))).player)).toBe('thingTooFar');
    await run({ type: 'token.move', id: hero.id, x: 150, y: 200 });
    const set = (patch: PropPatch) => run({ type: 'prop.update', sceneId, id, patch });
    await set({ usable: false });
    expect(codeOf((await play(use(id))).player)).toBe('notFound');
    await set({ usable: true, visible: false });
    expect(codeOf((await play(use(id))).player)).toBe('notFound');
    await set({ visible: true });
    const patch = { lever: [] };
    const edit = await play({ type: 'prop.update', sceneId, id, patch });
    expect(codeOf(edit.player)).toBe('forbidden');
    await run({ type: 'token.update', id: hero.id, conditions: ['unconscious'] });
    expect(codeOf((await play(use(id))).player)).toBe('forbidden');
    expect(now().doors[0]!.open).toBe(false);
  });

  it('ruht bei angehaltenem Spiel, im Nebel und hinter einer Wand', async () => {
    const { wire, token, play, run, now, use, sceneId } = await setup();
    const { id } = await wire();
    await token(100, 200);
    await run({ type: 'game.pause', paused: true });
    expect(codeOf((await play(use(id))).player)).toBe('gamePaused');
    await run({ type: 'game.pause', paused: false });
    await run({ type: 'fog.update', sceneId, enabled: true, reset: 'hide' });
    expect(codeOf((await play(use(id))).player)).toBe('notFound');
    await run({ type: 'fog.update', sceneId, enabled: false });
    await run({ type: 'walls.update', sceneId, add: [125, 0, 125, 400] });
    expect(codeOf((await play(use(id))).player)).toBe('thingTooFar');
    expect(now().doors[0]!.open).toBe(false);
  });

  it('SL schaltet ohne Freigabe und Figur und nimmt es in einem Schritt zurück', async () => {
    const { wire, run, now, use, sceneId } = await setup();
    const { id } = await wire({ usable: false });
    await run(use(id));
    expect(now().doors[0]!.open).toBe(true);
    await run({ type: 'history.undo' });
    expect(now().doors[0]).toMatchObject({ open: false, locked: true });
    expect(now().lights[0]!.on).toBe(true);
    // Ohne zweites Bild und ohne Ziel gibt es nichts zu bedienen; fremde Ziele fallen weg.
    const patch: PropPatch = { lever: [{ kind: 'door', id: 'fremd' }] };
    await run({ type: 'prop.update', sceneId, id, patch });
    expect(now().props[0]!.lever).toEqual([]);
    expect(codeOf((await run(use(id))).gm)).toBe('notFound');
  });

  it('Falltür: Wer darauf steht, stürzt ins Stockwerk darunter', async () => {
    const { run, token, now, use, sceneId, wire } = await setup();
    const { id } = await wire();
    const below = await run({ type: 'floor.add', sceneId, where: 'below', name: 'Keller' });
    const cellar = itemsOf<Scene>(below.gm, 'scene').find((s) => s.name === 'Keller')!;
    const points = [300, 300, 400, 300, 400, 400, 300, 400];
    const hatch = {
      ...newRegionInput(points, 'Falltür'),
      ...{ effect: 'opening' as const, visible: false, fall: 2 },
      pit: { ability: 'dex' as const, dc: 10 },
    };
    await run({ type: 'region.save', sceneId, region: hatch });
    const goblin = await token(350, 350, null);
    const lever: LeverTarget[] = [{ kind: 'region', id: now().regions[1]!.id }];
    await run({ type: 'prop.update', sceneId, id, patch: { lever } });
    const pulled = await run(use(id));
    expect(now().regions[1]!.visible).toBe(true);
    const at = itemsOf<Token>(pulled.gm, 'token').filter((t) => t.id === goblin.id);
    expect(at.at(-1)!.sceneId).toBe(cellar.id);
  });

  it('Fallgrube ohne Stockwerk darunter: Sturz auf den Grund, wer fliegt, bleibt oben', async () => {
    const { run, token, now, use, sceneId, wire } = await setup();
    const { id } = await wire();
    const points = [300, 300, 400, 300, 400, 400, 300, 400];
    const pit = { ability: 'dex' as const, dc: 10 };
    const hatch = { effect: 'opening' as const, visible: false, fall: 2, pit };
    const region = { ...newRegionInput(points, 'Grube'), ...hatch };
    await run({ type: 'region.save', sceneId, region });
    const goblin = await token(350, 350, null);
    const bat = await token(320, 320, null);
    await run({ type: 'token.update', id: bat.id, conditions: ['flying'] });
    const lever: LeverTarget[] = [{ kind: 'region', id: now().regions[1]!.id }];
    await run({ type: 'prop.update', sceneId, id, patch: { lever } });
    const { gm } = await run(use(id));
    const falls = gm.filter((m) => JSON.stringify(m).includes('logFall'));
    expect(falls).toHaveLength(1);
    expect(itemsOf<Token>(gm, 'token').find((t) => t.id === goblin.id)!.conditions).toContain(
      'prone',
    );
    // Gelöschtes Ziel: Hebel ohne Wirkung, Spieler sehen ihn nicht mehr als bedienbar.
    const regionId = now().regions[1]!.id;
    const gone = await run({ type: 'region.remove', sceneId, id: regionId });
    expect(sceneIn(gone.player)!.props[0]).not.toHaveProperty('usable');
    expect(codeOf((await run(use(id))).gm)).toBe('notFound');
  });

  it('Hebel hängen nach Szenenkopie, Export und Abenteuerkopie an den neuen Dingen', async () => {
    const { wire, run, adv, sceneId, now } = await setup();
    await wire();
    const check = (s: Pick<Scene, 'doors' | 'lights' | 'regions' | 'props'>) => {
      const ids = s.props[0]!.lever!.map((x) => x.id);
      expect(ids).toEqual([s.doors[0]!.id, s.lights[0]!.id, s.regions[0]!.id]);
      expect(ids[0]).not.toBe(now().doors[0]!.id);
      expect(s.props[0]!.usable).toBe(true);
    };
    const twin = await run({ type: 'scene.copy', id: sceneId, name: 'Halle 2', npcs: false });
    check(itemsOf<Scene>(twin.gm, 'scene').find((s) => s.name === 'Halle 2')!);
    expect(JSON.stringify(adventureJson(srv.db, adv.id))).toContain('"lever"');
    const { gm_id } = srv.db.prepare('SELECT gm_id FROM adventures').get() as { gm_id: string };
    const copyId = await copyAdventure(srv.db, srv.dataDir, {
      ...{ sourceId: adv.id, gmId: gm_id, name: 'Kopie', inviteToken: 'kopie-token' },
    });
    const row = srv.db
      .prepare("SELECT * FROM scenes WHERE adventure_id = ? AND name = 'Halle'")
      .get(copyId) as Record<string, string>;
    const list = (k: string) => JSON.parse(row[k]!);
    check({
      ...{ doors: list('doors'), lights: list('lights') },
      ...{ regions: list('regions'), props: list('props') },
    });
  });

  it('im Baustein bleiben Licht und Region verbunden, die Tür fällt weg', async () => {
    const { wire, run, now, sceneId } = await setup();
    await wire();
    const s = now();
    const made = await run({
      type: 'prefab.create',
      walls: [],
      doorIds: [],
      pinIds: [],
      lootIds: [],
      ...{ sceneId, name: 'Hebelraum', tokenIds: [], drawingIds: [] },
      regionIds: s.regions.map((r) => r.id),
      propIds: s.props.map((p) => p.id),
      lightIds: s.lights.map((l) => l.id),
    });
    const id = itemsOf<Prefab>(made.gm, 'prefab')[0]!.id;
    await run({ type: 'prefab.place', id, sceneId, x: 1000, y: 1000 });
    const { props, lights, regions } = now();
    expect(props[1]!.lever).toEqual([
      { kind: 'light', id: lights[1]!.id },
      { kind: 'region', id: (regions[1] as Region).id },
    ]);
  });
});

describe('Freigegebene Lichter', () => {
  it('Spieler löscht das einzige Licht und findet es im Dunkeln wieder', async () => {
    const { run, play, token, sceneId, now } = await setup();
    await run({ type: 'scene.update', id: sceneId, darkness: 1 });
    const hero = await token(200, 200);
    await run({ type: 'light.add', sceneId, x: 260, y: 200, look: LIGHT_PRESETS.torch });
    const { id } = now().lights[0]!;
    const use = (on: boolean): ClientMessage => ({ type: 'light.use', sceneId, id, on });
    expect(codeOf((await play(use(false))).player)).toBe('notFound');
    await run({ type: 'light.update', sceneId, id, patch: { usable: true } });
    const out = await play(use(false));
    expect(now().lights[0]!.on).toBe(false);
    expect(sceneIn(out.player)!.lights).toMatchObject([{ id, on: false, usable: true }]);
    // Weggegangen: ein gelöschtes Licht im Dunkeln ist nicht mehr zu sehen.
    const away = await run({ type: 'token.move', id: hero.id, x: 900, y: 900 });
    expect(sceneIn(away.player)!.lights).toEqual([]);
    expect(codeOf((await play(use(true))).player)).toBe('notFound');
    await run({ type: 'token.move', id: hero.id, x: 200, y: 200 });
    await play(use(true));
    expect(now().lights[0]!.on).toBe(true);
    // Brennend sieht man es von weitem, anfassen geht nur daneben.
    await run({ type: 'token.move', id: hero.id, x: 500, y: 200 });
    expect(codeOf((await play(use(false))).player)).toBe('thingTooFar');
  });

  it('gelöschte ohne Freigabe bleiben der SL vorbehalten', async () => {
    const { run, sceneId, now } = await setup();
    await run({ type: 'light.add', sceneId, x: 260, y: 200, look: LIGHT_PRESETS.torch });
    const { id } = now().lights[0]!;
    const out = await run({ type: 'light.use', sceneId, id, on: false });
    expect(sceneIn(out.gm)!.lights[0]!.on).toBe(false);
    expect(sceneIn(out.player)!.lights).toEqual([]);
  });
});
