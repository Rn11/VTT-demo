import { describe, expect, it } from 'vitest';
import {
  alignFrame,
  gridFromFrame,
  gridTransfer,
  hexRadius,
  measure,
  normalizeOffset,
  snapToGrid,
  type Grid,
} from '../src';

const grid = (patch: Partial<Grid> = {}): Grid => ({
  gridSize: 70,
  gridVisible: true,
  gridType: 'square',
  gridOffsetX: 0,
  gridOffsetY: 0,
  ...patch,
});

describe('snapToGrid', () => {
  it('rastet ohne Versatz wie bisher auf Feldmitte bzw. Kreuzung ein', () => {
    expect(snapToGrid({ x: 100, y: 10 }, 1, grid())).toEqual({ x: 105, y: 35 });
    expect(snapToGrid({ x: 100, y: 10 }, 2, grid())).toEqual({ x: 70, y: 0 });
  });

  it('verschiebt Feldmitten und Kreuzungen um den Versatz', () => {
    const g = grid({ gridOffsetX: 20, gridOffsetY: 45 });
    expect(snapToGrid({ x: 100, y: 50 }, 1, g)).toEqual({ x: 125, y: 80 });
    expect(snapToGrid({ x: 100, y: 50 }, 2, g)).toEqual({ x: 90, y: 45 });
    // Links/über der ersten Linie liegt das angeschnittene Feld.
    expect(snapToGrid({ x: 5, y: 5 }, 1, g)).toEqual({ x: -15, y: 10 });
  });

  it('beachtet den Versatz auch bei Sechsecken', () => {
    const g = grid({ gridType: 'hex', gridOffsetX: 20, gridOffsetY: 10 });
    expect(snapToGrid({ x: 25, y: 14 }, 1, g)).toEqual({ x: 20, y: 10 });
    expect(snapToGrid({ x: 85, y: 14 }, 1, g)).toEqual({ x: 90, y: 10 });
  });

  it('rundet ohne sichtbares Raster nur', () => {
    const g = grid({ gridVisible: false, gridOffsetX: 20 });
    expect(snapToGrid({ x: 10.4, y: 9.6 }, 1, g)).toEqual({ x: 10, y: 10 });
  });
});

describe('normalizeOffset', () => {
  it('bringt den Versatz in eine Wiederholung des Rasters', () => {
    expect(normalizeOffset('square', 70, -10, 150)).toEqual({ x: 60, y: 10 });
    expect(normalizeOffset('square', 70, 70, -0.001)).toEqual({ x: 0, y: 0 });
    const period = hexRadius(70) * 3;
    expect(normalizeOffset('hex', 70, 75, period + 4)).toEqual({ x: 5, y: 4 });
  });
});

describe('Raster aus Rahmen', () => {
  it('berechnet Größe und Versatz aus einem Feld', () => {
    const f = alignFrame({ x: 153, y: 87 }, { x: 217, y: 150 }, 1, 'square');
    expect(gridFromFrame(f, 'square')).toEqual({ gridSize: 64, gridOffsetX: 25, gridOffsetY: 23 });
  });

  it('teilt über mehrere Felder und trifft krumme Größen', () => {
    const f = alignFrame({ x: 10, y: 20 }, { x: 359, y: 369 }, 5, 'square');
    expect(gridFromFrame(f, 'square')).toEqual({
      gridSize: 69.8,
      gridOffsetX: 10,
      gridOffsetY: 20,
    });
  });

  it('liefert rückwärts aufgezogen dasselbe Raster', () => {
    const f = alignFrame({ x: 217, y: 151 }, { x: 153, y: 87 }, 1, 'square');
    expect(gridFromFrame(f, 'square')).toEqual({ gridSize: 64, gridOffsetX: 25, gridOffsetY: 23 });
  });

  it('setzt bei Hex den Versatz auf eine Feldmitte', () => {
    const f = alignFrame({ x: 100, y: 50 }, { x: 160, y: 90 }, 1, 'hex');
    const p = gridFromFrame(f, 'hex')!;
    expect(p.gridSize).toBe(60);
    const center = { x: 130, y: Math.round(50 + hexRadius(60)) };
    expect(snapToGrid({ x: 128, y: 80 }, 1, grid({ ...p, gridType: 'hex' }))).toEqual(center);
  });

  it('lehnt zu kleine und zu große Felder ab', () => {
    const f = (d: number) => alignFrame({ x: 0, y: 0 }, { x: d, y: d }, 1, 'square');
    expect(gridFromFrame(f(4), 'square')).toBeNull();
    expect(gridFromFrame(f(600), 'square')).toBeNull();
  });
});

describe('gridTransfer', () => {
  it('legt gleiche Felder übereinander, auch bei anderer Größe', () => {
    const to = grid({ gridSize: 140, gridOffsetX: 30 });
    expect(gridTransfer(grid({ gridOffsetX: 10 }), to)).toEqual({ scale: 2, x: 10, y: 0 });
  });

  it('nimmt die kleinste Verschiebung statt fast eines ganzen Feldes', () => {
    const t = gridTransfer(grid({ gridOffsetX: 68 }), grid({ gridOffsetX: 2 }));
    expect(t).toEqual({ scale: 1, x: 4, y: 0 });
  });
});

describe('measure mit Versatz', () => {
  it('ordnet Punkte dem verschobenen Hex-Feld zu', () => {
    // Beide Punkte im Feld um (20, 0), ohne Versatz lägen sie in zwei Feldern.
    expect(measure(-10, 0, 50, 0, 70, 1, 'hex').cells).toBe(1);
    expect(measure(-10, 0, 50, 0, 70, 1, 'hex', { x: 20, y: 0 }).cells).toBe(0);
  });
});
