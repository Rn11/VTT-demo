import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LONG_PRESS_MS, LongPress, type MapPress } from '../src/components/map/LongPress';
import type { Door } from '@vtt/shared';
import { menuActions, menuSelection, menuTargets } from '../src/lib/mapMenu';

const at = (pointerType: string, button = 0, x = 100, y = 50) => ({
  pointerType,
  button,
  global: { x, y },
});

describe('Langes Drücken', () => {
  const opened: MapPress[] = [];
  let press: LongPress;
  beforeEach(() => {
    vi.useFakeTimers();
    opened.length = 0;
    press = new LongPress((p) => opened.push(p));
  });
  afterEach(() => vi.useRealTimers());

  it('öffnet nach der Wartezeit mit der Auswahl von vorher, trotz leichtem Zittern', () => {
    press.down(at('touch'), 'ork', ['wolf']);
    press.move({ x: 106, y: 54 });
    vi.advanceTimersByTime(LONG_PRESS_MS - 1);
    expect(opened).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(opened).toEqual([
      { x: 100, y: 50, touch: true, tokenId: 'ork', selected: ['wolf'], picks: null },
    ]);
    press.up(0);
    expect(opened).toHaveLength(1);
  });

  it('öffnet nicht beim Ziehen, kurzen Antippen oder Abbrechen (zweiter Finger)', () => {
    for (const stop of [
      () => press.move({ x: 120, y: 50 }),
      () => press.up(0),
      () => press.cancel(),
    ]) {
      press.down(at('touch'), null, []);
      stop();
      vi.advanceTimersByTime(LONG_PRESS_MS * 2);
    }
    expect(opened).toEqual([]);
  });

  it('Maus: Rechtsklick öffnet beim Loslassen, gehaltene linke Taste nie', () => {
    press.down(at('mouse'), null, []);
    vi.advanceTimersByTime(LONG_PRESS_MS * 2);
    press.up(0);
    press.down(at('mouse', 2), null, []);
    press.move({ x: 200, y: 50 });
    press.up(2);
    expect(opened).toEqual([]);
    press.down(at('mouse', 2), 'ork', []);
    press.up(2);
    expect(opened).toMatchObject([{ tokenId: 'ork', touch: false }]);
  });
});

describe('Einträge des Kartenmenüs', () => {
  const base = {
    tokenId: null,
    before: [],
    isGm: true,
    hasCopied: false,
    hasConditions: false,
    allHidden: false,
    mayPing: true,
  };

  it('SL: Kopieren braucht eine Figur, Einfügen etwas Kopiertes', () => {
    expect(menuActions(base)).toEqual(['ping']);
    expect(menuActions({ ...base, hasCopied: true })).toEqual(['paste', 'ping']);
    expect(menuActions({ ...base, hasClouds: true })).toEqual(['ping', 'wind']);
    expect(menuActions({ ...base, hasClouds: true, isGm: false })).toEqual(['ping']);
    expect(menuActions({ ...base, tokenId: 'a' })).toEqual([
      'edit',
      'hide',
      'lock',
      'copy',
      'ping',
      'delete',
    ]);
    // Freie Fläche gedrückt: Auswahl anderswo wird nur kopiert, nie gelöscht.
    expect(menuActions({ ...base, before: ['a'] })).toEqual(['copy', 'ping']);
  });

  it('erweitert oder verkleinert eine bestehende Auswahl', () => {
    expect(menuActions({ ...base, tokenId: 'b', before: ['a'] })).toContain('add');
    expect(menuActions({ ...base, tokenId: 'a', before: ['a', 'b'] })).toContain('remove');
    const alone = menuActions({ ...base, tokenId: 'a', before: ['a'] });
    expect(alone).not.toContain('add');
    expect(alone).not.toContain('remove');
  });

  it('schon Verstecktes lässt sich zeigen', () => {
    const actions = menuActions({ ...base, tokenId: 'a', allHidden: true });
    expect(actions).toContain('show');
    expect(actions).not.toContain('hide');
  });

  it('Spieler kopieren nie; ohne Signal-Recht bleibt das Menü leer', () => {
    const player = { ...base, isGm: false, hasCopied: true, tokenId: 'a' };
    expect(menuActions(player)).toEqual(['ping']);
    expect(menuActions({ ...player, mayPing: false })).toEqual([]);
  });

  it('Figur mit Zuständen bietet die Erklärung an, auch Spielern', () => {
    const player = { ...base, isGm: false, tokenId: 'a', hasConditions: true };
    expect(menuActions(player)).toEqual(['conditions', 'ping']);
  });

  it('gedrückte Figur führt die Auswahl', () => {
    expect(menuSelection(null, ['a', 'b'])).toEqual(['a', 'b']);
    expect(menuSelection('a', ['a', 'b'])).toEqual(['b', 'a']);
    expect(menuSelection('c', ['a', 'b'])).toEqual(['c']);
  });

  const chest = { kind: 'props', id: 'truhe' } as const;
  const torch = { kind: 'lights', id: 'fackel' } as const;

  it('Objekt: ändern, kopieren, auswählen; Licht allein kennt kein Verstecken', () => {
    const acts = menuActions({ ...base, thing: chest, allLocked: true });
    expect(acts).toEqual(['edit', 'hide', 'unlock', 'copy', 'add', 'ping', 'delete']);
    const light = menuActions({ ...base, thing: torch, lit: true });
    expect(light).toEqual(['edit', 'lightOff', 'copy', 'add', 'ping', 'delete']);
    // In einer gemischten Auswahl gilt beides.
    const mixed = { props: ['truhe'], lights: ['fackel'] };
    const group = menuActions({ ...base, thing: torch, picked: mixed, lit: false });
    expect(group).toEqual(expect.arrayContaining(['hide', 'lock', 'lightOn', 'remove', 'delete']));
  });

  it('Tür: auf, zu, verschließen; ein festes Fenster nur bearbeiten', () => {
    const door = { id: 'd', open: false } as Door;
    const acts = (d: Partial<Door>) => menuActions({ ...base, door: { ...door, ...d } });
    expect(acts({})).toEqual(['edit', 'doorOpen', 'lock', 'ping', 'delete']);
    expect(acts({ locked: true })).toContain('unlock');
    expect(acts({ kind: 'secret' })).toContain('doorReveal');
    expect(acts({ kind: 'window' })).toEqual(['edit', 'ping', 'delete']);
    expect(menuActions({ ...base, isGm: false, door })).toEqual(['ping']);
  });

  it('Gedrücktes in der Auswahl steht für alles darin, sonst nur für sich', () => {
    const picked = { props: ['truhe'], lights: ['fackel'] };
    const all = { tokens: ['a'], ...picked };
    expect(menuTargets(null, chest, ['a'], picked)).toEqual(all);
    expect(menuTargets('a', null, ['a'], picked)).toEqual(all);
    expect(menuTargets('b', null, ['a'], picked)).toEqual({ tokens: ['b'], props: [], lights: [] });
    expect(menuTargets(null, { kind: 'props', id: 'fass' }, ['a'], picked)).toEqual({
      tokens: [],
      props: ['fass'],
      lights: [],
    });
  });
});
