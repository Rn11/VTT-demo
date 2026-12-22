import { describe, expect, it } from 'vitest';
import {
  inProp,
  newPropSize,
  playerProps,
  propAt,
  propBounds,
  propSeen,
  remapProps,
  resizeProp,
  snapProp,
  turnProp,
  type SceneProp,
} from '../src';

const grid = {
  gridSize: 50,
  gridVisible: true,
  gridType: 'square' as const,
  gridOffsetX: 10,
  gridOffsetY: 0,
};
const prop = (patch: Partial<SceneProp> = {}): SceneProp => ({
  id: 'p',
  name: 'Truhe',
  x: 100,
  y: 100,
  w: 100,
  h: 40,
  angle: 0,
  assetId: 'zu',
  altId: 'auf',
  swapped: false,
  visible: true,
  locked: false,
  ...patch,
});

describe('Objekte auf der Karte', () => {
  it('trifft gedrehte Objekte und nimmt das oberste', () => {
    expect(inProp({ x: 140, y: 100 }, prop())).toBe(true);
    expect(inProp({ x: 140, y: 100 }, prop({ angle: 90 }))).toBe(false);
    expect(inProp({ x: 100, y: 140 }, prop({ angle: 90 }))).toBe(true);
    expect(propAt([prop({ id: 'a' }), prop({ id: 'b' })], { x: 100, y: 100 })?.id).toBe('b');
    expect(propAt([prop()], { x: 300, y: 100 })).toBeNull();
  });

  it('rastet die obere linke Ecke auf halbe Felder ein, auch gedreht', () => {
    const placed = { ...prop({ x: 113, y: 98 }), ...snapProp(prop({ x: 113, y: 98 }), grid) };
    expect(propBounds(placed)).toMatchObject({ left: 60, top: 75 });
    const turned = prop({ x: 113, y: 98, angle: 90 });
    const { left, top } = propBounds({ ...turned, ...snapProp(turned, grid) });
    expect(left).toBeCloseTo(85);
    expect(top).toBeCloseTo(50);
  });

  it('skaliert an der Ecke mit festem Seitenverhältnis und fester Gegenecke', () => {
    const big = resizeProp(prop(), { x: 250, y: 160 }, 0);
    expect(big).toMatchObject({ w: 200, h: 80 });
    expect(propBounds(big)).toMatchObject({ left: 50, top: 80 });
    // Einrasten: Breite auf halbe Felder, nie unter eines.
    expect(resizeProp(prop(), { x: 170, y: 128 }, 25).w).toBe(125);
    expect(resizeProp(prop(), { x: 0, y: 0 }, 25).w).toBe(25);
  });

  it('dreht zum Griff über der Oberkante', () => {
    expect(turnProp({ x: 0, y: 0 }, { x: 0, y: -50 }, false)).toBe(0);
    expect(turnProp({ x: 0, y: 0 }, { x: 50, y: 0 }, false)).toBe(90);
    expect(turnProp({ x: 0, y: 0 }, { x: -50, y: 0 }, false)).toBe(270);
    expect(turnProp({ x: 0, y: 0 }, { x: 50, y: 5 }, true)).toBe(90);
  });

  it('gibt neuen Objekten zwei Felder an der längsten Kante', () => {
    expect(newPropSize({ width: 400, height: 200 }, 50)).toEqual({ w: 100, h: 50 });
    expect(newPropSize({ width: null, height: null }, 50)).toEqual({ w: 100, h: 100 });
  });

  it('verrät Spielern weder Verborgenes noch Namen oder zweites Bild', () => {
    const list = [prop({ swapped: true }), prop({ id: 'q', visible: false })];
    expect(playerProps(list)).toEqual([
      prop({ name: '', assetId: 'auf', altId: null, locked: true }),
    ]);
    expect(playerProps(list, () => false)).toEqual([]);
  });

  it('prüft Sicht im Inneren, nicht an der Kante', () => {
    expect(propSeen(prop(), 25, (x) => x > 130)).toBe(true);
    expect(propSeen(prop(), 25, (x) => x >= 150)).toBe(false);
  });

  it('lässt gelöschte Bilder fallen und rückt das zweite nach', () => {
    const only = (id: string) => (old: string) => (old === id ? `neu-${id}` : null);
    const list = [prop({ swapped: true })];
    expect(remapProps(list, only('auf'))).toEqual([prop({ assetId: 'neu-auf', altId: null })]);
    expect(remapProps(list, only('zu'))).toEqual([prop({ assetId: 'neu-zu', altId: null })]);
    // Noch nie gezeigtes zweites Bild: nicht ungefragt aufdecken.
    expect(remapProps([prop()], only('auf'))).toMatchObject([
      { assetId: 'neu-auf', visible: false },
    ]);
    expect(remapProps(list, () => null)).toEqual([]);
  });
});
