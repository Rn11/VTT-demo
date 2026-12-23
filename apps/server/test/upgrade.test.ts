import { mkdirSync, mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { backupBeforeUpgrade, backupsToDelete } from '../src/backup';
import { openDb } from '../src/db';

let dir: string;
const backups = () => {
  try {
    return readdirSync(join(dir, 'backups')).sort();
  } catch {
    return [];
  }
};
/** Datenbank einer älteren Version: eine Spalte und eine Tabelle fehlen. */
const makeOld = () => {
  const db = openDb(dir);
  db.exec("INSERT INTO gm_users VALUES ('g', 'Max', 'x', 0)");
  db.exec('ALTER TABLE scenes DROP COLUMN crawl; DROP TABLE co_gms');
  db.close();
};
const columns = (db: DatabaseSync) =>
  (db.prepare('PRAGMA table_info(scenes)').all() as { name: string }[]).map((c) => c.name);

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'vtt-upgrade-'));
  vi.spyOn(console, 'log').mockImplementation(() => undefined);
});
afterEach(() => {
  vi.restoreAllMocks();
  rmSync(dir, { recursive: true, force: true });
});

it('neue und aktuelle Datenbanken brauchen keine Sicherung', () => {
  openDb(dir).close();
  openDb(dir).close();
  expect(backups()).toEqual([]);
});

it('sichert den alten Stand vor dem Umbau, nur für den Server lesbar', () => {
  makeOld();
  const db = openDb(dir);
  expect(columns(db)).toContain('crawl');
  db.close();

  const [name, ...rest] = backups();
  expect(name).toMatch(/^vtt-vor-umbau-.*\.sqlite$/);
  expect(rest).toEqual([]);
  const file = join(dir, 'backups', name!);
  expect(statSync(file).mode & 0o777).toBe(0o600);
  const copy = new DatabaseSync(file);
  expect(columns(copy)).not.toContain('crawl');
  expect({ ...copy.prepare('SELECT name FROM gm_users').get() }).toEqual({ name: 'Max' });
  copy.close();

  openDb(dir).close();
  expect(backups()).toHaveLength(1);
});

it('ohne Sicherung kein Umbau', () => {
  makeOld();
  const blocked = join(dir, 'datei');
  writeFileSync(blocked, '');
  expect(() => openDb(dir, blocked)).toThrow('Sicherung vor dem Umbau');
  const db = new DatabaseSync(join(dir, 'vtt.sqlite'));
  expect(columns(db)).not.toContain('crawl');
  db.close();
});

it('volle Platte: abgebrochene Sicherung hinterlässt keine halbe Datei', () => {
  const full = {
    prepare: () => ({
      run: (file: string) => {
        writeFileSync(file, 'halb');
        throw new Error('disk I/O error');
      },
    }),
  } as unknown as DatabaseSync;
  expect(() => backupBeforeUpgrade(full, join(dir, 'voll'))).toThrow('disk I/O error');
  expect(readdirSync(join(dir, 'voll'))).toEqual([]);
});

it('gescheiterter Umbau lässt die Datenbank unverändert und hinterlässt keine Kopie', () => {
  makeOld();
  const raw = new DatabaseSync(join(dir, 'vtt.sqlite'));
  // Eine Ansicht auf dem Platz einer Tabelle lässt den Umbau mittendrin scheitern.
  raw.exec('DROP TABLE notes; CREATE VIEW notes AS SELECT 1 AS id');
  raw.close();
  expect(() => openDb(dir)).toThrow();
  const db = new DatabaseSync(join(dir, 'vtt.sqlite'));
  expect(columns(db)).not.toContain('crawl');
  expect(db.prepare("SELECT 1 FROM sqlite_master WHERE name = 'co_gms'").get()).toBeUndefined();
  db.close();
  expect(backups()).toEqual([]);
});

it('behält fünf Umbau-Sicherungen; das tägliche Aufräumen lässt sie stehen', () => {
  makeOld();
  mkdirSync(join(dir, 'backups'), { recursive: true });
  for (let i = 1; i <= 6; i++)
    writeFileSync(join(dir, 'backups', `vtt-vor-umbau-2026-01-0${i}T000000000Z.sqlite`), '');
  openDb(dir).close();
  const names = backups();
  expect(names).toHaveLength(5);
  expect(names[0]).toContain('2026-01-03');
  expect(backupsToDelete(names, 1, 0)).toEqual([]);
});
