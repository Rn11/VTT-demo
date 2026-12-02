import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startServer, type Server } from './helpers';

describe('Gebauter Client', () => {
  let srv: Server;
  let clientDir: string;
  const js = 'console.log("Spieltisch");'.repeat(200);

  beforeAll(async () => {
    // Liegt selbst unter einem Ordner „assets“: nur <clientDir>/assets/ darf immutable sein.
    const parent = fs.mkdtempSync(path.join(os.tmpdir(), 'vtt-client-'));
    clientDir = path.join(parent, 'assets', 'client');
    fs.mkdirSync(path.join(clientDir, 'assets'), { recursive: true });
    fs.writeFileSync(path.join(clientDir, 'robots.txt'), 'User-agent: *');
    fs.writeFileSync(
      path.join(clientDir, 'index.html'),
      '<!doctype html><title>Spieltisch</title>',
    );
    const file = path.join(clientDir, 'assets', 'index-abc123.js');
    fs.writeFileSync(file, js);
    fs.writeFileSync(`${file}.br`, zlib.brotliCompressSync(js));
    fs.writeFileSync(`${file}.gz`, zlib.gzipSync(js));
    srv = await startServer({ clientDir });
  });
  afterAll(async () => {
    await srv.close();
    fs.rmSync(path.dirname(path.dirname(clientDir)), { recursive: true, force: true });
  });

  it('liefert vorab komprimierte Dateien und lässt gehashte Dateien dauerhaft im Cache', async () => {
    const res = await fetch(`${srv.base}/assets/index-abc123.js`, {
      headers: { 'accept-encoding': 'br' },
    });
    expect(res.status).toBe(200);
    expect(res.headers.get('content-encoding')).toBe('br');
    expect(res.headers.get('cache-control')).toBe('public, max-age=31536000, immutable');
    expect(await res.text()).toBe(js); // fetch entpackt
  });

  it('ohne Kompression im Browser: Originaldatei', async () => {
    const res = await fetch(`${srv.base}/assets/index-abc123.js`, {
      headers: { 'accept-encoding': 'identity' },
    });
    expect(res.headers.get('content-encoding')).toBeNull();
    expect(await res.text()).toBe(js);
  });

  it('Dateien außerhalb von /assets/ nicht dauerhaft cachen', async () => {
    const res = await fetch(`${srv.base}/robots.txt`);
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control') ?? '').not.toContain('immutable');
    await res.text();
  });

  it('Seiten-HTML wird nicht dauerhaft gecacht', async () => {
    const res = await fetch(`${srv.base}/a/xyz`);
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control') ?? '').not.toContain('immutable');
    await res.text();
  });
});
