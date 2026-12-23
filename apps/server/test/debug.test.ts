import { afterEach, describe, expect, it } from 'vitest';
import { maskSecrets } from '../src/app';
import { loadConfig } from '../src/config';
import { Agent, Client, joinPlayer, setupGm, startServer, type Server } from './helpers';

describe('Log-Level', () => {
  it('Standard: Produktion warn, Entwicklung error, Debug debug', () => {
    expect(loadConfig({ NODE_ENV: 'production' }).logLevel).toBe('warn');
    expect(loadConfig({}).logLevel).toBe('error');
    expect(loadConfig({ VTT_DEBUG: '1' })).toMatchObject({ debug: true, logLevel: 'debug' });
  });

  it('LOG_LEVEL gewinnt, Unsinn wird ignoriert', () => {
    expect(loadConfig({ VTT_DEBUG: '1', LOG_LEVEL: 'info' }).logLevel).toBe('info');
    expect(loadConfig({ LOG_LEVEL: 'laut' }).logLevel).toBe('error');
  });
});

describe('/api/debug/state', () => {
  let srv: Server;
  afterEach(() => srv?.close());

  it('ohne VTT_DEBUG nicht vorhanden', async () => {
    srv = await startServer();
    const gm = await setupGm(srv.base);
    expect((await gm.get('/api/debug/state')).status).toBe(404);
  });

  it('mit VTT_DEBUG: nur für die eigene SL, zählt Verbindungen und Objekte', async () => {
    srv = await startServer({ VTT_DEBUG: '1', LOG_LEVEL: 'silent' });
    const gm = await setupGm(srv.base);
    const adv = (await gm.post('/api/adventures', { name: 'Probe' })).json.adventure;
    const player = await joinPlayer(srv.base, adv.inviteToken, 'Alex');

    expect((await new Agent(srv.base).get('/api/debug/state')).status).toBe(401);
    expect((await player.get(`/api/debug/state?adventure=${adv.id}`)).status).toBe(401);

    const g = await Client.connect(srv.base, adv.id, gm);
    const p = await Client.connect(srv.base, adv.id, player);
    const list = await gm.get('/api/debug/state');
    expect(list.status).toBe(200);
    expect(list.json.adventures).toEqual([{ id: adv.id, connections: 2 }]);

    const one = (await gm.get(`/api/debug/state?adventure=${adv.id}`)).json;
    expect(one.adventure).toMatchObject({ adventureId: adv.id, name: 'Probe' });
    expect(one.adventure.counts.players).toBe(1);
    expect(one.adventure.connections).toHaveLength(2);
    expect(one.process.uptimeS).toBeGreaterThanOrEqual(0);
    g.close();
    p.close();
  });
});

describe('maskSecrets', () => {
  it('versteckt Einladungs-Token in Log-Adressen', () => {
    expect(maskSecrets('/api/join/abc123')).toBe('/api/join/***');
    expect(maskSecrets('/join/abc?x=1')).toBe('/join/***?x=1');
    expect(maskSecrets('/api/rejoin/abc')).toBe('/api/rejoin/***');
    expect(maskSecrets('/api/join/abc/return/check')).toBe('/api/join/***/return/check');
    expect(maskSecrets('/cogm/abc')).toBe('/cogm/***');
    expect(maskSecrets('/api/me')).toBe('/api/me');
  });
});
