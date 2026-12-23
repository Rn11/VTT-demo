import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type {
  Character,
  ClientMessage,
  Handout,
  Note,
  Scene,
  ServerMessage,
  SortedKind,
} from '@vtt/shared';
import { openDb } from '../src/db';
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

const itemOf = <T>(m: ServerMessage, kind: string): T | null =>
  m.type === 'upsert' && m.kind === kind ? (m.item as T) : null;

async function setup() {
  const gm = await setupGm(srv.base);
  const adv = await createAdventure(gm);
  const alex = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
  const g = await Client.connect(srv.base, adv.id, gm);
  const a = await Client.connect(srv.base, adv.id, alex);
  open.push(g, a);
  const create = async <T extends Handout | Note>(
    kind: 'handout' | 'note',
    title: string,
    folder: string,
  ) => {
    const msg: ClientMessage =
      kind === 'handout'
        ? { type: 'handout.create', title, body: '', assetId: null, folder }
        : { type: 'note.create', title, body: '', sceneId: null, folder };
    const isIt = (m: ServerMessage) => itemOf<T>(m, kind)?.title === title;
    return itemOf<T>(await g.act(msg, isIt), kind)!;
  };
  return { gm, adv, alex, g, a, create };
}

describe('Ordner für Handouts und Notizen', () => {
  it('Spieler erfahren den Ordnernamen nie, auch nicht im Snapshot', async () => {
    const { adv, alex, g, a, create } = await setup();
    const h = await create<Handout>('handout', 'Brief', 'Verrat des Barons');
    await create<Note>('note', 'Plan', 'Verrat des Barons');
    expect(h.folder).toBe('Verrat des Barons');
    const since = a.messages.length;
    g.send({ type: 'handout.update', id: h.id, visibility: 'all' });
    await a.settle(since);
    const seen = a.messages.flatMap((m) => itemOf<Handout>(m, 'handout') ?? []);
    expect(seen.at(-1)).toMatchObject({ title: 'Brief', folder: '' });
    const again = await Client.connect(srv.base, adv.id, alex);
    open.push(again);
    expect(again.state.handouts).toHaveLength(1);
    expect(JSON.stringify([a.messages, again.state])).not.toContain('Verrat');
  });

  it('umbenennen und auflösen trifft nur Art und Ordner, Zeitstempel bleibt', async () => {
    const { adv, gm, g, create } = await setup();
    const one = await create<Note>('note', 'Eins', 'Alt');
    await create<Note>('note', 'Zwei', 'Anderer');
    await create<Handout>('handout', 'Brief', 'Alt');
    const moved = await g.act(
      { type: 'folder.rename', kind: 'note', from: 'Alt', to: 'Neu' },
      (m) => itemOf<Note>(m, 'note')?.folder === 'Neu',
    );
    expect(itemOf<Note>(moved, 'note')).toEqual({ ...one, folder: 'Neu' });
    await g.act(
      { type: 'folder.rename', kind: 'note', from: 'Neu', to: '' },
      (m) => itemOf<Note>(m, 'note')?.title === 'Eins' && itemOf<Note>(m, 'note')?.folder === '',
    );
    const now = await Client.connect(srv.base, adv.id, gm);
    open.push(now);
    const folders = Object.fromEntries(
      [...now.state.notes, ...now.state.handouts].map((x) => [x.title, x.folder]),
    );
    expect(folders).toEqual({ Eins: '', Zwei: 'Anderer', Brief: 'Alt' });
  });

  it('andere Abenteuer bleiben unberührt, Spieler dürfen nicht umbenennen', async () => {
    const { gm, g, a, create } = await setup();
    await create<Note>('note', 'Hier', 'Alt');
    const other = await createAdventure(gm);
    const g2 = await Client.connect(srv.base, other.id, gm);
    open.push(g2);
    const since = g.messages.length;
    g2.send({ type: 'folder.rename', kind: 'note', from: 'Alt', to: 'Weg' });
    await g.settle(since);
    expect(g.messages.slice(since).some((m) => itemOf(m, 'note'))).toBe(false);
    const err = await a.act(
      { type: 'folder.rename', kind: 'handout', from: 'Alt', to: 'Weg' },
      (m) => m.type === 'error',
    );
    expect(err).toMatchObject({ code: 'forbidden' });
  });

  it('Export/Import übernimmt Ordner', async () => {
    const { gm, adv, create } = await setup();
    await create<Handout>('handout', 'Brief', 'Kapitel 1');
    await create<Note>('note', 'Plan', 'Kapitel 2');
    const exp = await gm.get(`/api/adventures/${adv.id}/export`);
    const form = new FormData();
    form.append('file', new Blob([new Uint8Array(await exp.raw.arrayBuffer())]), 'x.zip');
    const imp = await gm.request('POST', '/api/import', form);
    expect(imp.status).toBe(200);
    const g2 = await Client.connect(srv.base, imp.json.adventure.id, gm);
    open.push(g2);
    expect(g2.state.handouts.find((h) => h.title === 'Brief')?.folder).toBe('Kapitel 1');
    expect(g2.state.notes.find((n) => n.title === 'Plan')?.folder).toBe('Kapitel 2');
  });

  it('Migration: ältere Datenbank bekommt die Spalte mit leerem Ordner', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vtt-folders-'));
    const old = openDb(dir);
    for (const table of ['handouts', 'notes', 'scenes', 'characters'])
      old.exec(`ALTER TABLE ${table} DROP COLUMN folder`);
    old.exec('ALTER TABLE characters DROP COLUMN sort');
    old.exec(
      "PRAGMA foreign_keys = OFF; INSERT INTO notes (id, adventure_id, title, body, updated_at) VALUES ('n', 'a', 'T', '', 1)",
    );
    old.close();
    const db = openDb(dir);
    expect(db.prepare('SELECT folder FROM notes').get()).toEqual({ folder: '' });
    expect(db.prepare('SELECT folder, sort FROM characters').all()).toEqual([]);
    expect(db.prepare('SELECT folder FROM scenes').all()).toEqual([]);
    db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });
});

describe('Ordner und Reihenfolge für Szenen und Bögen', () => {
  async function table() {
    const base = await setup();
    const { g, a } = base;
    const add = async (kind: SortedKind, name: string, ownerPlayerId: string | null = null) => {
      const msg: ClientMessage =
        kind === 'scene'
          ? { type: 'scene.create', name }
          : { type: 'character.create', name, templateId: 'dnd5e', ownerPlayerId };
      const isIt = (m: ServerMessage) => itemOf<Scene | Character>(m, kind)?.name === name;
      return itemOf<Scene | Character>(await g.act(msg, isIt), kind)!.id;
    };
    /** Aktion der SL; liefert, was der Spieler davon mitbekommt. */
    const run = async (msg: ClientMessage) => {
      const [from, fromA] = [g.messages.length, a.messages.length];
      g.send(msg);
      await g.settle(from);
      await a.settle(fromA);
      return { gm: g.messages.slice(from), player: a.messages.slice(fromA) };
    };
    const place = (kind: SortedKind, id: string, folder: string, before?: string | null) =>
      run({ type: 'folder.place', kind, id, folder, before });
    const rows = (kind: SortedKind) =>
      srv.db
        .prepare(
          `SELECT name, folder, sort FROM ${kind}s WHERE adventure_id = ? ORDER BY sort IS NULL, sort, name`,
        )
        .all(base.adv.id) as { name: string; folder: string; sort: number | null }[];
    return { ...base, add, run, place, rows };
  }

  it('Szenen: einsortieren nummeriert durch, Ordnerwechsel allein lässt den Platz', async () => {
    const { add, place, rows } = await table();
    const a = await add('scene', 'A');
    await add('scene', 'B');
    const c = await add('scene', 'C');
    const names = () =>
      rows('scene')
        .map((r) => r.name)
        .join('');
    await place('scene', c, '', a);
    expect(names()).toBe('CAB');
    await place('scene', c, '', null);
    expect(names()).toBe('ABC');
    await place('scene', a, 'Stadt');
    expect(rows('scene')[0]).toEqual({ name: 'A', folder: 'Stadt', sort: 0 });
    // Ans Ende des Ordners, nicht der ganzen Liste.
    await place('scene', c, 'Stadt', null);
    expect(names()).toBe('ACB');
  });

  it('Bögen: nur der Zielordner wird sortiert, Ordnerwechsel vergisst den Platz', async () => {
    const { add, place, rows } = await table();
    const [bert, alma, zora] = [
      await add('character', 'Bert'),
      await add('character', 'Alma'),
      await add('character', 'Zora'),
    ];
    await place('character', zora, 'NSC');
    await place('character', bert, '', alma);
    expect(rows('character')).toEqual([
      { name: 'Bert', folder: '', sort: 0 },
      { name: 'Alma', folder: '', sort: 1 },
      { name: 'Zora', folder: 'NSC', sort: null },
    ]);
    await place('character', bert, 'NSC');
    expect(rows('character').find((r) => r.name === 'Bert')).toMatchObject({ sort: null });
  });

  it('Bögen: Zusammenlegen hängt die sortierten hinten an', async () => {
    const { add, place, run, rows } = await table();
    for (const [name, folder] of [
      ['B', 'X'],
      ['A', 'X'],
      ['D', 'Y'],
      ['C', 'Y'],
    ] as const)
      await place('character', await add('character', name), folder, null);
    await run({ type: 'folder.rename', kind: 'character', from: 'Y', to: 'X' });
    expect(rows('character').map((r) => r.name + r.folder)).toEqual(['BX', 'AX', 'DX', 'CX']);
  });

  it('Ziel in einem anderen Ordner oder unbekannt: Fehler, nichts geändert', async () => {
    const { add, place, rows } = await table();
    const [a, b] = [await add('scene', 'A'), await add('scene', 'B')];
    const before = rows('scene');
    for (const res of [
      await place('scene', b, 'Stadt', a),
      await place('scene', 'weg', '', null),
      await place('character', a, '', null),
    ])
      expect(res.gm).toContainEqual(expect.objectContaining({ type: 'error', code: 'notFound' }));
    expect(rows('scene')).toEqual(before);
  });

  it('Spieler erfahren weder Ordner noch Platz und dürfen nicht sortieren', async () => {
    const { add, place, run, a, adv, alex } = await table();
    const scene = await add('scene', 'Markt');
    const sheet = await add('character', 'Held', a.state.me.playerId);
    await add('character', 'Hilfe', a.state.me.playerId);
    await run({ type: 'scene.activate', id: scene });
    const seen = [
      ...(await place('scene', scene, 'Verrat', null)).player,
      ...(await place('character', sheet, 'Verrat', null)).player,
      ...(await run({ type: 'folder.rename', kind: 'character', from: 'Verrat', to: 'Verrat 2' }))
        .player,
    ];
    const sheets = seen.flatMap((m) => itemOf<Character>(m, 'character') ?? []);
    expect(sheets.length).toBeGreaterThan(0);
    for (const c of sheets) expect(c).not.toHaveProperty('sort');
    const again = await Client.connect(srv.base, adv.id, alex);
    open.push(again);
    expect(again.state.characters).toHaveLength(2);
    expect(JSON.stringify([a.messages, again.state])).not.toContain('Verrat');
    const err = await a.act(
      { type: 'folder.place', kind: 'character', id: sheet, folder: 'X' },
      (m) => m.type === 'error',
    );
    expect(err).toMatchObject({ code: 'forbidden' });
  });

  it('Export/Import übernimmt Ordner und Reihenfolge', async () => {
    const { add, place, gm, adv } = await table();
    await place('scene', await add('scene', 'Markt'), 'Stadt');
    const [x, y] = [await add('character', 'X'), await add('character', 'Y')];
    await place('character', y, 'NSC');
    await place('character', x, 'NSC', null);
    const exp = await gm.get(`/api/adventures/${adv.id}/export`);
    const form = new FormData();
    form.append('file', new Blob([new Uint8Array(await exp.raw.arrayBuffer())]), 'x.zip');
    const imp = await gm.request('POST', '/api/import', form);
    expect(imp.status).toBe(200);
    const g2 = await Client.connect(srv.base, imp.json.adventure.id, gm);
    open.push(g2);
    expect(g2.state.scenes.find((s) => s.name === 'Markt')?.folder).toBe('Stadt');
    expect(
      Object.fromEntries(g2.state.characters.map((c) => [c.name, [c.folder, c.sort]])),
    ).toEqual({ Y: ['NSC', 0], X: ['NSC', 1] });
  });
});
