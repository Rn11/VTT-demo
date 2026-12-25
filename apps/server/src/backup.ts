import fs from 'node:fs';
import path from 'node:path';
import type { Db } from './db';

const FILE_RE = /^vtt-(\d{4}-\d{2}-\d{2})\.sqlite$/;

const UPGRADE_RE = /^vtt-vor-umbau-.*\.sqlite$/;
/** So viele Sicherungen von früheren Umbauten bleiben. */
const KEEP_UPGRADES = 5;

export interface BackupOptions {
  dir: string;
  /** Wie viele tägliche Sicherungen bleiben. */
  keepDaily: number;
  /** Wie viele wöchentliche (Sonntags-)Sicherungen zusätzlich bleiben. */
  keepWeekly: number;
}

function day(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** Konsistente Kopie der Datenbank; null, wenn es die Datei schon gibt. */
export function writeCopy(db: Db, dir: string, name: string): string | null {
  // Enthält Passwort-Hashes und Zugangs-Tokens: nur für den Server-Benutzer lesbar.
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const file = path.join(dir, name);
  if (fs.existsSync(file)) return null;
  const tmp = `${file}.tmp`;
  fs.rmSync(tmp, { force: true });
  // VACUUM INTO schreibt eine konsistente Kopie, auch während der Server läuft.
  try {
    db.prepare('VACUUM INTO ?').run(tmp);
    fs.chmodSync(tmp, 0o600);
    fs.renameSync(tmp, file);
  } catch (err) {
    // Volle Platte: keine halbe Kopie liegen lassen, sonst wächst der Rest mit jedem Start.
    fs.rmSync(tmp, { force: true });
    throw err;
  }
  return file;
}

/** Legt die Sicherung für heute an, falls sie fehlt. Liefert den Pfad oder null. */
export function backupNow(db: Db, opts: BackupOptions, now = new Date()): string | null {
  return writeCopy(db, opts.dir, `vtt-${day(now)}.sqlite`);
}

/** Sichert den Stand vor einem Umbau; tägliches Aufräumen rührt diese Dateien nicht an. */
export function backupBeforeUpgrade(db: Db, dir: string, now = new Date()): string | null {
  const stamp = now.toISOString().replace(/[:.]/g, '');
  return writeCopy(db, dir, `vtt-vor-umbau-${stamp}.sqlite`);
}

/** Nach geglücktem Umbau: nur die neuesten Umbau-Sicherungen behalten. */
export function pruneUpgradeBackups(dir: string): void {
  const names = fs.readdirSync(dir).filter((n) => UPGRADE_RE.test(n));
  for (const name of names.sort().reverse().slice(KEEP_UPGRADES))
    fs.rmSync(path.join(dir, name), { force: true });
}

/** Welche Sicherungen gelöscht werden: alles außer den neuesten täglichen und wöchentlichen. */
export function backupsToDelete(names: string[], keepDaily: number, keepWeekly: number): string[] {
  const dated = names
    .map((name) => ({ name, date: FILE_RE.exec(name)?.[1] }))
    .filter((b): b is { name: string; date: string } => Boolean(b.date))
    .sort((a, b) => b.date.localeCompare(a.date));
  // Die neueste Sicherung bleibt immer.
  const keep = new Set(dated.slice(0, Math.max(1, keepDaily)).map((b) => b.name));
  const sundays = dated.filter((b) => new Date(`${b.date}T00:00:00Z`).getUTCDay() === 0);
  for (const b of sundays.slice(0, keepWeekly)) keep.add(b.name);
  return dated.filter((b) => !keep.has(b.name)).map((b) => b.name);
}

export function pruneBackups(opts: BackupOptions): void {
  if (!fs.existsSync(opts.dir)) return;
  for (const name of backupsToDelete(fs.readdirSync(opts.dir), opts.keepDaily, opts.keepWeekly)) {
    fs.rmSync(path.join(opts.dir, name), { force: true });
  }
}

/** Zeitpunkt der neuesten täglichen Sicherung. */
function newestBackupAt(dir: string): number | null {
  if (!fs.existsSync(dir)) return null;
  const newest = fs
    .readdirSync(dir)
    .filter((name) => FILE_RE.test(name))
    .sort()
    .at(-1);
  if (!newest) return null;
  return fs.statSync(path.join(dir, newest), { throwIfNoEntry: false })?.mtimeMs ?? null;
}

export interface DailyBackups {
  stop: () => void;
  lastAt: () => number | null;
  /** Wann der letzte Versuch scheiterte; null, wenn er klappte. */
  failedAt: () => number | null;
}

/** Sichert beim Start und danach stündlich geprüft einmal pro Tag. */
export function scheduleBackups(
  db: Db,
  opts: BackupOptions,
  log: (msg: string, err?: unknown) => void,
): DailyBackups {
  let failedAt: number | null = null;
  const run = () => {
    try {
      backupNow(db, opts);
      failedAt = null;
    } catch (err) {
      failedAt = Date.now();
      log('Sicherung fehlgeschlagen', err);
      return;
    }
    try {
      pruneBackups(opts);
    } catch (err) {
      log('Alte Sicherungen ließen sich nicht aufräumen', err);
    }
  };
  run();
  const timer = setInterval(run, 60 * 60_000);
  timer.unref();
  return {
    stop: () => clearInterval(timer),
    lastAt: () => {
      try {
        return newestBackupAt(opts.dir);
      } catch (err) {
        log('Ordner der Sicherungen ist nicht lesbar', err);
        return null;
      }
    },
    failedAt: () => failedAt,
  };
}
