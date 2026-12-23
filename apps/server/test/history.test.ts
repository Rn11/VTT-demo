import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { newRegionInput, type ServerMessage, type Token } from '@vtt/shared';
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

type HistoryMsg = Extract<ServerMessage, { type: 'history' }>;
const isHistory = (m: ServerMessage): m is HistoryMsg => m.type === 'history';
const lastHistory = (c: Client) => c.messages.filter(isHistory).at(-1);
const tokenOf = (c: Client, since: number, id: string) =>
  c.messages
    .slice(since)
    .filter((m) => m.type === 'upsert' && m.kind === 'token' && m.item.id === id)
    .map((m) => (m as { item: Token }).item)
    .at(-1);

async function setup() {
  const gm = await setupGm(srv.base);
  const adv = await createAdventure(gm);
  const g = await connect(srv.base, adv.id, gm);
  const made = await g.act({ type: 'scene.create', name: 'Höhle' }, (m) => m.type === 'upsert');
  const sc = (made as { item: { id: string } }).item;
  const created = await g.act(
    {
      type: 'token.create',
      sceneId: sc.id,
      name: 'Ork',
      assetId: null,
      color: '#ff0000',
      x: 100,
      y: 100,
      size: 1,
      hidden: false,
      ownerPlayerId: null,
    },
    (m) => m.type === 'upsert' && m.kind === 'token',
  );
  const tokenId = (created as { item: Token }).item.id;
  await g.settle(g.messages.length);
  return { gm, adv, g, sceneId: sc.id, tokenId };
}

describe('Rückgängig/Wiederholen der SL', () => {
  it('nimmt eine gezogene Bewegung als einen Schritt zurück und wiederholt sie', async () => {
    const { g, tokenId } = await setup();
    g.send({ type: 'token.move', id: tokenId, x: 150, y: 100, drag: true });
    g.send({ type: 'token.move', id: tokenId, x: 200, y: 100, drag: true });
    g.send({ type: 'token.move', id: tokenId, x: 300, y: 120 });
    await g.settle(0);
    // Figur anlegen + Bewegung = 2 Schritte (Zwischenstände zählen nicht).
    expect(lastHistory(g)).toMatchObject({ undo: 2, redo: 0 });

    let since = g.messages.length;
    g.send({ type: 'history.undo' });
    await g.settle(since);
    expect(tokenOf(g, since, tokenId)).toMatchObject({ x: 100, y: 100 });
    expect(lastHistory(g)).toMatchObject({ undo: 1, redo: 1 });

    since = g.messages.length;
    g.send({ type: 'history.redo' });
    await g.settle(since);
    expect(tokenOf(g, since, tokenId)).toMatchObject({ x: 300, y: 120 });
    expect(lastHistory(g)).toMatchObject({ undo: 2, redo: 0 });
  });

  it('stellt gelöschte Figuren mit gleicher ID wieder her, entfernt neu angelegte', async () => {
    const { g, tokenId } = await setup();
    g.send({ type: 'token.delete', id: tokenId });
    await g.settle(0);
    let since = g.messages.length;
    g.send({ type: 'history.undo' });
    await g.settle(since);
    expect(tokenOf(g, since, tokenId)).toMatchObject({ name: 'Ork', x: 100 });

    // Nochmal zurück: Anlegen der Figur rückgängig = Figur weg.
    since = g.messages.length;
    g.send({ type: 'history.undo' });
    const after = await g.settle(since);
    expect(after.some((m) => m.type === 'remove' && m.kind === 'token' && m.id === tokenId)).toBe(
      true,
    );
  });

  it('Nebel, Wände und Zeichnungen; neue Änderung leert Wiederholen', async () => {
    const { g, sceneId } = await setup();
    g.send({ type: 'fog.update', sceneId, enabled: true });
    g.send({ type: 'walls.update', sceneId, add: [0, 0, 100, 0, 100, 100] });
    await g.settle(0);
    let since = g.messages.length;
    g.send({ type: 'history.undo' });
    await g.settle(since);
    const sceneAfter = (s: number) =>
      g.messages
        .slice(s)
        .filter((m) => m.type === 'upsert' && m.kind === 'scene')
        .map((m) => (m as { item: { walls: unknown[]; fog: { enabled: boolean } } }).item)
        .at(-1);
    expect(sceneAfter(since)).toMatchObject({ walls: [], fog: { enabled: true } });

    since = g.messages.length;
    g.send({ type: 'history.undo' });
    await g.settle(since);
    expect(sceneAfter(since)?.fog.enabled).toBe(false);
    expect(lastHistory(g)).toMatchObject({ redo: 2 });

    const drawn = await g.act(
      {
        type: 'drawing.create',
        sceneId,
        kind: 'line',
        points: [0, 0, 50, 50],
        color: '#00ff00',
        width: 3,
        text: '',
        gmOnly: false,
      },
      (m) => m.type === 'upsert' && m.kind === 'drawing',
    );
    await g.settle(g.messages.length);
    expect(lastHistory(g)).toMatchObject({ redo: 0 });
    since = g.messages.length;
    g.send({ type: 'history.undo' });
    const after = await g.settle(since);
    const drawingId = (drawn as { item: { id: string } }).item.id;
    expect(after.some((m) => m.type === 'remove' && m.id === drawingId)).toBe(true);
  });

  it('Regionen anlegen und löschen lassen sich zurücknehmen', async () => {
    const { g, sceneId } = await setup();
    const regionsAfter = (s: number) =>
      g.messages
        .slice(s)
        .filter((m) => m.type === 'upsert' && m.kind === 'scene')
        .map((m) => (m as { item: { regions: { name: string }[] } }).item.regions)
        .at(-1);
    const pts = [0, 0, 100, 0, 100, 100, 0, 100];
    g.send({ type: 'region.save', sceneId, region: newRegionInput(pts, 'Sumpf') });
    await g.settle(0);
    let since = g.messages.length;
    g.send({ type: 'history.undo' });
    await g.settle(since);
    expect(regionsAfter(since)).toEqual([]);
    since = g.messages.length;
    g.send({ type: 'history.redo' });
    await g.settle(since);
    expect(regionsAfter(since)?.map((r) => r.name)).toEqual(['Sumpf']);
  });

  it('LP-Änderungen bleiben außen vor; leere Liste meldet Fehler', async () => {
    const { g, tokenId } = await setup();
    const before = lastHistory(g)!.undo;
    g.send({ type: 'token.update', id: tokenId, hp: 5, hpMax: 10 });
    await g.settle(0);
    expect(lastHistory(g)!.undo).toBe(before);
    g.send({ type: 'history.redo' });
    const err = await g.next((m) => m.type === 'error');
    expect(err).toMatchObject({ code: 'nothingToRedo' });
  });

  it('Spieler dürfen nicht zurücknehmen und sehen keine versteckte Figur', async () => {
    const { g, adv, tokenId, sceneId } = await setup();
    g.send({ type: 'scene.activate', id: sceneId });
    g.send({ type: 'token.update', id: tokenId, hidden: true });
    g.send({ type: 'token.delete', id: tokenId });
    await g.settle(0);
    const p = await connect(srv.base, adv.id, await joinPlayer(srv.base, adv.inviteToken, 'Alex'));
    p.send({ type: 'history.undo' });
    expect(await p.next((m) => m.type === 'error')).toMatchObject({ code: 'forbidden' });
    expect(p.messages.some(isHistory)).toBe(false);

    const since = p.messages.length;
    g.send({ type: 'history.undo' });
    await g.settle(g.messages.length);
    const seen = await p.settle(since);
    expect(seen.some((m) => m.type === 'upsert' && m.kind === 'token')).toBe(false);
    expect(tokenOf(g, 0, tokenId)).toMatchObject({ hidden: true });
  });

  it('Gruppe löschen ist ein Schritt; Beschworene bleiben weg, Reiter sitzen wieder auf', async () => {
    const { g, sceneId, tokenId } = await setup();
    const make = async (name: string) => {
      const m = await g.act(
        {
          type: 'token.create',
          sceneId,
          name,
          assetId: null,
          color: '#00ff00',
          x: 100,
          y: 100,
          size: 1,
          hidden: false,
          ownerPlayerId: null,
        },
        (x) => x.type === 'upsert' && x.kind === 'token' && x.item.name === name,
      );
      return (m as { item: Token }).item.id;
    };
    const horse = await make('Pferd');
    const spirit = await make('Geist');
    const other = await make('Rest');
    const db = srv.db;
    db.prepare('UPDATE tokens SET carrier = ? WHERE id = ?').run(horse, tokenId);
    db.prepare('UPDATE tokens SET carrier = ? WHERE id = ?').run(spirit, horse);
    db.prepare('UPDATE tokens SET summon = ? WHERE id = ?').run(
      JSON.stringify({ key: 'spiritualWeapon', caster: tokenId, rounds: 5 }),
      spirit,
    );
    const left = () =>
      (
        db.prepare('SELECT id, carrier FROM tokens').all() as {
          id: string;
          carrier: string | null;
        }[]
      ).map((r) => ({ ...r }));
    const before = lastHistory(g)!.undo;
    g.send({ type: 'token.deleteMany', ids: [tokenId, horse, spirit, 'gibtsnicht'] });
    await g.settle(0);
    expect(left()).toEqual([{ id: other, carrier: null }]);
    expect(lastHistory(g)!.undo).toBe(before + 1);
    g.send({ type: 'history.undo' });
    await g.settle(0);
    const byId = new Map(left().map((r) => [r.id, r.carrier]));
    expect(byId).toEqual(
      new Map([
        [other, null],
        [tokenId, horse],
        [horse, null],
      ]),
    );
    g.send({ type: 'history.redo' });
    await g.settle(0);
    expect(left().map((r) => r.id)).toEqual([other]);
  });

  it('älterer Schritt holt eine gelöschte Beschwörung nicht als leere Figur zurück', async () => {
    const { g, tokenId } = await setup();
    srv.db
      .prepare('UPDATE tokens SET summon = ? WHERE id = ?')
      .run(JSON.stringify({ key: 'spiritualWeapon', caster: 'x', rounds: 5 }), tokenId);
    g.send({ type: 'token.move', id: tokenId, x: 300, y: 100 });
    g.send({ type: 'token.deleteMany', ids: [tokenId] });
    g.send({ type: 'history.undo' });
    await g.settle(0);
    expect(srv.db.prepare('SELECT id FROM tokens').all()).toEqual([]);
  });

  it('Spieler dürfen keine Gruppe löschen', async () => {
    const { adv, tokenId } = await setup();
    const p = await connect(srv.base, adv.id, await joinPlayer(srv.base, adv.inviteToken, 'Alex'));
    p.send({ type: 'token.deleteMany', ids: [tokenId] });
    expect(await p.next((m) => m.type === 'error')).toMatchObject({ code: 'forbidden' });
  });
});
