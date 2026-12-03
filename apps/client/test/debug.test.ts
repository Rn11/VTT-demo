import { describe, expect, it } from 'vitest';
import { describeMessage, pushEntry, resolveDebugFlag, type DebugEntry } from '../src/lib/debug';

describe('resolveDebugFlag', () => {
  it('Adresse gewinnt vor gespeichertem Wert und Dev-Modus', () => {
    expect(resolveDebugFlag('?debug=1', null, false)).toBe(true);
    expect(resolveDebugFlag('?debug=0', '1', true)).toBe(false);
    expect(resolveDebugFlag('?debug', null, false)).toBe(true);
  });

  it('ohne Adresse: gespeichert oder Dev-Modus', () => {
    expect(resolveDebugFlag('', '1', false)).toBe(true);
    expect(resolveDebugFlag('', null, true)).toBe(true);
    expect(resolveDebugFlag('', null, false)).toBe(false);
  });
});

describe('describeMessage', () => {
  it('fasst Objektart, ID und Fehlercode zusammen', () => {
    expect(describeMessage({ type: 'remove', kind: 'token', id: 't1' })).toBe('token t1');
    expect(describeMessage({ type: 'error', message: 'x', code: 'forbidden' })).toBe('forbidden');
    expect(describeMessage({ type: 'presence', online: [] })).toBeUndefined();
  });
});

describe('pushEntry', () => {
  it('hält höchstens max Einträge, älteste fallen heraus', () => {
    const log: DebugEntry[] = [];
    for (let i = 0; i < 5; i++) pushEntry(log, { t: i, dir: 'in', type: `m${i}` }, 3);
    expect(log.map((e) => e.type)).toEqual(['m2', 'm3', 'm4']);
  });
});
