import { describe, expect, it } from 'vitest';
import { clientMessage, DEFAULT_TABLE_VIEW, normalizeTableView, withTableSpot } from '../src';

describe('Tisch-Bildschirm: gespeicherter Stand', () => {
  it('nimmt bei Fehlendem und Kaputtem die Vorgabe', () => {
    expect(normalizeTableView(null)).toEqual(DEFAULT_TABLE_VIEW);
    expect(normalizeTableView({ turn: 45, hide: 'x', spots: 'x' })).toEqual(DEFAULT_TABLE_VIEW);
  });

  it('behält gültige Ausschnitte und wirft kaputte weg', () => {
    const good = { x: 1, y: 2, cells: null };
    const view = normalizeTableView({ turn: 90, hide: 'all', spots: { a: good, b: { x: 'y' } } });
    expect(view).toEqual({ turn: 90, hide: 'all', spots: { a: good } });
  });

  it('setzt und löscht Ausschnitte, ohne den alten Stand zu ändern', () => {
    const spot = { x: 5, y: 6, cells: 20 };
    const set = withTableSpot(DEFAULT_TABLE_VIEW, 'a', spot);
    expect(set.spots).toEqual({ a: spot });
    expect(DEFAULT_TABLE_VIEW.spots).toEqual({});
    expect(withTableSpot(set, 'a', null).spots).toEqual({});
  });

  it('merkt sich höchstens 100 Szenen; die zuletzt gesetzte bleibt', () => {
    let view = DEFAULT_TABLE_VIEW;
    for (let i = 0; i < 101; i++) view = withTableSpot(view, `s${i}`, { x: i, y: 0, cells: null });
    expect(Object.keys(view.spots)).toHaveLength(100);
    expect(view.spots['s0']).toBeUndefined();
    expect(view.spots['s100']).toBeDefined();
  });

  it('lehnt schiefe Drehung und unmögliche Größen ab', () => {
    const ok = (m: unknown) => clientMessage.safeParse(m).success;
    expect(ok({ type: 'screen.set', turn: 270 })).toBe(true);
    expect(ok({ type: 'screen.set', turn: 45 })).toBe(false);
    expect(ok({ type: 'screen.spot', sceneId: 'a', spot: { x: 0, y: 0, cells: 1 } })).toBe(false);
    const frame = { sceneId: 'a', w: 0, h: 10, real: false };
    expect(ok({ type: 'screen.frame', frame })).toBe(false);
  });
});
