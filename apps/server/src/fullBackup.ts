import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { pipeline, Readable } from 'node:stream';
import { createGzip } from 'node:zlib';
import { uploadsDir } from './assets';
import { writeCopy } from './backup';
import { newId, type Db } from './db';
import { NAME_MAX, packTar, type TarFile } from './tar';

/**
 * Vollsicherung zum Herunterladen: Datenbank und alle Dateien als `.tar.gz`, aufgebaut wie bei
 * `deploy/sichern.sh`. Zurück geht es nur auf dem Server (`wiederherstellen.ts`).
 */

export const DB_ENTRY = 'sicherung.sqlite';
export const UPLOADS_ENTRY = 'uploads';

const COPY_RE = /^\.vollsicherung-.*\.sqlite(\.tmp)?$/;
const MARKER = '.letzte-vollsicherung';
/** Bilder und Ton sind schon gepackt: Mehr Mühe kostet nur Zeit. */
const GZIP_LEVEL = 1;
/** So lange wartet eine vorbereitete Kopie darauf, abgeholt zu werden. */
export const TICKET_MS = 60_000;

/** Anmeldungen gehören nicht in eine Sicherung: Beim Zurückspielen lebten längst beendete wieder auf. */
export function dropSessions(file: string): void {
  const db = new DatabaseSync(file);
  try {
    // secure_delete: Die Schlüssel stünden sonst weiter in freien Seiten der Datei.
    db.exec('PRAGMA secure_delete = ON; DELETE FROM sessions;');
  } finally {
    db.close();
  }
}

/** Alle Dateien unter `uploads/`. Überlange Namen stammen nicht vom Spieltisch und passen nicht ins Archiv. */
function uploadFiles(dataDir: string): TarFile[] {
  const root = uploadsDir(dataDir);
  return fs
    .readdirSync(root, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => {
      const file = path.join(entry.parentPath, entry.name);
      const name = path.relative(root, file).split(path.sep).join('/');
      // Während des Ladens gelöschte Bilder fehlen dann eben auch in der Sicherung.
      return { name: `${UPLOADS_ENTRY}/${name}`, path: file, optional: true };
    })
    .filter(({ name }) => Buffer.byteLength(name) <= NAME_MAX);
}

interface Prepared {
  ticket: string;
  /** SL-Sitzung, die das Passwort eingegeben hat. */
  session: string;
  file: string;
  timer: NodeJS.Timeout;
}

export type PrepareResult = { ticket: string } | 'busy';

/** Höchstens eine Vollsicherung zugleich: Jede braucht auf der Platte so viel Platz wie die Datenbank. */
export class FullBackups {
  private prepared: Prepared | null = null;
  private running = false;

  constructor(
    private readonly db: Db,
    private readonly dataDir: string,
    private readonly dir: string,
    private readonly log: (msg: string, err: unknown) => void,
    private readonly ticketMs = TICKET_MS,
  ) {
    // Reste eines Absturzes mitten im Laden.
    if (!fs.existsSync(dir)) return;
    for (const name of fs.readdirSync(dir)) if (COPY_RE.test(name)) this.remove(this.at(name));
  }

  private at(name: string): string {
    return path.join(this.dir, name);
  }

  private remove(file: string): void {
    try {
      fs.rmSync(file, { force: true });
    } catch (err) {
      this.log('Kopie der Vollsicherung ließ sich nicht löschen', err);
    }
  }

  /** Kopiert die Datenbank; das zurückgegebene Ticket gilt einmal und nur für diese Sitzung. */
  prepare(session: string): PrepareResult {
    if (this.running) return 'busy';
    this.discard();
    const file = writeCopy(this.db, this.dir, `.vollsicherung-${randomUUID()}.sqlite`)!;
    try {
      dropSessions(file);
    } catch (err) {
      this.remove(file);
      throw err;
    }
    const timer = setTimeout(() => this.discard(), this.ticketMs);
    timer.unref();
    this.prepared = { ticket: newId(32), session, file, timer };
    return { ticket: this.prepared.ticket };
  }

  /** Verwirft eine vorbereitete, nicht abgeholte Kopie. */
  discard(): void {
    if (!this.prepared) return;
    clearTimeout(this.prepared.timer);
    this.remove(this.prepared.file);
    this.prepared = null;
  }

  /** Archiv als Datenstrom; null, wenn das Ticket nicht (mehr) gilt. */
  open(session: string, ticket: string): Readable | null {
    const p = this.prepared;
    if (!p || p.session !== session || p.ticket !== ticket) return null;
    // Erst auflisten, dann das Ticket verbrauchen: Scheitert es hier, räumt der Timer auf.
    const files = [{ name: DB_ENTRY, path: p.file }, ...uploadFiles(this.dataDir)];
    clearTimeout(p.timer);
    this.prepared = null;
    this.running = true;
    return pipeline(
      Readable.from(packTar(files), { objectMode: false }),
      createGzip({ level: GZIP_LEVEL }),
      (err) => {
        this.running = false;
        this.remove(p.file);
        if (!err) this.markDone();
        else if ((err as NodeJS.ErrnoException).code !== 'ERR_STREAM_PREMATURE_CLOSE')
          this.log('Vollsicherung abgebrochen', err);
      },
    );
  }

  private markDone(): void {
    try {
      fs.writeFileSync(this.at(MARKER), '');
    } catch (err) {
      this.log('Zeitpunkt der Vollsicherung nicht gespeichert', err);
    }
  }

  /** Wann zuletzt eine Vollsicherung ganz geladen wurde. */
  lastAt(): number | null {
    return fs.statSync(this.at(MARKER), { throwIfNoEntry: false })?.mtimeMs ?? null;
  }
}
