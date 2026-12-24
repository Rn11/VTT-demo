import { describe, expect, it } from 'vitest';
import { darkZoneBetween, inDarkZone, publicDarkZone } from '../src/magicDarkness';
import { lightAt, viewOf } from '../src/lighting';
import { litCircles } from '../src/darkness';
import { flyMeters, speedFromValues } from '../src/movement';
import { monsterSheetValues } from '../src/compendium';
import { SRD_ENTRIES } from '../src/srd';
import type { Condition, DarkZone } from '../src/types';

const zone: DarkZone = { id: 'z', x: 500, y: 100, r: 150, authorId: 'gm', concentration: 'c1' };
const scene = (darkness = 0) => ({
  id: 's1',
  gridSize: 50,
  darkness,
  walls: [],
  doors: [],
  darkZones: [zone],
});
const tok = (x: number, over: Record<string, unknown> = {}) => ({
  sceneId: 's1',
  x,
  y: 100,
  size: 1,
  light: 0,
  darkvision: 0,
  blindsight: 0,
  tremorsense: 0,
  truesight: 0,
  conditions: [] as Condition[],
  ...over,
});

describe('Magische Dunkelheit', () => {
  it('Zone: Punkt darin, Linie hindurch', () => {
    expect(inDarkZone(scene(), 500, 100)).toBe(true);
    expect(inDarkZone(scene(), 700, 100)).toBe(false);
    expect(inDarkZone(scene(), 700, 100, 60)).toBe(true);
    expect(darkZoneBetween(scene(), 100, 100, 900, 100)).toBe(true);
    expect(darkZoneBetween(scene(), 100, 400, 900, 400)).toBe(false);
  });

  it('ist dunkel trotz Tageslicht; Lichtquellen darin leuchten nicht', () => {
    expect(lightAt(scene(0), [], 500, 100)).toBe('dark');
    const torch = tok(500, { light: 4 });
    expect(lightAt(scene(1), [torch], 700, 100)).toBe('dark');
    expect(litCircles(scene(1), [torch])).toEqual([]);
  });

  it('Dunkelsicht hilft nicht, auch nicht hindurch; Blindsicht und Wahre Sicht schon', () => {
    const target = tok(500);
    expect(viewOf(scene(), [], tok(250, { darkvision: 24 }), target)).toBe('none');
    // Ziel dahinter im Tageslicht: Linie führt durch die Dunkelheit.
    expect(viewOf(scene(), [], tok(250, { darkvision: 24 }), tok(800))).toBe('none');
    expect(viewOf(scene(), [], tok(250, { blindsight: 6 }), target)).toBe('clear');
    expect(viewOf(scene(), [], tok(250, { truesight: 6 }), target)).toBe('clear');
    // Wer drinsteht, sieht auch nicht hinaus.
    expect(viewOf(scene(), [], target, tok(250))).toBe('none');
  });

  it('Erschütterungssinn spürt Ziele am Boden, fliegende nicht', () => {
    const o = tok(250, { tremorsense: 6 });
    expect(viewOf(scene(), [], o, tok(500))).toBe('clear');
    expect(viewOf(scene(), [], o, tok(500, { conditions: ['flying'] }))).toBe('none');
  });

  it('Spieler erfahren nicht, an wessen Konzentration die Zone hängt', () => {
    expect(publicDarkZone(zone).concentration).toBeNull();
  });
});

describe('Fliegen', () => {
  it('Flugbewegung zählt nur im Flug', () => {
    const values = { speed: 9, flySpeed: 18 };
    expect(speedFromValues('2014', values)).toBe(9);
    expect(speedFromValues('2014', values, ['flying'])).toBe(18);
    expect(speedFromValues('2014', { speed: 9 }, ['flying'])).toBe(9);
  });

  it('Flugbewegung aus Bewegungstexten (m und ft)', () => {
    expect(flyMeters('Klettern 12 m, Fliegen 24 m')).toBe(24);
    expect(flyMeters('climb 40 ft, fly 80 ft')).toBe(24);
    expect(flyMeters('Klettern 9 m')).toBe(0);
  });

  it('Monster aus dem Kompendium bringen ihre Flugbewegung mit', () => {
    const dragon = SRD_ENTRIES.find((e) => e.id === 'srd-m-young-red-dragon');
    expect(dragon?.monster).toBeTruthy();
    expect(monsterSheetValues(dragon!.monster!, 'HG')['flySpeed']).toBe(24);
  });

  it('Zauber „Dunkelheit“ im Kompendium, mit Konzentration', () => {
    const spell = SRD_ENTRIES.find((e) => e.id === 'srd-s-darkness');
    expect(spell?.concentration).toBe(true);
  });
});
