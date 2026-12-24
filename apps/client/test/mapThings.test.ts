import { describe, expect, it } from 'vitest';
import type { Door, Scene, SceneLight, SceneProp } from '@vtt/shared';
import {
  NO_THINGS,
  doorNear,
  liveThings,
  movable,
  pickedAt,
  thingAt,
  toggleThing,
} from '../src/lib/mapThings';

const prop = (id: string, x: number, locked = false) =>
  ({ id, x, y: 0, w: 40, h: 40, angle: 0, locked }) as SceneProp;
const light = (id: string, x: number) => ({ id, x, y: 0 }) as SceneLight;
const scene = {
  id: 's',
  props: [prop('teppich', 0, true), prop('truhe', 0), prop('fass', 100)],
  lights: [light('kerze', 15)],
} as unknown as Scene;

describe('Objekte und Lichter in der Auswahl', () => {
  it('trifft erst das Licht, dann das oberste Objekt', () => {
    expect(thingAt(scene, { x: 14, y: 0 }, 5)).toEqual({ kind: 'lights', id: 'kerze' });
    expect(thingAt(scene, { x: -10, y: 0 }, 5)).toEqual({ kind: 'props', id: 'truhe' });
    expect(thingAt(scene, { x: 60, y: 0 }, 5)).toBeNull();
  });

  it('vergisst Gelöschtes und gilt nur auf ihrer Szene', () => {
    const picks = { sceneId: 's', props: ['truhe', 'weg'], lights: ['kerze'] };
    expect(liveThings(picks, scene)).toEqual({ props: ['truhe'], lights: ['kerze'] });
    expect(liveThings({ ...picks, sceneId: 'x' }, scene)).toEqual(NO_THINGS);
  });

  it('greift nur Ausgewähltes; Gesperrtes bleibt stehen', () => {
    const picked = { props: ['teppich', 'fass'], lights: [] };
    expect(movable(scene, picked).props.map((p) => p.id)).toEqual(['fass']);
    expect(pickedAt(scene, picked, { x: 0, y: 0 }, 5)).toBeNull();
    expect(pickedAt(scene, picked, { x: 100, y: 0 }, 5)).toEqual({ kind: 'props', id: 'fass' });
  });

  it('nimmt dazu und wieder heraus', () => {
    const ref = { kind: 'props', id: 'truhe' } as const;
    const once = toggleThing(NO_THINGS, ref);
    expect(once).toEqual({ props: ['truhe'], lights: [] });
    expect(toggleThing(once, ref)).toEqual(NO_THINGS);
  });

  it('findet die Tür am Griff in der Mitte', () => {
    const door = { id: 'd', x1: 0, y1: 0, x2: 40, y2: 0 } as Door;
    expect(doorNear([door], { x: 22, y: 3 }, 9)?.id).toBe('d');
    expect(doorNear([door], { x: 2, y: 0 }, 9)).toBeNull();
  });
});
