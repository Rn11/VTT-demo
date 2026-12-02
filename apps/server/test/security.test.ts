import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ActionBudget, RateLimiter, ipKey } from '../src/security';
import { trimMessages } from '../src/actions';
import { openDb } from '../src/db';
import { backupNow, backupsToDelete } from '../src/backup';
import { purgeSessions } from '../src/auth';
import { loadConfig } from '../src/config';
import { Agent, setupGm, startServer, type Server } from './helpers';

describe('RateLimiter', () => {
  it('sperrt nach dem Limit und gibt nach Ablauf des Fensters wieder frei', () => {
    let now = 0;
    const rl = new RateLimiter(2, 1000, () => now);
    expect(rl.hit('a')).toBe(0);
    expect(rl.hit('a')).toBe(0);
    expect(rl.hit('a')).toBe(1);
    expect(rl.hit('b')).toBe(0);
    now = 1000;
    expect(rl.hit('a')).toBe(0);
  });
});

describe('Sicherungen', () => {
  it('behält die neuesten Tage und die letzten Sonntage', () => {
    const names = [
      'vtt-2026-11-01.sqlite', // Sonntag
      'vtt-2026-11-08.sqlite', // Sonntag
      'vtt-2026-11-15.sqlite', // Sonntag
      'vtt-2026-11-20.sqlite',
      'vtt-2026-11-21.sqlite',
      'vtt-2026-11-22.sqlite', // Sonntag
      'andere-datei.txt',
    ];
    expect(backupsToDelete(names, 2, 2).sort()).toEqual([
      'vtt-2026-11-01.sqlite',
      'vtt-2026-11-08.sqlite',
      'vtt-2026-11-20.sqlite',
    ]);
  });

  it('schreibt eine lesbare Kopie und nur einmal pro Tag', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vtt-backup-'));
    try {
      const db = new DatabaseSync(':memory:');
      db.exec("CREATE TABLE t (x TEXT); INSERT INTO t VALUES ('hallo');");
      const opts = { dir, keepDaily: 7, keepWeekly: 4 };
      const day = new Date('2026-12-02T12:00:00Z');
      const file = backupNow(db, opts, day);
      expect(file).toBe(path.join(dir, 'vtt-2026-12-02.sqlite'));
      expect(backupNow(db, opts, day)).toBeNull();
      const copy = new DatabaseSync(file!);
      expect(copy.prepare('SELECT x FROM t').get()).toEqual({ x: 'hallo' });
      copy.close();
      db.close();
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('HTTP-Schutz', () => {
  let srv: Server;
  beforeEach(async () => {
    srv = await startServer();
  });
  afterEach(async () => {
    await srv.close();
  });

  it('meldet Gesundheit und setzt Sicherheits-Header', async () => {
    const res = await new Agent(srv.base).get('/api/health');
    expect(res.json).toEqual({ ok: true });
    expect(res.raw.headers.get('x-frame-options')).toBe('DENY');
    expect(res.raw.headers.get('referrer-policy')).toBe('no-referrer');
  });

  it('bremst Passwort-Raten, erfolgreiche Anmeldung bleibt danach möglich', async () => {
    await setupGm(srv.base);
    const a = new Agent(srv.base);
    const statuses: number[] = [];
    for (let i = 0; i < 11; i++) {
      statuses.push((await a.post('/api/login', { name: 'Leitung', password: 'falsch!!' })).status);
    }
    expect(statuses.slice(0, 10).every((s) => s === 401)).toBe(true);
    expect(statuses[10]).toBe(429);
    const blocked = await a.post('/api/login', { name: 'Leitung', password: 'geheim123' });
    expect(blocked.status).toBe(429);
    expect(Number(blocked.raw.headers.get('retry-after'))).toBeGreaterThan(0);
  });

  it('lässt bei gleichzeitiger Einrichtung nur eine Spielleitung zu', async () => {
    const [a, b] = [new Agent(srv.base), new Agent(srv.base)];
    const res = await Promise.all([
      a.post('/api/setup', { name: 'Erste', password: 'geheim123' }),
      b.post('/api/setup', { name: 'Zweite', password: 'geheim123' }),
    ]);
    expect(res.map((r) => r.status).sort()).toEqual([200, 403]);
    expect(srv.db.prepare('SELECT COUNT(*) AS n FROM gm_users').get()).toEqual({ n: 1 });
  });

  it('begrenzt die Zahl der Spieler pro Abenteuer', async () => {
    const gm = await setupGm(srv.base);
    const adv = (await gm.post('/api/adventures', { name: 'Voll', samples: false })).json
      .adventure as { id: string; inviteToken: string };
    const insert = srv.db.prepare(
      'INSERT INTO players (id, adventure_id, name, color, token, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    );
    for (let i = 0; i < 50; i++) insert.run(`p${i}`, adv.id, `Spieler ${i}`, '#fff', `t${i}`, 0);
    const res = await new Agent(srv.base).post(`/api/join/${adv.inviteToken}`, { name: 'Neu' });
    expect(res.status).toBe(409);
    expect(res.json.code).toBe('tooManyPlayers');
  });

  it('räumt abgelaufene Sitzungen weg', async () => {
    await setupGm(srv.base);
    const gmId = (srv.db.prepare('SELECT id FROM gm_users').get() as { id: string }).id;
    srv.db
      .prepare('INSERT INTO sessions (token, gm_id, created_at) VALUES (?, ?, ?)')
      .run('alt', gmId, 0);
    expect(purgeSessions(srv.db)).toBe(1);
    expect(srv.db.prepare("SELECT 1 FROM sessions WHERE token = 'alt'").get()).toBeUndefined();
  });

  it('bremst das Durchprobieren von Einladungslinks', async () => {
    const a = new Agent(srv.base);
    let last = 0;
    for (let i = 0; i < 31; i++) last = (await a.get(`/api/join/falsch${i}`)).status;
    expect(last).toBe(429);
  });
});

describe('Proxy-Vertrauen', () => {
  it('glaubt X-Forwarded-For standardmäßig nur localhost', () => {
    expect(loadConfig({}).trustProxy).toEqual(['loopback']);
    expect(loadConfig({ TRUST_PROXY: 'uniquelocal' }).trustProxy).toEqual(['uniquelocal']);
    expect(loadConfig({ TRUST_PROXY: 'off' }).trustProxy).toBe(false);
  });
});

describe('ipKey', () => {
  it('fasst IPv6 auf /64 zusammen und lässt IPv4 unverändert', () => {
    expect(ipKey('203.0.113.7')).toBe('203.0.113.7');
    expect(ipKey('::ffff:203.0.113.7')).toBe('203.0.113.7');
    expect(ipKey('2001:db8:1:2:aaaa::1')).toBe('2001:db8:1:2::/64');
    expect(ipKey('2001:db8:1:2:bbbb:cccc:dddd:eeee')).toBe('2001:db8:1:2::/64');
    expect(ipKey('2001:db8::1')).toBe('2001:db8:0:0::/64');
  });
});

describe('ActionBudget', () => {
  it('lehnt nach dem Vorrat ab und füllt mit der Zeit nach', () => {
    let now = 0;
    const budget = new ActionBudget(10, 3, () => now);
    expect([budget.take('a'), budget.take('a'), budget.take('a')]).toEqual([true, true, true]);
    expect(budget.take('a')).toBe(false);
    expect(budget.take('b')).toBe(true); // eigener Eimer pro Teilnehmer
    now = 100; // 0,1 s × 10/s = 1 neue Aktion
    expect(budget.take('a')).toBe(true);
    expect(budget.take('a')).toBe(false);
  });
});

describe('trimMessages', () => {
  it('behält nur die neuesten Nachrichten eines Abenteuers', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vtt-trim-'));
    const db = openDb(dir);
    try {
      db.exec('PRAGMA foreign_keys = OFF');
      const ins = db.prepare(
        "INSERT INTO messages (id, adventure_id, kind, author_id, author_name, text, created_at) VALUES (?, ?, 'chat', 'x', 'X', ?, ?)",
      );
      for (let i = 0; i < 10; i++) ins.run(`a${i}`, 'adv1', `t${i}`, i);
      ins.run('b0', 'adv2', 'andere', 0);
      expect(trimMessages(db, 'adv1', 4)).toBe(6);
      const left = db
        .prepare('SELECT id FROM messages ORDER BY adventure_id, created_at')
        .all()
        .map((r) => String(r.id));
      expect(left).toEqual(['a6', 'a7', 'a8', 'a9', 'b0']);
    } finally {
      db.close();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
