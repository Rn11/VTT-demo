import { describe, expect, it } from 'vitest';
import {
  cellsToShow,
  facingOf,
  isTableScreen,
  measuredPxPerCm,
  parseTableDevice,
  placeTable,
  realFieldPx,
  standsAsMini,
  type TablePlace,
} from '../src/lib/tableScreen';

const map = { mapWidth: 2000, mapHeight: 1000, gridSize: 50 };
const screen = { width: 1000, height: 800 };

/** Kartenpunkt auf dem Bildschirm, wie Pixi rechnet (skalieren, drehen, verschieben). */
const toScreen = (p: TablePlace, x: number, y: number) => ({
  x: p.x + (x * Math.cos(p.rotation) - y * Math.sin(p.rotation)) * p.scale,
  y: p.y + (x * Math.sin(p.rotation) + y * Math.cos(p.rotation)) * p.scale,
});

describe('placeTable', () => {
  it('zeigt ohne Ausschnitt die ganze Karte, gedreht passend zur neuen Lage', () => {
    const flat = placeTable(screen, map, { turn: 0, spot: undefined, fieldPx: null });
    expect(flat.scale).toBe(0.5);
    const turned = placeTable(screen, map, { turn: 90, spot: undefined, fieldPx: null });
    expect(turned.scale).toBe(0.4);
  });

  it.each([0, 90, 180, 270] as const)('Mitte des Ausschnitts liegt bei %i° mittig', (turn) => {
    const spot = { x: 300, y: 700, cells: 10 };
    const p = placeTable(screen, map, { turn, spot, fieldPx: null });
    const mid = toScreen(p, 300, 700);
    expect(mid.x).toBeCloseTo(500);
    expect(mid.y).toBeCloseTo(400);
    expect(p.w).toBeCloseTo(10 * 50);
  });

  it('90° dreht im Uhrzeigersinn: Kartenoben zeigt nach rechts', () => {
    const spot = { x: 300, y: 700, cells: 10 };
    const p = placeTable(screen, map, { turn: 90, spot, fieldPx: null });
    const above = toScreen(p, 300, 650);
    expect(above.x).toBeGreaterThan(500);
    expect(above.y).toBeCloseTo(400);
  });

  it('Ausschnitt ohne Breite zählt nur in echter Größe, sonst gilt die ganze Karte', () => {
    const spot = { x: 0, y: 0, cells: null };
    const whole = placeTable(screen, map, { turn: 0, spot, fieldPx: null });
    expect(whole.center).toEqual({ x: 1000, y: 500 });
    expect(placeTable(screen, map, { turn: 0, spot, fieldPx: 75 }).center).toEqual({ x: 0, y: 0 });
  });

  it('echte Größe geht vor dem Zoom der SL', () => {
    const spot = { x: 0, y: 0, cells: 10 };
    const p = placeTable(screen, map, { turn: 0, spot, fieldPx: 75 });
    expect(p.scale * map.gridSize).toBe(75);
  });
});

describe('echte Größe', () => {
  it('rechnet den gemessenen Balken in Feldgröße um, unabhängig vom Browser-Zoom', () => {
    const pxPerCm = measuredPxPerCm(700, 1, 35);
    expect(pxPerCm).toBe(20);
    const device = { on: true, real: true, fieldCm: 2.5, pxPerCm };
    expect(realFieldPx(device, 1)).toBe(50);
    // Browser auf 200 %: ein CSS-Pixel ist doppelt so groß.
    expect(realFieldPx(device, 2)).toBe(25);
    expect(realFieldPx({ ...device, real: false }, 1)).toBeNull();
  });

  it('lehnt unsinnige Messwerte ab', () => {
    expect(measuredPxPerCm(700, 1, 0)).toBeNull();
    expect(measuredPxPerCm(700, 1, -3)).toBeNull();
    expect(measuredPxPerCm(700, 1, 5000)).toBeNull();
  });

  it('liest kaputte Einstellungen als Vorgabe; ohne Abgleich keine echte Größe', () => {
    const fallback = { on: false, real: false, fieldCm: 2.5, facing: 0, pxPerCm: null };
    expect(parseTableDevice(null)).toEqual(fallback);
    expect(parseTableDevice('{kaputt')).toEqual(fallback);
    expect(parseTableDevice('null')).toEqual(fallback);
    expect(parseTableDevice('{"real":true,"fieldCm":-1}')).toEqual(fallback);
  });
});

describe('Steuerung', () => {
  it('cellsToShow passt den Ausschnitt der SL ganz auf den Bildschirm, auch gedreht', () => {
    const frame = { w: 1600, h: 900 };
    expect(cellsToShow({ width: 1000, height: 100 }, 50, 0, frame)).toBe(20);
    expect(cellsToShow({ width: 1000, height: 900 }, 50, 0, frame)).toBe(32);
    expect(cellsToShow({ width: 900, height: 1600 }, 50, 90, frame)).toBe(32);
    expect(cellsToShow({ width: 1, height: 1 }, 50, 0, frame)).toBe(2);
  });

  it('lässt je nach Wahl Spielerfiguren oder alle weg', () => {
    const own = { ownerPlayerId: 'a' };
    const npc = { ownerPlayerId: null };
    expect([standsAsMini('none', own), standsAsMini('none', npc)]).toEqual([false, false]);
    expect([standsAsMini('players', own), standsAsMini('players', npc)]).toEqual([true, false]);
    expect([standsAsMini('all', own), standsAsMini('all', npc)]).toEqual([true, true]);
  });

  it('gilt nur für Zuschauer, nicht für die Spieleransicht der SL', () => {
    const device = parseTableDevice('{"on":true}');
    const me = { role: 'player', playerId: '*', name: 'TV', spectator: true } as const;
    expect(isTableScreen(me, device)).toBe(true);
    expect(isTableScreen({ ...me, preview: 'x' }, device)).toBe(false);
    expect(isTableScreen({ role: 'player', playerId: 'a', name: 'A' }, device)).toBe(false);
  });
});

describe('Leserichtung', () => {
  const tv = { role: 'player', spectator: true } as Parameters<typeof facingOf>[0];
  const device = parseTableDevice('{"on":true,"facing":180}');

  it('gilt nur auf dem eingeschalteten Tisch-Bildschirm', () => {
    expect(facingOf(tv, device)).toBe(180);
    expect(facingOf(tv, { ...device, on: false })).toBe(0);
    expect(facingOf({ ...tv!, spectator: false }, device)).toBe(0);
  });

  it.each(['{"facing":45}', '{"facing":"90"}', '{}'])('unbrauchbar gespeichert: %s', (raw) => {
    expect(parseTableDevice(raw).facing).toBe(0);
  });
});
