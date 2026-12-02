import { describe, expect, it } from 'vitest';
import { EMPTY_COMBAT, type Message, type Token } from '@vtt/shared';
import { critOf, newRoll, sfxFor, type SfxView } from '../src/lib/sfxEvents';

const me = { role: 'player' };

function view(over: Partial<SfxView> = {}): SfxView {
  return { me, messages: [], combat: EMPTY_COMBAT, tokens: {}, scenes: {}, ping: null, ...over };
}

function roll(values: number[], sides = 20, kept = true): Message {
  return {
    kind: 'roll',
    roll: { terms: [{ type: 'dice', sides, rolls: values.map((value) => ({ value, kept })) }] },
  } as unknown as Message;
}

const tok = (hp: number | null) => ({ hp }) as Token;

describe('critOf', () => {
  it('erkennt natürliche 20 und 1 auf dem W20', () => {
    expect(critOf(roll([20]))).toBe('crit');
    expect(critOf(roll([1]))).toBe('fumble');
    expect(critOf(roll([1, 20]))).toBe('crit');
    expect(critOf(roll([7]))).toBeNull();
  });
  it('ignoriert andere Würfel und verworfene Würfel', () => {
    expect(critOf(roll([1], 6))).toBeNull();
    expect(critOf(roll([20], 20, false))).toBeNull();
  });
});

describe('newRoll', () => {
  it('meldet nur neu angehängte Würfe', () => {
    const a = roll([5]);
    const prev = view({ messages: [] });
    expect(newRoll(prev, view({ messages: [a] }))).toBe(a);
    const chat = { kind: 'chat' } as Message;
    expect(newRoll(prev, view({ messages: [chat] }))).toBeNull();
    expect(newRoll(view({ messages: [a] }), view({ messages: [roll([3]), a] }))).toBeNull();
  });
});

describe('sfxFor', () => {
  it('bleibt nach Neuladen still', () => {
    const next = view({ me: { role: 'player' }, ping: { n: 1 } });
    expect(sfxFor(view(), next)).toEqual([]);
    expect(sfxFor(view({ me: null }), view({ me: null, ping: { n: 1 } }))).toEqual([]);
  });
  it('Zugwechsel, Ping', () => {
    const combat = { ...EMPTY_COMBAT, active: true, round: 1, currentId: 'a' };
    expect(sfxFor(view(), view({ combat }))).toEqual(['turn']);
    expect(sfxFor(view({ combat }), view({ combat: { ...combat, currentId: 'b' } }))).toEqual([
      'turn',
    ]);
    expect(sfxFor(view({ combat }), view({ combat: { ...combat } }))).toEqual([]);
    expect(sfxFor(view(), view({ ping: { n: 1 } }))).toEqual(['ping']);
  });
  it('Schaden und Heilung', () => {
    const prev = view({ tokens: { a: tok(10), b: tok(5), c: tok(null) } });
    expect(sfxFor(prev, view({ tokens: { a: tok(7), b: tok(5), c: tok(3) } }))).toEqual(['damage']);
    expect(sfxFor(prev, view({ tokens: { a: tok(12), b: tok(5), c: tok(null) } }))).toEqual([
      'heal',
    ]);
    expect(sfxFor(view(), view({ tokens: { a: tok(1) } }))).toEqual([]);
  });
  it('Nebel aufdecken und verdecken', () => {
    const fog = (ops: ('reveal' | 'hide')[]) => ({
      enabled: true,
      shapes: ops.map((op) => ({ op, points: [] })),
    });
    const prev = view({ scenes: { s: { fog: fog([]) } } });
    expect(sfxFor(prev, view({ scenes: { s: { fog: fog(['reveal']) } } }))).toEqual(['reveal']);
    expect(sfxFor(prev, view({ scenes: { s: { fog: fog(['hide']) } } }))).toEqual(['conceal']);
    const off = { s: { fog: { ...fog(['reveal']), enabled: false } } };
    expect(sfxFor(prev, view({ scenes: off }))).toEqual([]);
  });
});
