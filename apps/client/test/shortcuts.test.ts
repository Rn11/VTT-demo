import { describe, expect, it } from 'vitest';
import {
  historyKeyFor,
  isSearchKey,
  macroSlotFor,
  nextTabIndex,
  shortcutFor,
  type KeyInfo,
} from '../src/lib/shortcuts';

const key = (k: string, extra: Partial<KeyInfo> = {}): KeyInfo => ({
  key: k,
  ctrlKey: false,
  altKey: false,
  metaKey: false,
  typing: false,
  ...extra,
});

describe('Tastaturkürzel', () => {
  it('Ziffern wählen Reiter, ? öffnet Hilfe, / springt in den Chat', () => {
    expect(shortcutFor(key('1'))).toEqual({ kind: 'tab', index: 0 });
    expect(shortcutFor(key('9'))).toEqual({ kind: 'tab', index: 8 });
    expect(shortcutFor(key('?'))).toEqual({ kind: 'help' });
    expect(shortcutFor(key('/'))).toEqual({ kind: 'chat' });
  });

  it('ignoriert Eingabefelder, Modifier und andere Tasten', () => {
    expect(shortcutFor(key('1', { typing: true }))).toBeNull();
    expect(shortcutFor(key('1', { ctrlKey: true }))).toBeNull();
    expect(shortcutFor(key('2', { altKey: true }))).toBeNull();
    expect(shortcutFor(key('0'))).toBeNull();
    expect(shortcutFor(key('r'))).toBeNull();
  });

  it('Umschalt+1–0 wählt Makroplätze nach Tastenlage', () => {
    const at = (code: string, extra: Partial<KeyInfo> & { shiftKey?: boolean } = {}) =>
      macroSlotFor({ ...key(''), code, shiftKey: true, ...extra });
    expect(at('Digit1')).toBe(0);
    expect(at('Digit7')).toBe(6);
    expect(at('Digit0')).toBe(9);
    expect(at('Digit1', { shiftKey: false })).toBeNull();
    expect(at('Digit1', { typing: true })).toBeNull();
    expect(at('Digit1', { ctrlKey: true })).toBeNull();
    expect(at('KeyA')).toBeNull();
  });

  it('Pfeiltasten wandern zyklisch durch die Reiter', () => {
    expect(nextTabIndex('ArrowRight', 2, 3)).toBe(0);
    expect(nextTabIndex('ArrowLeft', 0, 3)).toBe(2);
    expect(nextTabIndex('Home', 2, 3)).toBe(0);
    expect(nextTabIndex('End', 0, 3)).toBe(2);
    expect(nextTabIndex('Enter', 0, 3)).toBeNull();
    expect(nextTabIndex('ArrowRight', 0, 0)).toBeNull();
  });
});

describe('Rückgängig-Kürzel', () => {
  const k = (key: string, extra: Partial<KeyInfo & { shiftKey: boolean }> = {}) => ({
    key,
    ctrlKey: true,
    altKey: false,
    metaKey: false,
    typing: false,
    shiftKey: false,
    ...extra,
  });
  it('Strg+Z, Strg+Y, Strg+Umschalt+Z und Cmd+Z', () => {
    expect(historyKeyFor(k('z'))).toBe('undo');
    expect(historyKeyFor(k('y'))).toBe('redo');
    expect(historyKeyFor(k('Z', { shiftKey: true }))).toBe('redo');
    expect(historyKeyFor(k('z', { ctrlKey: false, metaKey: true }))).toBe('undo');
  });
  it('nicht beim Tippen, ohne Strg oder mit Alt', () => {
    expect(historyKeyFor(k('z', { typing: true }))).toBeNull();
    expect(historyKeyFor(k('z', { ctrlKey: false }))).toBeNull();
    expect(historyKeyFor(k('z', { altKey: true }))).toBeNull();
    expect(historyKeyFor(k('x'))).toBeNull();
  });
});

describe('isSearchKey', () => {
  const k = (extra: Partial<KeyInfo & { shiftKey: boolean }>) =>
    isSearchKey({ ...key('k'), shiftKey: false, ...extra });
  it('Strg+K und Cmd+K, auch beim Tippen', () => {
    expect(k({ ctrlKey: true })).toBe(true);
    expect(k({ metaKey: true, key: 'K', typing: true })).toBe(true);
  });
  it('sonst nichts', () => {
    expect(k({})).toBe(false);
    expect(k({ ctrlKey: true, shiftKey: true })).toBe(false);
    expect(k({ ctrlKey: true, altKey: true })).toBe(false);
    expect(k({ ctrlKey: true, key: 'j' })).toBe(false);
  });
});
