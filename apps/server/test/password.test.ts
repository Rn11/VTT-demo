import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { changePassword, createSession, hashPassword, loginGm } from '../src/auth';
import { runReset } from '../src/passwort';
import {
  Agent,
  Client,
  createAdventure,
  joinPlayer,
  setupGm,
  startServer,
  type Server,
} from './helpers';

const OLD = 'geheim123';
const NEW = 'ganz-neu-456';
const SESSION_ENDED = 4440;

let srv: Server;
let gm: Agent;
beforeEach(async () => {
  srv = await startServer();
  gm = await setupGm(srv.base);
});
afterEach(async () => {
  await srv.close();
});

const login = async (password: string, name = 'Leitung') => {
  const agent = new Agent(srv.base);
  const { status } = await agent.post('/api/login', { name, password });
  return { agent, status };
};
const me = async (agent: Agent) => (await agent.get('/api/me')).json.gm as { name: string } | null;

describe('Passwort ändern', () => {
  it('verlangt Anmeldung, altes Passwort und ein ausreichend langes neues', async () => {
    const body = { current: OLD, next: NEW };
    expect((await new Agent(srv.base).post('/api/password', body)).status).toBe(401);
    const wrong = await gm.post('/api/password', { current: 'falsch', next: NEW });
    expect(wrong.status).toBe(403);
    expect(wrong.json.code).toBe('wrongPassword');
    expect((await gm.post('/api/password', { current: OLD, next: 'kurz' })).status).toBe(400);
    expect((await login(OLD)).status).toBe(200);
  });

  it('gilt sofort, erneuert die eigene Sitzung und meldet andere Geräte ab', async () => {
    const { agent: other } = await login(OLD);
    const before = new Agent(srv.base);
    before.cookies = new Map(gm.cookies);

    expect((await gm.post('/api/password', { current: OLD, next: NEW })).status).toBe(200);

    expect(await me(gm)).toMatchObject({ name: 'Leitung' });
    expect(await me(other)).toBeNull();
    // Kopierter Schlüssel des eigenen Geräts gilt auch nicht mehr.
    expect(await me(before)).toBeNull();
    expect((await login(OLD)).status).toBe(401);
    expect((await login(NEW)).status).toBe(200);
  });

  it('lässt andere Konten in Ruhe', async () => {
    await gm.post('/api/gms', { name: 'Zweite', password: 'anders-789' });
    const { agent: second } = await login('anders-789', 'Zweite');
    await gm.post('/api/password', { current: OLD, next: NEW });
    expect(await me(second)).toMatchObject({ name: 'Zweite' });
  });

  it('schließt offene Tische und Spieleransichten der SL, Spieler bleiben', async () => {
    const adv = await createAdventure(gm);
    const player = await joinPlayer(srv.base, adv.inviteToken, 'Alex');
    const { agent: other } = await login(OLD);
    const table = await Client.connect(srv.base, adv.id, other);
    const seat = await Client.connect(srv.base, adv.id, player);
    const playerId = table.state.players.find((p) => p.name === 'Alex')!.id;
    const preview = await Client.connect(srv.base, adv.id, other, playerId);
    let playerClosed = false;
    void seat.closed.then(() => (playerClosed = true));

    await gm.post('/api/password', { current: OLD, next: NEW });

    expect(await table.closed).toBe(SESSION_ENDED);
    expect(await preview.closed).toBe(SESSION_ENDED);
    await expect(Client.connect(srv.base, adv.id, other)).rejects.toThrow('4401');
    await Client.connect(srv.base, adv.id, gm);
    await seat.settle(0);
    expect(playerClosed).toBe(false);
  });

  it('bremst Durchprobieren des alten Passworts', async () => {
    for (let i = 0; i < 10; i++)
      expect((await gm.post('/api/password', { current: `x${i}`, next: NEW })).status).toBe(403);
    expect((await gm.post('/api/password', { current: OLD, next: NEW })).status).toBe(429);
  });

  it('gibt für einen überholten Hash keine Sitzung aus', async () => {
    const row = () =>
      srv.db.prepare('SELECT id, pass_hash FROM gm_users').get() as {
        id: string;
        pass_hash: string;
      };
    const stale = row();
    // Zwei Änderungen gleichzeitig: nur eine gewinnt.
    const results = await Promise.all([
      changePassword(srv.db, stale.id, OLD, NEW),
      changePassword(srv.db, stale.id, OLD, 'andere-neue-1'),
    ]);
    expect(results.filter(Boolean)).toHaveLength(1);
    expect(createSession(srv.db, stale.id, stale.pass_hash)).toBeNull();
    // Anmeldung mit dem alten Passwort, die beim Wechsel noch rechnet.
    const next = await hashPassword('dritte-neue');
    const pending = loginGm(srv.db, 'Leitung', results[0] ? NEW : 'andere-neue-1');
    srv.db.prepare('UPDATE gm_users SET pass_hash = ?').run(next);
    expect(await pending).toBeNull();
  });
});

describe('Andere Geräte abmelden', () => {
  it('beendet nur fremde Sitzungen, das Passwort bleibt', async () => {
    const { agent: other } = await login(OLD);
    expect((await new Agent(srv.base).post('/api/logout-others')).status).toBe(401);
    expect((await gm.post('/api/logout-others')).json).toEqual({ ended: 1 });
    expect(await me(other)).toBeNull();
    expect(await me(gm)).not.toBeNull();
    expect((await login(OLD)).status).toBe(200);
  });
});

describe('Passwort zurücksetzen (Server-Befehl)', () => {
  const passwordIn = (lines: string[]) =>
    lines.map((l) => /^Neues Passwort: (.+)$/.exec(l)?.[1]).find(Boolean)!;

  it('setzt bei laufendem Server ein neues Passwort und schließt offene Tische', async () => {
    const adv = await createAdventure(gm);
    const table = await Client.connect(srv.base, adv.id, gm);
    const r = await runReset(srv.dataDir);
    expect(r.ok).toBe(true);
    expect(await me(gm)).toBeNull();
    expect((await login(OLD)).status).toBe(401);
    expect((await login(passwordIn(r.lines))).status).toBe(200);
    expect(await table.closed).toBe(SESSION_ENDED);
  }, 15_000);

  it('verlangt bei mehreren Konten einen Namen und ändert sonst nichts', async () => {
    await gm.post('/api/gms', { name: 'Zweite', password: 'anders-789' });
    for (const name of [undefined, 'Niemand']) {
      const r = await runReset(srv.dataDir, name);
      expect(r.ok).toBe(false);
      expect(r.lines.join('\n')).toContain('Zweite');
    }
    const r = await runReset(srv.dataDir, 'zweite');
    expect((await login(passwordIn(r.lines), 'Zweite')).status).toBe(200);
    expect(await me(gm)).not.toBeNull();
  });

  it('legt keine Datenbank an, wo keine ist', async () => {
    const r = await runReset(path.join(srv.dataDir, 'gibt-es-nicht'));
    expect(r).toMatchObject({ ok: false });
    expect(r.lines[0]).toContain('DATA_DIR');
  });

  it('läuft als npm-Befehl', async () => {
    const out = execFileSync('npm', ['run', '-s', 'passwort', '--', 'Leitung'], {
      cwd: path.resolve(import.meta.dirname, '../../..'),
      env: { ...process.env, DATA_DIR: srv.dataDir },
      encoding: 'utf8',
      shell: process.platform === 'win32',
    });
    expect((await login(passwordIn(out.split(/\r?\n/)))).status).toBe(200);
  }, 30_000);
});
