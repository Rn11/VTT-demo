import fs from 'node:fs';
import path from 'node:path';
import type { Db } from './db';

const FILE_RE = /^vtt-(\d{4}-\d{2}-\d{2})\.sqlite$/;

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

/** Legt die Sicherung für heute an, falls sie fehlt. Liefert den Pfad oder null. */
export function backupNow(db: Db, opts: BackupOptions, now = new Date()): string | null {
  // Enthält Passwort-Hashes und Zugangs-Tokens: nur für den Server-Benutzer lesbar.
  fs.mkdirSync(opts.dir, { recursive: true, mode: 0o700 });
  const file = path.join(opts.dir, `vtt-${day(now)}.sqlite`);
  if (fs.existsSync(file)) return null;
  const tmp = `${file}.tmp`;
  fs.rmSync(tmp, { force: true });
  // VACUUM INTO schreibt eine konsistente Kopie, auch während der Server läuft.
  db.prepare('VACUUM INTO ?').run(tmp);
  fs.chmodSync(tmp, 0o600);
  fs.renameSync(tmp, file);
  return file;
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

/** Sichert beim Start und danach stündlich geprüft einmal pro Tag. */
export function scheduleBackups(
  db: Db,
  opts: BackupOptions,
  log: (msg: string, err?: unknown) => void,
): () => void {
  const run = () => {
    try {
      backupNow(db, opts);
      pruneBackups(opts);
    } catch (err) {
      log('Sicherung fehlgeschlagen', err);
    }
  };
  run();
  const timer = setInterval(run, 60 * 60_000);
  timer.unref();
  return () => clearInterval(timer);
}
