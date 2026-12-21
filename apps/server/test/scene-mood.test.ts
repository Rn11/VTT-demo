import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { EMPTY_MOOD, type Scene, type SceneMood, type ServerMessage } from '@vtt/shared';
import { Client, createAdventure, joinPlayer, setupGm, startServer, type Server } from './helpers';

let srv: Server;
const open: Client[] = [];
const connect = async (...args: Parameters<typeof Client.connect>) => {
  const c = await Client.connect(...args);
  open.push(c);
  return c;
};

beforeEach(async () => {
  srv = await startServer();
});
afterEach(async () => {
  open.splice(0).forEach((c) => c.close());
  await srv.close();
});

const isAudio = (m: ServerMessage) => m.type === 'audio';
const isScene = (m: ServerMessage) => m.type === 'upsert' && m.kind === 'scene';
const sceneOf = (m: ServerMessage) => (m as unknown as { item: Scene }).item;
const track = (assetIds: string[], volume = 0.3) => ({ assetIds, loop: true, volume });

async function setup() {
  const gm = await setupGm(srv.base);
  const adv = await createAdventure(gm);
  const ids: string[] = [];
  for (const name of ['eins', 'zwei', 'regen']) {
    const form = new FormData();
    form.append('file', new Blob([Buffer.alloc(64)], { type: 'audio/mpeg' }), `${name}.mp3`);
    const r = await gm.request('POST', `/api/adventures/${adv.id}/assets`, form);
    expect(r.status).toBe(200);
    ids.push((r.json as { asset: { id: string } }).asset.id);
  }
  const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
  const g = await connect(srv.base, adv.id, gm);
  const a = await connect(srv.base, adv.id, alex);
  const tavern = sceneOf(await g.act({ type: 'scene.create', name: 'Taverne' }, isScene)).id;
  const crypt = sceneOf(await g.act({ type: 'scene.create', name: 'Gruft' }, isScene)).id;
  const setMood = async (id: string, mood: SceneMood) =>
    sceneOf(await g.act({ type: 'scene.update', id, mood }, isScene));
  return { gm, adv, g, a, alex, ids, tavern, crypt, setMood };
}

describe('Szenen-Stimmung', () => {
  it('Aktivieren startet den Ton der Szene; Spieler erfahren keine kommenden Titel', async () => {
    const { g, a, ids, crypt, setMood } = await setup();
    const [one, two, rain] = ids as [string, string, string];
    const mood = { music: track([one, two]), ambience: track([rain], 0.2) };
    expect((await setMood(crypt, mood)).mood).toEqual(mood);

    const heard = a.next(isAudio);
    g.send({ type: 'scene.activate', id: crypt });
    const msg = await heard;
    if (msg.type !== 'audio') throw new Error('erwartet audio');
    expect(msg.state.music).toMatchObject({ assetId: one, playing: true, volume: 0.3 });
    expect(msg.state.ambience).toMatchObject({ assetId: rain, playing: true, volume: 0.2 });

    // Änderung an der aktiven Szene: Spieler bekommen sie ohne Stimmung.
    const seen = a.next(isScene);
    g.send({ type: 'scene.update', id: crypt, weather: 'rain' });
    expect(sceneOf(await seen)).toMatchObject({ weather: 'rain', mood: EMPTY_MOOD });
    expect(JSON.stringify(a.messages)).not.toContain(two);
  });

  it('Szene ohne Stimmung lässt den Ton laufen, leere Liste bringt Stille', async () => {
    const { g, ids, tavern, crypt, setMood } = await setup();
    await g.act({ type: 'audio.play', channel: 'music', assetId: ids[0]!, loop: true }, isAudio);
    const since = g.messages.length;
    g.send({ type: 'scene.activate', id: crypt });
    expect((await g.settle(since)).filter(isAudio)).toEqual([]);

    await setMood(tavern, { music: track([]), ambience: null });
    const msg = await g.act({ type: 'scene.activate', id: tavern }, isAudio);
    expect(msg).toMatchObject({ state: { music: { assetId: null, playing: false } } });
  });

  it('spielt die Stimmung auch ohne Szenenwechsel, aber nur für die SL', async () => {
    const { g, a, ids, crypt, setMood } = await setup();
    await setMood(crypt, { music: track([ids[0]!]), ambience: null });
    const err = a.next((m) => m.type === 'error');
    a.send({ type: 'scene.mood', id: crypt });
    expect(await err).toMatchObject({ code: 'forbidden' });
    const msg = await g.act({ type: 'scene.mood', id: crypt }, isAudio);
    expect(msg).toMatchObject({ state: { music: { assetId: ids[0], playing: true } } });
  });

  it('nimmt nur eigene Audio-Dateien an', async () => {
    const { g, crypt } = await setup();
    const err = g.next((m) => m.type === 'error');
    g.send({
      type: 'scene.update',
      id: crypt,
      mood: { music: track(['fremd']), ambience: null },
    });
    expect(await err).toMatchObject({ code: 'notFound' });
  });

  it('gelöschter Titel verschwindet aus der Stimmung, auch nach Rückgängig', async () => {
    const { gm, adv, g, ids, crypt, setMood } = await setup();
    await setMood(crypt, { music: track([ids[0]!, ids[1]!]), ambience: track([ids[0]!]) });
    await setMood(crypt, { music: track([ids[1]!]), ambience: track([ids[0]!]) });
    const fresh = g.next((m) => m.type === 'snapshot');
    await gm.request('DELETE', `/api/adventures/${adv.id}/assets/${ids[0]}`);
    const snap = await fresh;
    if (snap.type !== 'snapshot') throw new Error('erwartet snapshot');
    expect(snap.state.scenes.find((s) => s.id === crypt)!.mood).toEqual({
      music: track([ids[1]!]),
      ambience: null,
    });
    // Rückgängig holt den gelöschten Titel nicht zurück.
    const undone = sceneOf(await g.act({ type: 'history.undo' }, isScene));
    expect(undone.mood).toEqual({ music: track([ids[1]!]), ambience: null });
    const msg = await g.act({ type: 'scene.mood', id: crypt }, isAudio);
    expect(msg).toMatchObject({
      state: { music: { assetId: ids[1] }, ambience: { assetId: null } },
    });
  });

  it('übersteht Export und Import mit neuen Datei-IDs', async () => {
    const { gm, adv, ids, crypt, setMood } = await setup();
    await setMood(crypt, { music: track([ids[0]!, ids[1]!]), ambience: track([]) });
    const exp = await gm.get(`/api/adventures/${adv.id}/export`);
    const form = new FormData();
    form.append('file', new Blob([await exp.raw.arrayBuffer()]), 'x.zip');
    const imp = await gm.request('POST', '/api/import', form);
    expect(imp.status).toBe(200);
    const copy = await connect(
      srv.base,
      (imp.json as { adventure: { id: string } }).adventure.id,
      gm,
    );
    const mood = copy.state.scenes.find((s) => s.name === 'Gruft')!.mood;
    expect(mood.ambience).toEqual(track([]));
    expect(mood.music!.assetIds).toHaveLength(2);
    const known = new Set(copy.state.assets.map((x) => x.id));
    expect(mood.music!.assetIds.every((id) => known.has(id) && !ids.includes(id))).toBe(true);
  });
});
