/**
 * Vergessenes SL-Passwort neu setzen: `npm run passwort [-- "Name"]` auf dem Server, auch während er läuft.
 * Das neue Passwort ist zufällig und steht nur in der Ausgabe: So landet keins in der Befehlshistorie.
 */
import { randomInt } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';
import { resetPassword } from './auth';
import { loadConfig } from './config';
import type { Db } from './db';

/** Ohne Verwechsler wie 0/O und 1/l; 20 Zeichen ergeben über 110 Bit. */
const ALPHABET = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const PASSWORD_LENGTH = 20;
const BUSY_TIMEOUT_MS = 10_000;

const randomPassword = () =>
  Array.from({ length: PASSWORD_LENGTH }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');

/** Namen sind frei wählbar: Steuerzeichen könnten die Ausgabe im Terminal verfälschen. */
const printable = (name: string) => name.replace(/[\p{Cc}\p{Cf}]/gu, '');

/** Öffnet nur eine vorhandene Datenbank; anlegen und umbauen bleibt Sache des Servers. */
function openExisting(dataDir: string): Db | null {
  const file = path.join(dataDir, 'vtt.sqlite');
  if (!fs.existsSync(file)) return null;
  const db = new DatabaseSync(file);
  db.exec(`PRAGMA busy_timeout = ${BUSY_TIMEOUT_MS}; PRAGMA foreign_keys = ON;`);
  return db;
}

export interface ResetResult {
  ok: boolean;
  lines: string[];
}

const failed = (...lines: string[]): ResetResult => ({ ok: false, lines });

/** Ohne `name` geht es nur, wenn es genau ein Konto gibt. */
export async function runReset(dataDir: string, name?: string): Promise<ResetResult> {
  const db = openExisting(dataDir);
  if (!db)
    return failed(
      `Keine Datenbank in ${dataDir}. Benutzt der Server einen anderen Ordner, DATA_DIR genauso setzen.`,
    );
  try {
    const all = db.prepare('SELECT id, name FROM gm_users ORDER BY created_at').all() as {
      id: string;
      name: string;
    }[];
    const wanted = name?.trim();
    const found = wanted
      ? (db.prepare('SELECT id, name FROM gm_users WHERE name = ?').get(wanted) as
          (typeof all)[number] | undefined)
      : all.length === 1
        ? all[0]
        : undefined;
    if (!found) {
      if (all.length === 0) return failed('Es gibt noch kein Spielleiter-Konto.');
      return failed(
        wanted ? 'Kein Konto mit diesem Namen. Vorhanden:' : 'Mehrere Konten. Bitte Namen angeben:',
        ...all.map((g) => `  ${printable(g.name)}`),
        'Aufruf: npm run passwort -- "Name"',
      );
    }
    const password = randomPassword();
    if (!(await resetPassword(db, found.id, password)))
      return failed('Das Konto gibt es nicht mehr.');
    return {
      ok: true,
      lines: [
        `Konto: ${printable(found.name)}`,
        `Neues Passwort: ${password}`,
        'Alle Geräte dieses Kontos sind abgemeldet. Nach dem Anmelden auf der Übersicht ein eigenes Passwort vergeben.',
      ],
    };
  } finally {
    db.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) {
  const { ok, lines } = await runReset(loadConfig().dataDir, process.argv[2]);
  for (const line of lines) (ok ? console.log : console.error)(line);
  process.exitCode = ok ? 0 : 1;
}
