import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ServerMessage, Snapshot } from '@vtt/shared';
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

const snap = (m: ServerMessage): Snapshot | null => (m.type === 'snapshot' ? m.state : null);
const idOf = (m: ServerMessage) => (m as { item: { id: string } }).item.id;

async function setup() {
  const gm = await setupGm(srv.base);
  const adv = await createAdventure(gm);
  const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
  const bea = await joinPlayer(srv.base, adv.inviteToken, 'Bea');
  const g = await Client.connect(srv.base, adv.id, gm);
  const a = await Client.connect(srv.base, adv.id, alex);
  const b = await Client.connect(srv.base, adv.id, bea);
  open.push(g, a, b);
  const pid = (name: string) => g.state.players.find((p) => p.name === name)!.id;
  const isScene = (m: ServerMessage) => m.type === 'upsert' && m.kind === 'scene';
  const activated = a.next((m) => !!snap(m)); // erste Szene wird aktiv
  const tavern = idOf(await g.act({ type: 'scene.create', name: 'Taverne' }, isScene));
  await activated;
  const crypt = idOf(await g.act({ type: 'scene.create', name: 'Gruft' }, isScene));
  const ghoul = idOf(
    await g.act(
      {
        type: 'token.create',
        sceneId: crypt,
        name: 'Ghul',
        assetId: null,
        color: '#666666',
        x: 100,
        y: 100,
        size: 1,
        hidden: false,
        ownerPlayerId: null,
      },
      (m) => m.type === 'upsert' && m.kind === 'token',
    ),
  );
  return { g, a, b, pid, tavern, crypt, ghoul, adv, alex };
}

describe('Gruppe aufteilen', () => {
  it('schickt einen Spieler in eine andere Szene; nur er sieht deren Inhalt', async () => {
    const { g, a, b, pid, tavern, crypt, ghoul } = await setup();
    const sinceB = b.messages.length;
    const moved = a.next((m) => !!snap(m));
    g.send({ type: 'player.scene', id: pid('Alex'), sceneId: crypt });
    const s = snap(await moved)!;
    expect(s.adventure.activeSceneId).toBe(crypt);
    expect(s.scenes.map((x) => x.id)).toEqual([crypt]);
    expect(s.tokens.map((x) => x.id)).toContain(ghoul);
    expect(s.players.find((p) => p.name === 'Alex')!.sceneId).toBe(crypt);
    // Bea bleibt in der Taverne und erfährt nichts über Alex' Szene.
    const rest = await b.settle(sinceB);
    expect(rest.some((m) => m.type === 'snapshot')).toBe(false);
    const alexForBea = rest.find((m) => m.type === 'upsert' && m.kind === 'player');
    expect(alexForBea && 'sceneId' in (alexForBea as { item: object }).item).toBe(false);
    expect(b.state.adventure.activeSceneId).toBe(tavern);
  });

  it('Änderungen auf der Nebenszene gehen nur an Spieler dort', async () => {
    const { g, a, b, pid, crypt, ghoul } = await setup();
    const moved = a.next((m) => !!snap(m));
    g.send({ type: 'player.scene', id: pid('Alex'), sceneId: crypt });
    await moved;
    const sinceB = b.messages.length;
    const seen = a.next((m) => m.type === 'upsert' && m.kind === 'token' && idOf(m) === ghoul);
    g.send({ type: 'token.move', id: ghoul, x: 150, y: 150 });
    await seen;
    const rest = await b.settle(sinceB);
    expect(rest.some((m) => m.type === 'upsert' && m.kind === 'token')).toBe(false);
    // Ping auf der Gruft: nur Alex.
    const ping = a.next((m) => m.type === 'ping');
    const sinceB2 = b.messages.length;
    g.send({ type: 'map.ping', sceneId: crypt, x: 1, y: 1 });
    await ping;
    expect((await b.settle(sinceB2)).some((m) => m.type === 'ping')).toBe(false);
  });

  it('Spieler dürfen nur auf ihrer eigenen Szene handeln', async () => {
    const { g, a, b, pid, tavern, crypt } = await setup();
    const moved = a.next((m) => !!snap(m));
    g.send({ type: 'player.scene', id: pid('Alex'), sceneId: crypt });
    await moved;
    const err = a.next((m) => m.type === 'error');
    a.send({ type: 'map.ping', sceneId: tavern, x: 1, y: 1 });
    expect(await err).toMatchObject({ code: 'forbidden' });
    const ok = g.next((m) => m.type === 'ping');
    a.send({ type: 'map.ping', sceneId: crypt, x: 1, y: 1 });
    await ok;
    // Bea (Taverne) darf nicht in die Gruft pingen.
    const err2 = b.next((m) => m.type === 'error');
    b.send({ type: 'map.ping', sceneId: crypt, x: 1, y: 1 });
    expect(await err2).toMatchObject({ code: 'forbidden' });
  });

  it('Szene aktivieren holt alle zurück; Nebenszene löschen schickt zur Gruppe', async () => {
    const { g, a, pid, tavern, crypt } = await setup();
    let moved = a.next((m) => !!snap(m));
    g.send({ type: 'player.scene', id: pid('Alex'), sceneId: crypt });
    await moved;
    moved = a.next((m) => !!snap(m));
    g.send({ type: 'scene.activate', id: tavern });
    expect(snap(await moved)!.adventure.activeSceneId).toBe(tavern);
    expect(a.state.players.find((p) => p.name === 'Alex')!.sceneId ?? null).toBeNull();

    moved = a.next((m) => !!snap(m));
    g.send({ type: 'player.scene', id: pid('Alex'), sceneId: crypt });
    await moved;
    moved = a.next((m) => !!snap(m));
    g.send({ type: 'scene.delete', id: crypt });
    expect(snap(await moved)!.adventure.activeSceneId).toBe(tavern);
  });

  it('nur die SL darf Spieler verschieben; aktive Szene heißt „mit der Gruppe“', async () => {
    const { g, a, pid, tavern, crypt } = await setup();
    const err = a.next((m) => m.type === 'error');
    a.send({ type: 'player.scene', id: pid('Alex'), sceneId: crypt });
    expect(await err).toMatchObject({ code: 'forbidden' });
    const up = g.next((m) => m.type === 'upsert' && m.kind === 'player');
    g.send({ type: 'player.scene', id: pid('Bea'), sceneId: crypt });
    expect(((await up) as { item: { sceneId: string } }).item.sceneId).toBe(crypt);
    const back = g.next((m) => m.type === 'upsert' && m.kind === 'player');
    g.send({ type: 'player.scene', id: pid('Bea'), sceneId: tavern });
    expect(((await back) as { item: { sceneId: string | null } }).item.sceneId).toBeNull();
  });
});
