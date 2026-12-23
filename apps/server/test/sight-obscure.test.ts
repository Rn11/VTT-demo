import { describe, expect, it } from 'vitest';
import type { Scene, SpellArea, Token } from '@vtt/shared';
import { playerDarkView, playerSight } from '../src/sight';

const cloud = {
  id: 'w',
  name: 'Nebelwolke',
  x: 300,
  y: 200,
  cells: 2,
  obscures: true,
  hidden: false,
} as SpellArea;
const scene = (p: Partial<Scene> = {}) =>
  ({
    id: 's',
    gridSize: 50,
    mapWidth: 1000,
    mapHeight: 1000,
    darkness: 0,
    fog: { enabled: false, shapes: [] },
    walls: [],
    doors: [],
    lights: [],
    darkZones: [],
    areas: [cloud],
    ...p,
  }) as unknown as Scene;
const tok = (id: string, x: number, y: number, p: Partial<Token> = {}) =>
  ({
    id,
    sceneId: 's',
    x,
    y,
    size: 1,
    light: 0,
    darkvision: 0,
    blindsight: 0,
    tremorsense: 0,
    truesight: 0,
    conditions: [],
    hidden: false,
    ownerPlayerId: null,
    ...p,
  }) as unknown as Token;
const ada = tok('ada', 100, 200, { ownerPlayerId: 'p' });
const orc = tok('orc', 500, 200, { light: 4 });
const sees = (s: Scene, tokens: Token[]) => playerSight(s, tokens, 'p').seesToken(orc);

describe('Sichtsperre je Auge', () => {
  it('zweite Figur mit freier Linie sieht vorbei', () => {
    expect(sees(scene(), [ada, orc])).toBe(false);
    expect(sees(scene(), [ada, tok('eule', 500, 400, { ownerPlayerId: 'p' }), orc])).toBe(true);
  });

  it('Figur hinter einer Mauer hebt die Sperre nicht auf', () => {
    const s = scene({ darkness: 1, walls: [[400, 300, 600, 300]] });
    expect(sees(s, [ada, tok('eule', 500, 400, { ownerPlayerId: 'p' }), orc])).toBe(false);
  });

  it('Wahre Sicht in magischer Dunkelheit hilft nicht durch Nebel', () => {
    const seer = { ...ada, truesight: 20 };
    const darkZones = [{ id: 'd', x: 500, y: 200, r: 60, authorId: 'gm', concentration: null }];
    expect(sees(scene({ darkZones, areas: [] }), [seer, orc])).toBe(true);
    expect(sees(scene({ darkZones }), [seer, orc])).toBe(false);
  });

  it('Licht verborgener SL-Figuren bleibt weg, das der Gefährten nicht', () => {
    const lights = (o: Token) => playerDarkView(scene({ darkness: 1 }), [ada, o], 'p').lights;
    expect(lights(orc)).toEqual([]);
    expect(lights({ ...orc, ownerPlayerId: 'q' })).toHaveLength(1);
  });
});
