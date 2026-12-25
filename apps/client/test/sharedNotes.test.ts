import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { forgetShared, markSharedSeen, newlyShared } from '../src/lib/sharedNotes';

beforeEach(() => {
  const data = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
  });
});
afterEach(() => vi.unstubAllGlobals());

it('meldet, was seit dem letzten Besuch geteilt wurde, bis es gesehen ist', () => {
  expect(newlyShared('a', ['alt'])).toEqual([]);
  expect(newlyShared('a', ['alt', 'neu'])).toEqual(['neu']);
  expect(newlyShared('a', ['alt', 'neu'])).toEqual(['neu']);
  markSharedSeen('a', ['neu']);
  expect(newlyShared('a', ['alt', 'neu'])).toEqual([]);
  expect(newlyShared('b', ['neu'])).toEqual([]);
});

it('Zurückgezogenes ist erneut geteilt wieder neu', () => {
  newlyShared('a', ['x', 'y']);
  forgetShared('a', 'x');
  expect(newlyShared('a', ['x'])).toEqual(['x']);
  expect(newlyShared('a', ['x', 'y'])).toEqual(['x', 'y']);
});

it('ohne Speicher meldet sich nichts Altes', () => {
  vi.stubGlobal('localStorage', undefined);
  expect(newlyShared('a', ['x'])).toEqual([]);
  expect(() => markSharedSeen('a', ['x'])).not.toThrow();
});
