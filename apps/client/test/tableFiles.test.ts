import { describe, expect, it } from 'vitest';
import { byFileName, gridFromName, readMapName, tableFileKind } from '../src/lib/tableFiles';

describe('tableFileKind', () => {
  it.each([
    ['Gruft.dd2vtt', '', 'uvtt'],
    ['karte.json', 'application/json', 'uvtt'],
    ['Karte.PNG', 'image/png', 'image'],
    ['fluss.webm', 'video/webm', 'image'],
    ['ohne-typ.webp', '', 'image'],
    ['Brief.pdf', '', 'pdf'],
    ['musik.mp3', 'audio/mpeg', 'other'],
    ['programm.exe', '', 'other'],
  ])('%s (%s) → %s', (name, type, kind) => {
    expect(tableFileKind({ name, type })).toBe(kind);
  });
});

it('sortiert Nummern der Größe nach', () => {
  const files = ['Karte 10.png', 'Karte 2.png'].map((name) => ({ name }));
  expect(files.sort(byFileName).map((f) => f.name)).toEqual(['Karte 2.png', 'Karte 10.png']);
});

describe('readMapName', () => {
  it.each([
    ['Alte_Mühle_[30x20].jpg', 'Alte Mühle'],
    ['Hafen 40 × 25 (140ppi).webp', 'Hafen'],
    ['Cave-4200x2800-30x20.png', 'Cave'],
    ['Wald.Nacht.png', 'Wald.Nacht'],
    ['30x20.png', '30x20'],
  ])('%s → %s', (file, name) => {
    expect(readMapName(file).name).toBe(name);
  });

  it('kürzt lange Namen', () => {
    expect(readMapName(`${'a'.repeat(300)}.png`).name).toHaveLength(80);
  });
});

describe('gridFromName', () => {
  const grid = (file: string, width: number, height: number) =>
    gridFromName(readMapName(file), { width, height })?.gridSize ?? null;

  it('teilt das Bild durch die Feldzahl', () => {
    expect(grid('Mühle 30x20.jpg', 4200, 2800)).toBe(140);
    expect(gridFromName(readMapName('a 30x20'), { width: 4200, height: 2800 })).toMatchObject({
      gridOffsetX: 0,
      gridOffsetY: 0,
    });
  });

  it('überspringt das Bildmaß und nimmt die Feldzahl dahinter', () => {
    expect(grid('Cave_4200x2800_30x20.png', 4200, 2800)).toBe(140);
  });

  it('erkennt die gedrehte Fassung', () => {
    expect(grid('Turm 30x20.png', 1400, 2100)).toBe(70);
  });

  it('nimmt Pixel je Feld', () => {
    expect(grid('Turm [70ppi].png', 1400, 2100)).toBe(70);
  });

  it.each([
    ['Feldzahl passt nicht zum Bild', 'Karte 30x20.png', 1000, 1000],
    ['Druckauflösung', 'Karte 300dpi.png', 1000, 1000],
    ['Raumnummer', 'Raum 1x1.png', 400, 400],
    ['Fußmaß', 'Karte 100x100ft.png', 1000, 1000],
    ['keine Angabe', 'Karte.png', 1000, 1000],
  ])('rät nicht: %s', (_, file, w, h) => {
    expect(grid(file, w, h)).toBeNull();
  });
});
