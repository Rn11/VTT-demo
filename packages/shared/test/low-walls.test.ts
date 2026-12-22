import { describe, expect, it } from 'vitest';
import {
  crossesWall,
  darkSight,
  darkView,
  floorBelow,
  gridTransfer,
  inSightLine,
  lightAt,
  normalizeDoor,
  openingRect,
  openingsOf,
  pathCrossesWall,
  playerWalls,
  swingDoor,
  tokensBelow,
  transferDown,
  wallCover,
  wallsAbove,
  wallsFromPolyline,
  type Region,
  type Scene,
  type Token,
  type Wall,
} from '../src';

const low: Wall = [100, 0, 100, 200, 2];
const full: Wall = [100, 0, 100, 200];

describe('niedrige Wände', () => {
  it('hält unterhalb der Oberkante auf, ab der Oberkante nicht mehr', () => {
    expect(crossesWall(50, 100, 150, 100, [low])).toBe(true);
    expect(crossesWall(50, 100, 150, 100, [low], 1.9)).toBe(true);
    expect(crossesWall(50, 100, 150, 100, [low], 2)).toBe(false);
    expect(crossesWall(50, 100, 150, 100, [full], 400)).toBe(true);
    const path = [
      { x: 50, y: 100 },
      { x: 150, y: 100 },
    ];
    expect(pathCrossesWall(path, [low], 2)).toBe(false);
  });

  it('gibt ohne niedrige Wände dieselbe Liste zurück', () => {
    const walls = [full];
    expect(wallsAbove(walls, 5)).toBe(walls);
    expect(wallsAbove([full, low], 2)).toEqual([full]);
  });

  it('übernimmt die Höhe in Wandzug, Tür und Geheimtür', () => {
    expect(wallsFromPolyline([0, 0, 10, 0, 10, 10], 1.5)).toEqual([
      [0, 0, 10, 0, 1.5],
      [10, 0, 10, 10, 1.5],
    ]);
    const door = { id: 'd', x1: 0, y1: 0, x2: 10, y2: 0, open: false, top: 1 };
    expect(swingDoor(door, true).top).toBe(1);
    expect(playerWalls([], [normalizeDoor({ ...door, kind: 'secret' })])).toEqual([
      [0, 0, 10, 0, 1],
    ]);
  });

  it('gibt keine Deckung, wenn Schütze oder Ziel darüber ragt', () => {
    const a = { x: 50, y: 100, size: 1 };
    const b = { x: 150, y: 100, size: 1 };
    expect(wallCover(a, b, 50, [low])).toBe('total');
    expect(wallCover({ ...a, elevation: 3 }, b, 50, [low])).toBe('none');
    expect(wallCover(a, { ...b, elevation: 3 }, 50, [low])).toBe('none');
  });
});

const token = (over: Partial<Token>): Token =>
  ({
    id: 't',
    sceneId: 's',
    name: 'T',
    assetId: null,
    color: '#fff',
    stance: 'none',
    x: 50,
    y: 100,
    size: 1,
    hidden: false,
    ownerPlayerId: null,
    conditions: [],
    light: 0,
    darkvision: 0,
    ...over,
  }) as Token;
const scene = (over: Partial<Scene>): Scene =>
  ({
    id: 's',
    gridSize: 50,
    gridOffsetX: 0,
    gridOffsetY: 0,
    gridType: 'square',
    mapWidth: 400,
    mapHeight: 300,
    darkness: 1,
    walls: [low],
    doors: [],
    regions: [],
    ...over,
  }) as unknown as Scene;

describe('Licht und Sicht über niedrige Wände', () => {
  it('Fackel in der Luft leuchtet dahinter, am Boden nicht', () => {
    const at = (elevation: number) =>
      lightAt(scene({}), [token({ light: 6, elevation })], 150, 100);
    expect(at(0)).toBe('dark');
    expect(at(2)).toBe('bright');
  });

  it('Fliegende sehen darüber und werden von drüben gesehen', () => {
    const eye = (elevation: number) => [token({ ownerPlayerId: 'p', elevation })];
    const sees = (elevation: number, target?: number) =>
      inSightLine(darkSight(darkView(scene({}), eye(elevation), 'p', target), 500), 150, 100);
    expect(sees(0)).toBe(false);
    expect(sees(2)).toBe(true);
    expect(sees(0, 3)).toBe(true);
  });

  it('ohne niedrige Wände bleibt die Sicht unverändert (kein neuer Bild-Schlüssel)', () => {
    const view = darkView(
      scene({ walls: [full] }),
      [token({ ownerPlayerId: 'p', elevation: 3, light: 2 })],
      'p',
    );
    expect(view.eyes).toEqual([{ x: 50, y: 100 }]);
    expect(view.lights[0]).not.toHaveProperty('up');
  });
});

describe('Öffnungen im Boden', () => {
  const hole = {
    id: 'r',
    effect: 'opening',
    visible: true,
    points: [100, 100, 200, 100, 200, 200, 100, 200],
  } as unknown as Region;
  const top = scene({ id: 'og', level: { building: 'b', floor: 1 }, regions: [hole] });
  const ground = scene({ id: 'eg', level: { building: 'b', floor: 0 }, gridSize: 100 });

  it('findet das nächste Stockwerk darunter', () => {
    expect(floorBelow([ground, top], top)?.id).toBe('eg');
    expect(floorBelow([ground, top], ground)).toBeNull();
    expect(floorBelow([ground], scene({ id: 'x' }))).toBeNull();
  });

  it('Spieler blicken nur durch sichtbare Öffnungen', () => {
    const secret = scene({ regions: [{ ...hole, visible: false }] });
    expect(openingsOf(secret, false)).toEqual([]);
    expect(openingsOf(secret, true)).toHaveLength(1);
  });

  it('rechnet Figuren um und lässt aus, was neben der Öffnung steht', () => {
    // Unten doppelt so große Felder: (300, 300) unten = (150, 150) oben.
    const list = [
      token({ id: 'in', sceneId: 'eg', x: 300, y: 300 }),
      token({ id: 'out', sceneId: 'eg', x: 100, y: 100 }),
      token({ id: 'edge', sceneId: 'eg', x: 180, y: 300 }),
    ];
    const seen = tokensBelow([hole], top, ground, list, () => true);
    expect(seen.map((t) => [t.id, t.x, t.y])).toEqual([
      ['in', 150, 150],
      ['edge', 90, 150],
    ]);
  });

  it('prüft hineinragende Figuren an der Stelle der Öffnung', () => {
    const through: number[][] = [];
    const edge = [token({ id: 'edge', sceneId: 'eg', x: 180, y: 300 })];
    tokensBelow([hole], top, ground, edge, (_, p) => through.push([p.x, p.y]) > 0);
    expect(through).toEqual([[100, 150]]);
  });

  it('kehrt die Übertragung auch bei halbem Feld Versatz genau um', () => {
    const upper = { ...top, gridSize: 70 };
    const lower = { ...ground, gridSize: 70, gridOffsetX: 35 };
    const up = gridTransfer(lower, upper);
    const back = transferDown(upper, lower);
    expect((100 * up.scale + up.x) * back.scale + back.x).toBeCloseTo(100);
  });

  it('schneidet den Ausschnitt auf die untere Karte zu', () => {
    // Untere Karte 400 × 300 bei doppeltem Raster = 200 × 150 oben.
    expect(openingRect([hole], top, ground)).toEqual({ x: 100, y: 100, w: 100, h: 50 });
    expect(openingRect([hole], top, { ...ground, mapWidth: 100 })).toBeNull();
  });
});
