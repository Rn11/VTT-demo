import fs from 'node:fs';

/**
 * Kleiner tar-Teil für Vollsicherungen: schreibt und liest nur gewöhnliche Dateien und Ordner (ustar),
 * Stück für Stück, damit auch mehrere GB nicht in den Speicher müssen. `tar -xzf` versteht das Ergebnis.
 */

const BLOCK = 512;
export const NAME_MAX = 100;
const FILE_MODE = 0o600;
/** Größe steht mit 11 Oktalziffern im Kopf: knapp 8 GB je Datei. */
const SIZE_MAX = 0o77777777777;

export class TarError extends Error {}

export interface TarFile {
  /** Name im Archiv, mit `/` getrennt. */
  name: string;
  path: string;
  /** Darf während des Packens verschwinden und fehlt dann einfach. */
  optional?: boolean;
}

const octal = (n: number, digits: number) => `${n.toString(8).padStart(digits, '0')}\0`;

/** Summe aller Bytes des Kopfs; das Feld der Prüfsumme selbst zählt als Leerzeichen. */
const checksum = (head: Buffer): number =>
  head.reduce((sum, byte, i) => sum + (i >= 148 && i < 156 ? 32 : byte), 0);

function header(name: string, size: number, mtimeMs: number): Buffer {
  if (Buffer.byteLength(name) > NAME_MAX) throw new TarError(`Dateiname zu lang: ${name}`);
  if (size > SIZE_MAX) throw new TarError(`Datei zu groß: ${name}`);
  const head = Buffer.alloc(BLOCK);
  head.write(name, 0);
  head.write(octal(FILE_MODE, 7), 100);
  head.write(octal(0, 7), 108);
  head.write(octal(0, 7), 116);
  head.write(octal(size, 11), 124);
  head.write(octal(Math.max(0, Math.floor(mtimeMs / 1000)), 11), 136);
  head.write('0', 156);
  head.write('ustar\x0000', 257, 'latin1');
  head.write(`${checksum(head).toString(8).padStart(6, '0')}\0 `, 148);
  return head;
}

const padding = (size: number) => (BLOCK - (size % BLOCK)) % BLOCK;

async function* packFile(file: TarFile): AsyncGenerator<Buffer> {
  let handle: fs.promises.FileHandle;
  try {
    handle = await fs.promises.open(file.path, 'r');
  } catch (err) {
    if (file.optional && (err as NodeJS.ErrnoException).code === 'ENOENT') return;
    throw err;
  }
  try {
    const { size, mtimeMs } = await handle.stat();
    yield header(file.name, size, mtimeMs);
    if (size === 0) return;
    let sent = 0;
    for await (const chunk of handle.createReadStream({ end: size - 1, autoClose: false })) {
      sent += (chunk as Buffer).length;
      yield chunk as Buffer;
    }
    if (sent !== size) throw new TarError(`Datei hat sich geändert: ${file.name}`);
    yield Buffer.alloc(padding(size));
  } finally {
    await handle.close();
  }
}

export async function* packTar(files: Iterable<TarFile>): AsyncGenerator<Buffer> {
  for (const file of files) yield* packFile(file);
  yield Buffer.alloc(2 * BLOCK);
}

/** Liest genau so viele Bytes, wie verlangt werden, egal wie die Quelle sie stückelt. */
class ByteReader {
  private rest: Buffer = Buffer.alloc(0);
  private readonly source: AsyncIterator<Buffer>;

  constructor(source: AsyncIterable<Buffer>) {
    this.source = source[Symbol.asyncIterator]();
  }

  async *take(bytes: number): AsyncGenerator<Buffer> {
    let missing = bytes;
    while (missing > 0) {
      if (this.rest.length === 0) {
        const next = await this.source.next();
        if (next.done) throw new TarError('Das Archiv ist unvollständig.');
        this.rest = next.value;
      }
      const part = this.rest.subarray(0, missing);
      this.rest = this.rest.subarray(part.length);
      missing -= part.length;
      yield part;
    }
  }

  async block(): Promise<Buffer> {
    const parts: Buffer[] = [];
    for await (const part of this.take(BLOCK)) parts.push(part);
    return Buffer.concat(parts);
  }

  async skip(bytes: number): Promise<void> {
    for await (const part of this.take(bytes)) void part;
  }

  /** Bis zum Ende lesen: Erst dann hat gzip seine Prüfsumme verglichen. */
  async drain(): Promise<void> {
    while (!(await this.source.next()).done);
  }

  /** Quelle schließen, auch mitten im Archiv. */
  async close(): Promise<void> {
    await this.source.return?.();
  }
}

const text = (head: Buffer, from: number, length: number): string => {
  const field = head.subarray(from, from + length);
  const end = field.indexOf(0);
  return field.subarray(0, end < 0 ? length : end).toString('utf8');
};

function number(head: Buffer, from: number, length: number): number {
  const digits = text(head, from, length).trim();
  if (!/^[0-7]+$/.test(digits)) throw new TarError('Das ist kein tar-Archiv.');
  return Number.parseInt(digits, 8);
}

export interface TarEntry {
  name: string;
  directory: boolean;
  /** Inhalt; `onEntry` muss ihn ganz lesen. Bei Ordnern leer. */
  body: AsyncIterable<Buffer>;
}

/** Ruft `onEntry` für jeden Eintrag auf; alles außer Dateien und Ordnern (etwa Verknüpfungen) ist ein Fehler. */
export async function readTar(
  source: AsyncIterable<Buffer>,
  onEntry: (entry: TarEntry) => Promise<void>,
): Promise<void> {
  const reader = new ByteReader(source);
  try {
    await readEntries(reader, onEntry);
    await reader.drain();
  } finally {
    await reader.close();
  }
}

async function readEntries(
  reader: ByteReader,
  onEntry: (entry: TarEntry) => Promise<void>,
): Promise<void> {
  for (;;) {
    const head = await reader.block();
    if (head.every((byte) => byte === 0)) return;
    if (number(head, 148, 8) !== checksum(head)) throw new TarError('Das ist kein tar-Archiv.');
    const type = text(head, 156, 1) || '0';
    // Nur bei ustar steht hier ein Namensanfang; GNU tar legt dort anderes ab.
    const prefix = head.toString('latin1', 257, 263) === 'ustar\0' ? text(head, 345, 155) : '';
    const name = prefix ? `${prefix}/${text(head, 0, NAME_MAX)}` : text(head, 0, NAME_MAX);
    if (type !== '0' && type !== '5')
      throw new TarError(`Unerwarteter Eintrag im Archiv: ${JSON.stringify(name)}`);
    const size = number(head, 124, 12);
    await onEntry({ name, directory: type === '5', body: reader.take(size) });
    await reader.skip(padding(size));
  }
}
