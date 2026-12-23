import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { AudioState, Scene, SceneMood, ServerMessage, SoundTile } from '@vtt/shared';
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

const isAudio = (m: ServerMessage) => m.type === 'audio';
const isSnap = (m: ServerMessage) => m.type === 'snapshot';
const isScene = (m: ServerMessage) => m.type === 'upsert' && m.kind === 'scene';
const isError = (m: ServerMessage) => m.type === 'error';
const idOf = (m: ServerMessage) => (m as unknown as { item: Scene }).item.id;

/** Zuletzt gemeldeter Ton (Snapshot oder Nachricht). */
function heard(c: Client): AudioState {
  const last = c.messages.findLast((m) => isAudio(m) || isSnap(m))!;
  return last.type === 'snapshot' ? last.state.audio : (last as { state: AudioState }).state;
}
const music = (c: Client) => heard(c).music.assetId;

async function setup() {
  const gm = await setupGm(srv.base);
  const adv = await createAdventure(gm);
  const upload = async (name: string) => {
    const form = new FormData();
    form.append('file', new Blob([Buffer.alloc(64)], { type: 'audio/mpeg' }), `${name}.mp3`);
    const r = await gm.request('POST', `/api/adventures/${adv.id}/assets`, form);
    expect(r.status).toBe(200);
    return (r.json as { asset: { id: string } }).asset.id;
  };
  const song = await upload('lied');
  const dirge = await upload('grabgesang');
  const next = await upload('naechstes');
  const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
  const bea = await joinPlayer(srv.base, adv.inviteToken, 'Bea');
  const g = await Client.connect(srv.base, adv.id, gm);
  const a = await Client.connect(srv.base, adv.id, alex);
  const b = await Client.connect(srv.base, adv.id, bea);
  open.push(g, a, b);
  const pid = g.state.players.find((p) => p.name === 'Alex')!.id;
  const tavern = idOf(await g.act({ type: 'scene.create', name: 'Taverne' }, isScene));
  const crypt = idOf(await g.act({ type: 'scene.create', name: 'Gruft' }, isScene));
  await g.act({ type: 'audio.play', channel: 'music', assetId: song, loop: true }, isAudio);
  const setMood = (mood: SceneMood) => g.act({ type: 'scene.update', id: crypt, mood }, isScene);
  /** Alex in eine Szene schicken und warten, bis der Zustand dort da ist. */
  const sendAlex = async (sceneId: string | null) => {
    const arrived = a.next(isSnap);
    g.send({ type: 'player.scene', id: pid, sceneId });
    await arrived;
    await g.settle(g.messages.length);
  };
  return { gm, adv, g, a, b, alex, pid, song, dirge, next, tavern, crypt, setMood, sendAlex };
}

const cryptMood = (...assetIds: string[]): SceneMood => ({
  music: { assetIds, loop: true, volume: 0.3 },
  ambience: null,
});

describe('Ton je Teilgruppe', () => {
  it('abgetrennter Spieler hört die Stimmung seiner Szene, die Gruppe ihren Ton', async () => {
    const { g, a, b, pid, song, dirge, next, crypt, tavern, setMood, sendAlex } = await setup();
    await setMood(cryptMood(dirge, next));
    await sendAlex(crypt);
    expect(music(a)).toBe(dirge);
    expect(music(b)).toBe(song);
    expect(music(g)).toBe(song);

    // Weder kommende Titel noch der Ton der anderen Teilgruppe erreichen Spieler.
    expect(JSON.stringify(a.messages)).not.toContain(next);
    expect(JSON.stringify(b.messages)).not.toContain(dirge);
    for (const c of [a, b]) {
      expect(c.messages.some((m) => m.type === 'audio' && m.scenes !== undefined)).toBe(false);
      expect(c.state.sceneAudio).toBeUndefined();
    }

    await sendAlex(null);
    expect(music(a)).toBe(song);
    await sendAlex(crypt);
    // Szene zeigen holt alle zurück: ein Ton für alle.
    const back = a.next(isSnap);
    g.send({ type: 'scene.activate', id: tavern });
    await back;
    await g.settle(g.messages.length);
    expect(music(a)).toBe(song);
    expect(pid).toBeTruthy();
  });

  it('steuert Teilgruppe und Gruppe getrennt, „wie Gruppe“ hebt es auf', async () => {
    const { g, a, b, song, dirge, next, crypt, sendAlex } = await setup();
    await sendAlex(crypt);
    // Ohne Stimmung läuft der Ton der Gruppe weiter.
    expect(music(a)).toBe(song);
    const channel = 'music' as const;
    await g.act(
      { type: 'audio.play', channel, assetId: dirge, loop: true, sceneId: crypt },
      isAudio,
    );
    await g.settle(g.messages.length);
    expect([music(a), music(b)]).toEqual([dirge, song]);
    await g.act({ type: 'audio.play', channel, assetId: next, loop: true }, isAudio);
    await g.settle(g.messages.length);
    expect([music(a), music(b)]).toEqual([dirge, next]);
    await g.act({ type: 'audio.follow', channel, sceneId: crypt }, isAudio);
    await g.settle(g.messages.length);
    expect([music(a), music(b)]).toEqual([next, next]);

    // Aufgelöste Teilgruppe: verspätete Änderung landet nicht bei allen.
    await sendAlex(null);
    g.send({ type: 'audio.play', channel, assetId: dirge, loop: true, sceneId: crypt });
    await g.settle(g.messages.length);
    expect([music(a), music(b)]).toEqual([next, next]);
  });

  it('gelöschter Titel verstummt auch bei der Teilgruppe', async () => {
    const { gm, adv, g, a, dirge, crypt, setMood, sendAlex } = await setup();
    await setMood(cryptMood(dirge));
    await sendAlex(crypt);
    const fresh = a.next(isSnap);
    await gm.request('DELETE', `/api/adventures/${adv.id}/assets/${dirge}`);
    await fresh;
    expect(music(a)).toBeNull();
    expect(
      JSON.stringify(await g.act({ type: 'audio.stop', channel: 'music' }, isAudio)),
    ).not.toContain(dirge);
  });

  it('Geräusch mit Szene hören nur Spieler dort und die SL', async () => {
    const { g, a, b, dirge, crypt, tavern, sendAlex } = await setup();
    await sendAlex(crypt);
    const sounds = (c: Client) => c.messages.filter((m) => m.type === 'sfx').length;
    g.send({ type: 'sfx.play', assetId: dirge, volume: 1, sceneId: crypt });
    await g.settle(g.messages.length);
    expect([g, a, b].map(sounds)).toEqual([1, 1, 0]);
    g.send({ type: 'sfx.play', assetId: dirge, volume: 1, sceneId: tavern });
    await g.settle(g.messages.length);
    expect([g, a, b].map(sounds)).toEqual([2, 1, 1]);
    g.send({ type: 'sfx.play', assetId: dirge, volume: 1 });
    await g.settle(g.messages.length);
    expect([g, a, b].map(sounds)).toEqual([3, 2, 2]);
  });
});

describe('Klangbrett', () => {
  const tile = (assetId: string): SoundTile => ({
    id: 'k1',
    assetId,
    label: 'Geheimer Donner',
    color: '#4363d8',
    volume: 0.5,
    key: 'd',
    loop: false,
  });
  const isBoard = (m: ServerMessage) => m.type === 'soundboard';

  it('speichert nur für die SL, Spieler erfahren nichts davon', async () => {
    const { gm, adv, g, a, dirge } = await setup();
    const msg = await g.act({ type: 'soundboard.set', tiles: [tile(dirge)] }, isBoard);
    expect(msg).toMatchObject({ state: [tile(dirge)] });
    const again = await Client.connect(srv.base, adv.id, gm);
    open.push(again);
    expect(again.state.soundboard).toEqual([tile(dirge)]);
    await g.settle(g.messages.length);
    expect(a.state.soundboard).toBeUndefined();
    expect(JSON.stringify(a.messages)).not.toContain('Geheimer Donner');

    const denied = a.next(isError);
    a.send({ type: 'soundboard.set', tiles: [] });
    expect(await denied).toMatchObject({ code: 'forbidden' });
    const missing = g.next(isError);
    g.send({ type: 'soundboard.set', tiles: [tile('fremd')] });
    expect(await missing).toMatchObject({ code: 'notFound' });
  });

  const isLoops = (m: ServerMessage) => m.type === 'loops';
  /** Dateien der Schleifen, die ein Empfänger zuletzt gemeldet bekam. */
  const looping = (c: Client) => {
    const last = c.messages.findLast((m) => isLoops(m) || isSnap(m))!;
    const list = last.type === 'snapshot' ? last.state.loops : (last as { state: unknown }).state;
    return (list as { assetId: string; volume: number }[]).map((l) => [l.assetId, l.volume]);
  };

  it('Schleife läuft bei allen, auch für Nachzügler, bis die SL sie beendet', async () => {
    const { adv, g, a, b, alex, dirge, next } = await setup();
    const loop = { ...tile(dirge), loop: true };
    await g.act({ type: 'soundboard.set', tiles: [loop] }, isBoard);
    await g.act({ type: 'sfx.loop', tileId: 'k1', on: true }, isLoops);
    await g.settle(g.messages.length);
    expect([g, a, b].map(looping)).toEqual(Array(3).fill([[dirge, 0.5]]));
    // Spieler erfahren weder Kachel noch Szene.
    const own = a.messages.findLast(isLoops) as { state: object[] };
    expect(Object.keys(own.state[0]!).sort()).toEqual(['assetId', 'id', 'volume']);

    const late = await Client.connect(srv.base, adv.id, alex);
    open.push(late);
    expect(late.state.loops).toEqual(own.state);

    // Zweites Einschalten ändert nichts; Lautstärke der Kachel wirkt sofort auf dieselbe Schleife.
    const count = a.messages.filter(isLoops).length;
    g.send({ type: 'sfx.loop', tileId: 'k1', on: true });
    await g.settle(g.messages.length);
    expect(a.messages.filter(isLoops)).toHaveLength(count);
    await g.act({ type: 'soundboard.set', tiles: [{ ...loop, volume: 0.9 }] }, isLoops);
    await g.settle(g.messages.length);
    expect(looping(a)).toEqual([[dirge, 0.9]]);

    // Kachel ohne Schleife oder gelöscht: verstummt, lässt sich auch nicht mehr starten.
    await g.act({ type: 'soundboard.set', tiles: [tile(next)] }, isLoops);
    g.send({ type: 'sfx.loop', tileId: 'k1', on: true });
    await g.settle(g.messages.length);
    expect([g, a, b].map(looping)).toEqual([[], [], []]);
  });

  it('Schleife einer Teilgruppe hört nur sie und endet mit ihr', async () => {
    const { g, a, b, dirge, next, crypt, sendAlex } = await setup();
    const loop = (id: string, assetId: string): SoundTile => ({
      ...tile(assetId),
      id,
      key: null,
      loop: true,
    });
    await g.act({ type: 'soundboard.set', tiles: [loop('k1', dirge), loop('k2', next)] }, isBoard);
    await g.act({ type: 'sfx.loop', tileId: 'k1', on: true }, isLoops);
    await sendAlex(crypt);
    expect(looping(a)).toEqual([]);
    await g.act({ type: 'sfx.loop', tileId: 'k2', on: true, sceneId: crypt }, isLoops);
    await g.settle(g.messages.length);
    expect(looping(a)).toEqual([[next, 0.5]]);
    expect(looping(b)).toEqual([[dirge, 0.5]]);
    expect(looping(g)).toHaveLength(2);
    // Bea bekam nur den Start der eigenen Schleife, nichts von der Gruft.
    expect(b.messages.filter(isLoops)).toHaveLength(1);

    await sendAlex(null);
    expect([g, a, b].map(looping)).toEqual(Array(3).fill([[dirge, 0.5]]));
    // Aufgelöste Teilgruppe: verspäteter Start landet nicht bei allen.
    g.send({ type: 'sfx.loop', tileId: 'k2', on: true, sceneId: crypt });
    await g.settle(g.messages.length);
    expect(looping(g)).toHaveLength(1);
  });

  it('Abbrechen erreicht nur, wer das Geräusch bekam; „alle“ beendet auch Schleifen', async () => {
    const { adv, alex, g, a, b, dirge, crypt, sendAlex } = await setup();
    await g.act({ type: 'soundboard.set', tiles: [{ ...tile(dirge), loop: true }] }, isBoard);
    await g.act({ type: 'sfx.loop', tileId: 'k1', on: true }, isLoops);
    await sendAlex(crypt);
    const stops = (c: Client) => c.messages.flatMap((m) => (m.type === 'sfx.stop' ? [m.id] : []));
    const played = await g.act(
      { type: 'sfx.play', assetId: dirge, volume: 1, sceneId: crypt },
      (m) => m.type === 'sfx',
    );
    const { id } = played as { id: string };
    // Alex nimmt das Geräusch in eine andere Szene mit: Der Abbruch erreicht ihn trotzdem.
    await sendAlex(null);
    // Auch nach kurzem Netzausfall (neue Verbindung) kommt der Abbruch an.
    const again = await Client.connect(srv.base, adv.id, alex);
    open.push(again);
    g.send({ type: 'sfx.stop', id });
    await g.settle(g.messages.length);
    expect([g, a, b, again].map(stops)).toEqual([[id], [id], [], [id]]);

    g.send({ type: 'sfx.play', assetId: dirge, volume: 1 });
    g.send({ type: 'sfx.stop', id: null });
    await g.settle(g.messages.length);
    expect([g, a, b].map(stops)).toEqual([[id, null], [id, null], [null]]);
    expect([g, a, b].map(looping)).toEqual([[], [], []]);
  });

  it('Spieler dürfen weder Schleifen schalten noch Geräusche abbrechen', async () => {
    const { a } = await setup();
    const denied = async (msg: Parameters<Client['send']>[0]) => {
      const err = a.next(isError);
      a.send(msg);
      expect(await err).toMatchObject({ code: 'forbidden' });
    };
    await denied({ type: 'sfx.loop', tileId: 'k1', on: true });
    await denied({ type: 'sfx.stop', id: null });
  });

  it('gelöschte Datei nimmt ihre Kachel mit; Kopie des Abenteuers behält das Brett', async () => {
    const { gm, adv, g, dirge } = await setup();
    await g.act({ type: 'soundboard.set', tiles: [tile(dirge)] }, isBoard);
    const r = await gm.post(`/api/adventures/${adv.id}/copy`, { name: 'Kopie' });
    expect(r.status).toBe(200);
    const copy = (r.json as { adventure: { id: string } }).adventure.id;
    const c = await Client.connect(srv.base, copy, gm);
    open.push(c);
    const [copied] = c.state.soundboard!;
    expect(copied).toMatchObject({ label: 'Geheimer Donner', key: 'd' });
    expect(copied!.assetId).not.toBe(dirge);
    expect(c.state.assets.some((x) => x.id === copied!.assetId)).toBe(true);

    const fresh = g.next(isSnap);
    await gm.request('DELETE', `/api/adventures/${adv.id}/assets/${dirge}`);
    await fresh;
    expect(g.state.soundboard).toEqual([]);
  });
});
