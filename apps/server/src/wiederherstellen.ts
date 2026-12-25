/**
 * Vollsicherung zurückspielen: `npm run wiederherstellen -- <Datei>` auf dem Server, `-` liest von der
 * Standardeingabe (Docker). Der Spieltisch muss gestoppt sein; der bisherige Stand bleibt im Datenordner liegen.
 */
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { pipeline } from 'node:stream/promises';
import { pathToFileURL } from 'node:url';
import { createGunzip } from 'node:zlib';
import { loadConfig } from './config';
import { DB_ENTRY, UPLOADS_ENTRY, dropSessions } from './fullBackup';
import { readTar, TarError, type TarEntry } from './tar';

const DB_FILE = 'vtt.sqlite';
/** Alles, was zum bisherigen Stand gehört und beiseitegelegt wird. */
const CURRENT = [DB_FILE, `${DB_FILE}-wal`, `${DB_FILE}-shm`, UPLOADS_ENTRY];
const BUSY_CODES = new Set([5, 6]);
const GZIP_MAGIC = [0x1f, 0x8b];
/** Namensteil unter `uploads/`: bleibt im Ordner, auch unter Windows (`\`, `C:`). */
const isSegment = (part: string) =>
  part !== '' && part !== '.' && part !== '..' && !/[\\:\p{Cc}]/u.test(part);

/** Fehler mit einem Text für den Menschen am Terminal. */
class RestoreError extends Error {}

/** Mitten im Tausch gescheitert und auch der Weg zurück ging nicht: Dateien liegen an zwei Orten. */
class HalfwayError extends Error {}

const RUNNING = 'Der Spieltisch läuft noch. Erst stoppen, dann zurückspielen.';

/** Hält noch jemand die Datenbank offen? Nur dann verweigert SQLite den Wechsel aus dem WAL-Modus. */
function inUse(dataDir: string): boolean {
  const file = path.join(dataDir, DB_FILE);
  if (!fs.existsSync(file)) return false;
  let db: DatabaseSync | null = null;
  try {
    db = new DatabaseSync(file);
    db.exec('PRAGMA busy_timeout = 500; PRAGMA journal_mode = DELETE;');
    return false;
  } catch (err) {
    // Eine kaputte Datenbank ist gerade der Grund zum Zurückspielen und kein Hindernis.
    return BUSY_CODES.has((err as { errcode?: number }).errcode ?? 0);
  } finally {
    db?.close();
  }
}

/** Entpackt auch `.tar`: Manche Browser packen beim Laden schon aus. */
async function* unpacked(source: AsyncIterable<Buffer>): AsyncGenerator<Buffer> {
  const chunks = source[Symbol.asyncIterator]();
  let start = Buffer.alloc(0);
  while (start.length < GZIP_MAGIC.length) {
    const next = await chunks.next();
    if (next.done) throw new RestoreError('Die Datei ist leer.');
    start = Buffer.concat([start, next.value]);
  }
  const all = async function* () {
    yield start;
    yield* { [Symbol.asyncIterator]: () => chunks };
  };
  if (!GZIP_MAGIC.every((byte, i) => start[i] === byte)) return yield* all();
  const gunzip = createGunzip();
  // Fehler kommen beim Lesen aus gunzip an; hier nur nicht unbehandelt lassen.
  pipeline(all, gunzip).catch(() => {});
  yield* gunzip as AsyncIterable<Buffer>;
}

/** Wohin ein Eintrag gehört; null = Ordner, der ohnehin entsteht. Alles andere ist ein Fehler. */
function target(staging: string, { name, directory }: TarEntry): string | null {
  const parts = name.replace(/\/$/, '').split('/');
  const upload = parts[0] === UPLOADS_ENTRY && parts.slice(1).every(isSegment);
  if (directory && upload) return null;
  if (!directory && (name === DB_ENTRY || (upload && parts.length > 1)))
    return path.join(staging, ...parts);
  throw new RestoreError(
    `Das ist keine Vollsicherung: unerwarteter Eintrag ${JSON.stringify(name)}.`,
  );
}

async function unpack(source: AsyncIterable<Buffer>, staging: string): Promise<void> {
  fs.mkdirSync(path.join(staging, UPLOADS_ENTRY), { recursive: true });
  await readTar(unpacked(source), async (entry) => {
    const file = target(staging, entry);
    if (!file) return;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const mode = entry.name === DB_ENTRY ? 0o600 : 0o644;
    await pipeline(entry.body, fs.createWriteStream(file, { flags: 'wx', mode }));
  });
}

/** Prüft die Datenbank aus dem Archiv und beendet alle Anmeldungen darin. */
function checkDatabase(file: string): { adventures: number } {
  if (!fs.existsSync(file))
    throw new RestoreError(`Das ist keine Vollsicherung: ${DB_ENTRY} fehlt.`);
  try {
    dropSessions(file);
    const db = new DatabaseSync(file, { readOnly: true });
    try {
      const check = db.prepare('PRAGMA quick_check').get() as { quick_check: string };
      if (check.quick_check !== 'ok') throw new Error(check.quick_check);
      const count = (table: 'gm_users' | 'adventures') =>
        Number((db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n);
      if (count('gm_users') === 0) throw new Error('kein Konto');
      return { adventures: count('adventures') };
    } finally {
      db.close();
    }
  } catch (err) {
    throw new RestoreError(`Die Datenbank im Archiv ist unbrauchbar (${(err as Error).message}).`);
  }
}

/** Verschiebt alles oder nichts. */
function moveAll(moves: readonly (readonly [from: string, to: string])[]): void {
  const done: (readonly [string, string])[] = [];
  try {
    for (const move of moves) {
      fs.renameSync(...move);
      done.push(move);
    }
  } catch (err) {
    try {
      for (const [from, to] of done.reverse()) fs.renameSync(to, from);
    } catch {
      throw new HalfwayError((err as Error).message);
    }
    throw err;
  }
}

/** Legt den bisherigen Stand beiseite und setzt den neuen ein; liefert den Ordner des alten. */
function swap(dataDir: string, staging: string, now: Date): string | null {
  const old = CURRENT.filter((name) => fs.existsSync(path.join(dataDir, name)));
  const aside = path.join(dataDir, `vorher-${now.toISOString().replace(/[:.]/g, '')}`);
  if (old.length > 0) fs.mkdirSync(aside, { mode: 0o700 });
  try {
    moveAll([
      ...old.map((name) => [path.join(dataDir, name), path.join(aside, name)] as const),
      [path.join(staging, UPLOADS_ENTRY), path.join(dataDir, UPLOADS_ENTRY)],
      [path.join(staging, DB_ENTRY), path.join(dataDir, DB_FILE)],
    ]);
  } catch (err) {
    if (err instanceof HalfwayError)
      throw new HalfwayError(`${err.message}. Teile des bisherigen Stands liegen in ${aside}`);
    if (old.length > 0) fs.rmdirSync(aside);
    throw err;
  }
  return old.length > 0 ? aside : null;
}

/** Verständlicher Text für erwartbare Fehler. */
function reasonOf(err: unknown): string | null {
  if (err instanceof RestoreError || err instanceof TarError) return err.message;
  const code = String((err as NodeJS.ErrnoException).code);
  if (code.startsWith('Z_')) return 'Das Archiv ist beschädigt oder unvollständig.';
  return code === 'ENOSPC' ? 'Auf der Platte ist nicht genug Platz.' : null;
}

export interface RestoreResult {
  ok: boolean;
  lines: string[];
}

export async function runRestore(
  dataDir: string,
  source: AsyncIterable<Buffer>,
  now = new Date(),
): Promise<RestoreResult> {
  const staging = path.join(dataDir, '.wiederherstellung');
  try {
    if (inUse(dataDir)) throw new RestoreError(RUNNING);
    // Rest eines mit Strg+C abgebrochenen Laufs.
    fs.rmSync(staging, { recursive: true, force: true });
    fs.mkdirSync(staging, { recursive: true, mode: 0o700 });
    await unpack(source, staging);
    const { adventures } = checkDatabase(path.join(staging, DB_ENTRY));
    // Das Entpacken kann dauern: Inzwischen könnte ihn jemand gestartet haben.
    if (inUse(dataDir)) throw new RestoreError(RUNNING);
    const aside = swap(dataDir, staging, now);
    return {
      ok: true,
      lines: [
        `Zurückgespielt nach ${dataDir}, Abenteuer: ${adventures}.`,
        ...(aside ? [`Der bisherige Stand liegt in ${aside} und kann später weg.`] : []),
        'Jetzt den Spieltisch starten. Alle Spielleitungen melden sich neu an, mit dem Passwort von damals.',
      ],
    };
  } catch (err) {
    const failed = `Zurückspielen fehlgeschlagen: ${(err as Error).message}`;
    if (err instanceof HalfwayError)
      return { ok: false, lines: [failed, 'Von Hand zurück in den Datenordner verschieben.'] };
    return { ok: false, lines: [reasonOf(err) ?? failed, 'Nichts wurde geändert.'] };
  } finally {
    fs.rmSync(staging, { recursive: true, force: true });
  }
}

async function main(arg: string | undefined): Promise<RestoreResult> {
  if (!arg) return { ok: false, lines: ['Aufruf: npm run wiederherstellen -- <Datei.tar.gz>'] };
  const { dataDir } = loadConfig();
  if (arg === '-') return runRestore(dataDir, process.stdin);
  // npm startet den Befehl in apps/server; Pfade gelten ab dem Projektordner.
  const file = path.resolve(process.env.INIT_CWD ?? '.', arg);
  if (!fs.statSync(file, { throwIfNoEntry: false })?.isFile())
    return { ok: false, lines: [`Datei nicht gefunden: ${file}`] };
  return runRestore(dataDir, fs.createReadStream(file));
}

if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) {
  const { ok, lines } = await main(process.argv[2]);
  for (const line of lines) (ok ? console.log : console.error)(line);
  process.exitCode = ok ? 0 : 1;
}
