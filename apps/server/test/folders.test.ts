import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ClientMessage, Handout, Note, ServerMessage } from '@vtt/shared';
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
    for (const table of ['handouts', 'notes']) old.exec(`ALTER TABLE ${table} DROP COLUMN folder`);
    old.exec(
      "PRAGMA foreign_keys = OFF; INSERT INTO notes (id, adventure_id, title, body, updated_at) VALUES ('n', 'a', 'T', '', 1)",
    );
    old.close();
    const db = openDb(dir);
    expect(db.prepare('SELECT folder FROM notes').get()).toEqual({ folder: '' });
    db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });
});
