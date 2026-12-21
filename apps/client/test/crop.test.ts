import { describe, expect, it } from 'vitest';
import {
  CROP_MAX_ZOOM,
  clampCrop,
  cropSide,
  initialCrop,
  outputSize,
  panCrop,
  placeImage,
  zoomCrop,
} from '../src/lib/crop';

const wide = { w: 800, h: 400 };
const tall = { w: 400, h: 800 };

describe('Zuschnitt', () => {
  it('beginnt quer mittig, hochkant weiter oben', () => {
    expect(initialCrop(wide)).toEqual({ zoom: 1, cx: 400, cy: 200 });
    const c = initialCrop(tall);
    expect(c.cx).toBe(200);
    expect(c.cy).toBeCloseTo(280);
  });

  it('hält den Ausschnitt im Bild', () => {
    expect(clampCrop(wide, { zoom: 2, cx: -50, cy: 999 })).toEqual({ zoom: 2, cx: 100, cy: 300 });
  });

  it('zeigt beim kleinsten Zoom das ganze Bild mittig', () => {
    const c = zoomCrop(wide, initialCrop(wide), 0.01);
    expect(c).toEqual({ zoom: 0.5, cx: 400, cy: 200 });
    expect(placeImage(wide, c, 100)).toEqual({ x: 0, y: 25, w: 100, h: 50 });
  });

  it('begrenzt den Zoom nach oben', () => {
    expect(zoomCrop(wide, initialCrop(wide), 1000).zoom).toBe(CROP_MAX_ZOOM);
  });

  it('verschiebt gegen die Ziehrichtung', () => {
    expect(panCrop(wide, initialCrop(wide), 0.25, 0)).toEqual({ zoom: 1, cx: 300, cy: 200 });
  });

  it('legt die Ausschnittsmitte auf die Flächenmitte', () => {
    const c = clampCrop(wide, { zoom: 2, cx: 300, cy: 150 });
    const p = placeImage(wide, c, 200);
    const k = 200 / cropSide(wide, 2);
    expect(p.x + 300 * k).toBeCloseTo(100);
    expect(p.y + 150 * k).toBeCloseTo(100);
  });

  it('gibt höchstens 512 und mindestens 128 Pixel aus', () => {
    expect(outputSize({ w: 4000, h: 3000 }, { zoom: 1, cx: 0, cy: 0 })).toBe(512);
    expect(outputSize(wide, { zoom: 1, cx: 0, cy: 0 })).toBe(400);
    expect(outputSize(wide, { zoom: 8, cx: 0, cy: 0 })).toBe(128);
  });
});
