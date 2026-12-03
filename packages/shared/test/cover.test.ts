import { describe, expect, it } from 'vitest';
import { minCover, wallCover, type Wall } from '../src';

const g = 100;
const at = (cx: number, cy: number) => ({ x: cx * g + g / 2, y: cy * g + g / 2, size: 1 });

describe('wallCover', () => {
  const a = at(0, 2);
  const t = at(4, 2);
  it('ohne Wände keine Deckung', () => {
    expect(wallCover(a, t, g, [])).toBe('none');
  });
  it('niedrige Mauer vor halbem Ziel = halbe Deckung', () => {
    // Wand bei x=350 deckt die untere Hälfte des Ziels ab (y 250–300).
    const walls: Wall[] = [[350, 250, 350, 400]];
    expect(wallCover(a, t, g, walls)).toBe('half');
  });
  it('Mauer fast über das ganze Ziel = drei Viertel, ganz = voll', () => {
    // Schräg von oben: nur die obere rechte Ecke bleibt frei.
    const tq: Wall[] = [[350, 150, 350, 500]];
    expect(wallCover(at(0, 0), t, g, tq)).toBe('threeQuarters');
    const full: Wall[] = [[350, 0, 350, 500]];
    expect(wallCover(a, t, g, full)).toBe('total');
  });
  it('Wand auf der Rasterlinie hinter dem Ziel zählt nicht', () => {
    const behind: Wall[] = [[500, 0, 500, 500]];
    expect(wallCover(a, t, g, behind)).toBe('none');
  });
  it('minCover nimmt die günstigere', () => {
    expect(minCover('half', 'none')).toBe('none');
    expect(minCover('total', 'threeQuarters')).toBe('threeQuarters');
  });
});
