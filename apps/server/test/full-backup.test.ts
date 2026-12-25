import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { Readable } from 'node:stream';
import { buffer } from 'node:stream/consumers';
import { gunzipSync, gzipSync } from 'node:zlib';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BackupStatus } from '@vtt/shared';
import { scheduleBackups } from '../src/backup';
import { FullBackups } from '../src/fullBackup';
import { packTar } from '../src/tar';
import { runRestore } from '../src/wiederherstellen';
import { Agent, createAdventure, joinPlayer, setupGm, startServer, type Server } from './helpers';

const PASSWORD = 'geheim123';
const IMAGE = 'bild-inhalt'.repeat(500);

let srv: Server;
let gm: Agent;
let scratch: string;
beforeEach(async () => {
  scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'vtt-voll-'));
  srv = await startServer();
  gm = await setupGm(srv.base);
});
afterEach(async () => {
  await srv.close();
  fs.rmSync(scratch, { recursive: true, force: true });
});

const backupDir = () => path.join(srv.dataDir, 'backups');
const copies = () =>
  fs.existsSync(backupDir())
    ? fs.readdirSync(backupDir()).filter((n) => n.startsWith('.vollsicherung'))
    : [];
const status = async (agent = gm) =>
  (await agent.get('/api/backup')).json.backup as BackupStatus | null;

function addUpload(name = 'abenteuer/bild.webp') {
  const file = path.join(srv.dataDir, 'uploads', name);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, IMAGE);
}

async function download(agent = gm): Promise<Buffer> {
  const { status: code, json } = await agent.post('/api/backup', { password: PASSWORD });
  expect(code).toBe(200);
  const { raw } = await agent.get(json.path);
  expect(raw.status).toBe(200);
  return Buffer.from(await raw.arrayBuffer());
}

const source = (data: Buffer, step = 1000): AsyncIterable<Buffer> =>
  Readable.from(
    (function* () {
      for (let i = 0; i < data.length; i += step) yield data.subarray(i, i + step);
    })(),
  );

/** Archiv aus Namen und Inhalten, wie es jemand von Hand bauen könnte. */
async function archive(entries: Record<string, string | Buffer>): Promise<Buffer> {
  const files = Object.entries(entries).map(([name, content], i) => {
    const file = path.join(scratch, `eintrag-${i}`);
    fs.writeFileSync(file, content);
    return { name, path: file };
  });
  return buffer(packTar(files));
}

describe('Vollsicherung laden', () => {
  it('gibt es nur für das zuerst angelegte Konto', async () => {
    await gm.post('/api/gms', { name: 'Zweite', password: PASSWORD });
    const second = new Agent(srv.base);
    await second.post('/api/login', { name: 'Zweite', password: PASSWORD });

    expect((await new Agent(srv.base).get('/api/backup')).status).toBe(401);
    expect((await new Agent(srv.base).post('/api/backup', { password: PASSWORD })).status).toBe(
      401,
    );
    expect(await status(second)).toBeNull();
    const denied = await second.post('/api/backup', { password: PASSWORD });
    expect(denied.status).toBe(403);
    expect(denied.json.code).toBe('backupFirstGmOnly');
    expect((await second.get('/api/backup/file')).status).toBe(403);
    expect(await status()).toEqual({ daily: null, fullAt: null, fullActive: false });
  });

  it('verlangt das Passwort und bremst Durchprobieren', async () => {
    const wrong = await gm.post('/api/backup', { password: 'falsch' });
    expect(wrong.status).toBe(403);
    expect(wrong.json.code).toBe('passwordIncorrect');
    expect((await gm.post('/api/backup', {})).status).toBe(400);
    expect((await gm.get('/api/backup/file')).status).toBe(403);
    expect(copies()).toEqual([]);
    for (let i = 0; i < 9; i++) await gm.post('/api/backup', { password: `x${i}` });
    expect((await gm.post('/api/backup', { password: PASSWORD })).status).toBe(429);
  });

  it('liefert Datenbank und Dateien, ohne Anmeldungen, und räumt die Kopie weg', async () => {
    await createAdventure(gm);
    addUpload();
    const session = gm.cookies.get('vtt_gm')!;

    const data = await download();

    const tar = gunzipSync(data);
    expect(tar.includes(IMAGE)).toBe(true);
    expect(tar.includes(session)).toBe(false);
    await vi.waitFor(() => expect(copies()).toEqual([]));
    await vi.waitFor(async () => expect((await status())!.fullAt).toBeGreaterThan(0));
  });

  it('gilt je Passworteingabe einmal und nur für die eigene Sitzung', async () => {
    const other = new Agent(srv.base);
    await other.post('/api/login', { name: 'Leitung', password: PASSWORD });
    const { json } = await gm.post('/api/backup', { password: PASSWORD });

    other.cookies.set('vtt_backup', gm.cookies.get('vtt_backup')!);
    expect((await other.get(json.path)).status).toBe(403);
    const ticket = gm.cookies.get('vtt_backup')!;
    const first = await gm.get(json.path);
    expect(first.status).toBe(200);
    await first.raw.arrayBuffer();
    gm.cookies.set('vtt_backup', ticket);
    expect((await gm.get(json.path)).status).toBe(403);
  });

  it('meldet eine gescheiterte Kopie, ohne Einzelheiten zu verraten', async () => {
    fs.writeFileSync(backupDir(), 'Datei statt Ordner');
    const { status: code, json } = await gm.post('/api/backup', { password: PASSWORD });
    expect(code).toBe(500);
    expect(json.code).toBe('backupFailed');
    expect(JSON.stringify(json)).not.toContain(srv.dataDir);
  });
});

describe('Kopie auf der Platte', () => {
  const full = (ticketMs?: number) =>
    new FullBackups(srv.db, srv.dataDir, backupDir(), () => {}, ticketMs);

  it('verschwindet, wenn sie niemand abholt', async () => {
    const backups = full(20);
    const result = backups.prepare('sitzung');
    expect(copies()).toHaveLength(1);
    await vi.waitFor(() => expect(copies()).toEqual([]));
    expect(backups.open('sitzung', (result as { ticket: string }).ticket)).toBeNull();
  });

  it('verschwindet bei Abbruch, zählt dann nicht und gibt den Platz frei', async () => {
    const backups = full();
    const start = () => {
      const { ticket } = backups.prepare('sitzung') as { ticket: string };
      return backups.open('sitzung', ticket)!;
    };
    const aborted = start();
    expect(backups.prepare('sitzung')).toBe('busy');
    aborted.archive.destroy();
    aborted.end(false);
    await vi.waitFor(() => expect(copies()).toEqual([]));
    expect(backups.lastAt()).toBeNull();
    const complete = start();
    await buffer(complete.archive);
    expect(backups.active).toBe(true);
    complete.end(true);
    expect(backups.active).toBe(false);
    expect(backups.lastAt()).not.toBeNull();
  });

  it('verschwindet auch, wenn der Browser mitten im Laden auflegt', async () => {
    // Unpackbar und größer als alle Puffer, damit das Laden sicher noch läuft.
    addUpload();
    fs.writeFileSync(path.join(srv.dataDir, 'uploads/abenteuer/gross.mp3'), randomBytes(40 << 20));
    const { json } = await gm.post('/api/backup', { password: PASSWORD });
    const abort = new AbortController();
    const res = await fetch(srv.base + json.path, {
      headers: { cookie: gm.cookieHeader },
      signal: abort.signal,
    });
    expect(res.status).toBe(200);
    expect((await status())!.fullActive).toBe(true);
    abort.abort();
    await vi.waitFor(async () =>
      expect(await status()).toMatchObject({ fullActive: false, fullAt: null }),
    );
    await vi.waitFor(() => expect(copies()).toEqual([]));
  });

  it('ein unlesbarer Ordner verhindert den Start nicht', () => {
    fs.writeFileSync(backupDir(), 'Datei statt Ordner');
    expect(full().lastAt()).toBeNull();
  });

  it('wird nach einem Absturz beim nächsten Start entfernt', () => {
    fs.mkdirSync(backupDir(), { recursive: true });
    fs.writeFileSync(path.join(backupDir(), '.vollsicherung-rest.sqlite'), 'x');
    fs.writeFileSync(path.join(backupDir(), 'vtt-2026-12-01.sqlite'), 'x');
    full();
    expect(fs.readdirSync(backupDir())).toEqual(['vtt-2026-12-01.sqlite']);
  });
});

describe('Tägliche Sicherung', () => {
  const opts = () => ({ dir: backupDir(), keepDaily: 7, keepWeekly: 4 });

  it('nennt den Zeitpunkt der letzten', () => {
    const daily = scheduleBackups(srv.db, opts(), () => {});
    daily.stop();
    expect(daily.lastAt()).toBeGreaterThan(Date.now() - 60_000);
    expect(daily.failedAt()).toBeNull();
  });

  it('nennt einen Fehlschlag', () => {
    const dir = path.join(scratch, 'datei');
    fs.writeFileSync(dir, '');
    const log = vi.fn();
    const daily = scheduleBackups(srv.db, { ...opts(), dir: path.join(dir, 'x') }, log);
    daily.stop();
    expect(daily.lastAt()).toBeNull();
    expect(daily.failedAt()).toBeGreaterThan(0);
    expect(log).toHaveBeenCalled();
  });
});

describe('Zurückspielen', () => {
  const target = () => path.join(scratch, 'daten');
  const dbOf = (dir: string) => new DatabaseSync(path.join(dir, 'vtt.sqlite'));
  const names = (dir: string) => {
    const db = dbOf(dir);
    const rows = db.prepare('SELECT name FROM adventures').all() as { name: string }[];
    db.close();
    return rows.map((r) => r.name);
  };

  it('bringt Abenteuer, Dateien und Spieler auf einen leeren zweiten Server', async () => {
    const adv = await createAdventure(gm);
    await joinPlayer(srv.base, adv.inviteToken, 'Alex');
    addUpload();

    const result = await runRestore(target(), source(await download()));

    expect(result).toMatchObject({ ok: true });
    expect(names(target())).toHaveLength(1);
    expect(fs.readFileSync(path.join(target(), 'uploads/abenteuer/bild.webp'), 'utf8')).toBe(IMAGE);
    const db = dbOf(target());
    expect(db.prepare('SELECT name FROM players').get()).toMatchObject({ name: 'Alex' });
    expect(db.prepare('SELECT COUNT(*) AS n FROM sessions').get()).toMatchObject({ n: 0 });
    db.close();
    expect(fs.readdirSync(target()).sort()).toEqual(['uploads', 'vtt.sqlite']);
  });

  it('legt den bisherigen Stand beiseite, auch eine kaputte Datenbank', async () => {
    await createAdventure(gm);
    fs.mkdirSync(path.join(target(), 'uploads/alt'), { recursive: true });
    fs.writeFileSync(path.join(target(), 'uploads/alt/a.webp'), 'alt');
    fs.writeFileSync(path.join(target(), 'vtt.sqlite'), 'kaputt '.repeat(300));

    const result = await runRestore(target(), source(await download()), new Date(0));

    expect(result.ok).toBe(true);
    const aside = path.join(target(), 'vorher-1970-01-01T000000000Z');
    expect(result.lines.join('\n')).toContain(aside);
    expect(fs.readFileSync(path.join(aside, 'uploads/alt/a.webp'), 'utf8')).toBe('alt');
    expect(fs.existsSync(path.join(aside, 'vtt.sqlite'))).toBe(true);
    expect(fs.existsSync(path.join(target(), 'uploads/alt'))).toBe(false);
    expect(names(target())).toHaveLength(1);
  });

  it('räumt den Rest eines abgebrochenen Laufs weg', async () => {
    fs.mkdirSync(path.join(target(), '.wiederherstellung/uploads'), { recursive: true });
    fs.writeFileSync(path.join(target(), '.wiederherstellung/sicherung.sqlite'), 'halb');
    expect(await runRestore(target(), source(await download()))).toMatchObject({ ok: true });
    expect(fs.readdirSync(target()).sort()).toEqual(['uploads', 'vtt.sqlite']);
  });

  it('weigert sich, solange der Spieltisch läuft', async () => {
    await createAdventure(gm);
    const data = await download();
    await createAdventure(gm);
    const result = await runRestore(srv.dataDir, source(data));
    expect(result.ok).toBe(false);
    expect(result.lines[0]).toContain('läuft noch');
    expect((await gm.get('/api/adventures')).json.adventures).toHaveLength(2);
  });

  it('nimmt auch ein vom Browser schon entpacktes Archiv, in beliebigen Stücken', async () => {
    const result = await runRestore(target(), source(gunzipSync(await download()), 1));
    expect(result.ok).toBe(true);
  });

  it('nimmt Archive von sichern.sh (GNU tar) und liefert welche, die tar versteht', async () => {
    addUpload();
    const file = path.join(scratch, 'a.tar.gz');
    fs.writeFileSync(file, await download());
    const dir = path.join(scratch, 'mit-tar');
    fs.mkdirSync(dir);
    // Relative Namen: GNU tar hielte `C:\…` unter Windows für einen anderen Rechner.
    execFileSync('tar', ['-xzf', '../a.tar.gz'], { cwd: dir });
    expect(fs.readFileSync(path.join(dir, 'uploads/abenteuer/bild.webp'), 'utf8')).toBe(IMAGE);
    execFileSync('tar', ['-czf', '../b.tar.gz', 'sicherung.sqlite', 'uploads'], { cwd: dir });
    const again = fs.readFileSync(path.join(scratch, 'b.tar.gz'));
    expect(await runRestore(target(), source(again))).toMatchObject({ ok: true });
    expect(fs.existsSync(path.join(target(), 'uploads/abenteuer/bild.webp'))).toBe(true);
  });

  it.each([
    ['leer', async () => Buffer.alloc(0), 'leer'],
    ['kein Archiv', async () => Buffer.from('Hallo'.repeat(500)), 'kein tar-Archiv'],
    ['abgeschnitten', async () => (await download()).subarray(0, -200), 'unvollständig'],
    ['ohne Datenbank', () => archive({ 'uploads/a/b.webp': 'x' }), 'sicherung.sqlite fehlt'],
    ['Datenbank kaputt', () => archive({ 'sicherung.sqlite': 'x' }), 'unbrauchbar'],
    ['fremder Eintrag', () => archive({ 'adventure.json': '{}' }), 'unerwarteter Eintrag'],
    ['Pfad nach außen', () => archive({ 'uploads/../../boese': 'x' }), 'unerwarteter Eintrag'],
    ['Pfad unter Windows', () => archive({ 'uploads/..\\..\\boese': 'x' }), 'unerwarteter Eintrag'],
    ['absoluter Pfad', () => archive({ '/uploads/boese': 'x' }), 'unerwarteter Eintrag'],
  ])('ändert nichts bei: %s', async (_name, make, message) => {
    const data = await make();
    fs.mkdirSync(target(), { recursive: true });
    fs.writeFileSync(path.join(target(), 'vtt.sqlite'), 'bisher');

    const result = await runRestore(target(), source(data));

    expect(result.ok).toBe(false);
    expect(result.lines[0]).toContain(message);
    expect(result.lines[1]).toBe('Nichts wurde geändert.');
    expect(fs.readdirSync(target())).toEqual(['vtt.sqlite']);
    expect(fs.readFileSync(path.join(target(), 'vtt.sqlite'), 'utf8')).toBe('bisher');
  });

  it('lehnt Verknüpfungen im Archiv ab', async () => {
    const tar = await archive({ 'uploads/a': '' });
    const link = Buffer.from(tar);
    // Typ „2“ (symbolische Verknüpfung) statt „0“, Prüfsumme mitgezogen.
    link.write('2', 156);
    const sum = Number.parseInt(tar.toString('latin1', 148, 154), 8) + 2;
    link.write(sum.toString(8).padStart(6, '0'), 148);
    const result = await runRestore(target(), source(gzipSync(link)));
    expect(result.lines[0]).toContain('Unerwarteter Eintrag');
  });

  it('läuft als Befehl, auch mit relativem Pfad und über die Standardeingabe', async () => {
    await createAdventure(gm);
    const data = await download();
    fs.writeFileSync(path.join(scratch, 'sicherung.tar.gz'), data);
    const run = (arg: string, dataDir: string, input?: Buffer) =>
      execFileSync(
        process.execPath,
        ['--import', 'tsx', path.resolve(import.meta.dirname, '../src/wiederherstellen.ts'), arg],
        {
          ...{ encoding: 'utf8', input, cwd: path.resolve(import.meta.dirname, '..') },
          env: { ...process.env, DATA_DIR: dataDir, INIT_CWD: scratch },
        },
      );
    expect(run('sicherung.tar.gz', target())).toContain('Abenteuer: 1');
    const second = path.join(scratch, 'zwei');
    expect(run('-', second, data)).toContain('Abenteuer: 1');
    expect(names(second)).toHaveLength(1);
  });
});
