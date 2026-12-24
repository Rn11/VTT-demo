import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { safeUnzip } from '../src/zipFiles';

/** Größe laut Verzeichnis: 24 = entpackt, 20 = gepackt. */
const CENTRAL = Buffer.from([0x50, 0x4b, 0x01, 0x02]);

describe('safeUnzip', () => {
  it('zählt bei unkomprimierten Dateien die echte Größe, nicht die behauptete', () => {
    const zip = Buffer.from(zipSync({ a: [new Uint8Array(65 * 1024 * 1024), { level: 0 }] }));
    expect(() => safeUnzip(zip)).toThrow(expect.objectContaining({ code: 'importTooLarge' }));
    zip.writeUInt32LE(0, zip.lastIndexOf(CENTRAL) + 24);
    expect(() => safeUnzip(zip)).toThrow(expect.objectContaining({ code: 'importTooLarge' }));
  });

  it('liest gewöhnliche Archive', () => {
    expect(Object.keys(safeUnzip(zipSync({ a: strToU8('x') })))).toEqual(['a']);
  });
});
