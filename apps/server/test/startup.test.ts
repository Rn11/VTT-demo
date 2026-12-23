import { describe, expect, it } from 'vitest';
import { lanAddresses, startupError, startupLines } from '../src/startup';

const net = (address: string, over: object = {}) =>
  ({ address, family: 'IPv4', internal: false, ...over }) as never;

describe('Start', () => {
  it('nennt nur brauchbare Adressen im Heimnetz', () => {
    const nets = {
      lo: [net('127.0.0.1', { internal: true })],
      wlan: [net('192.168.1.20'), net('fe80::1', { family: 'IPv6' })],
      tot: [net('169.254.3.4')],
    };
    expect(lanAddresses(nets)).toEqual(['192.168.1.20']);
  });

  it('nennt die WLAN-Adresse nur, wenn der Tisch dort auch lauscht', () => {
    const lan = ['192.168.1.20'];
    expect(startupLines('1.1.0', { host: '0.0.0.0', port: 3000 }, lan)).toEqual([
      'Virtueller Spieltisch 1.1.0 läuft auf http://localhost:3000',
      'Im selben WLAN: http://192.168.1.20:3000',
    ]);
    expect(startupLines('1.1.0', { host: '127.0.0.1', port: 3000 }, lan)).toHaveLength(1);
  });

  it('erklärt einen belegten Port und lässt Unbekanntes durch', () => {
    const busy = Object.assign(new Error('x'), { code: 'EADDRINUSE' });
    expect(startupError(busy, 3000)).toContain('Port 3000 ist schon belegt');
    expect(startupError(new Error('x'), 3000)).toBeNull();
  });
});
