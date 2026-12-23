import { expect, test } from 'vitest';
import { nearestTaker } from '../src/lib/lootTaker';

const movers = [{ id: 'ada' }, { id: 'mira' }, { id: 'linde' }];
const at = { sceneId: 'keller', x: 100, y: 100 };
const figure = (characterId: string | null, sceneId: string, x: number) => ({
  characterId,
  sceneId,
  x,
  y: 100,
});

test('nimmt den Charakter, dessen Figur am nächsten steht', () => {
  const tokens = [figure('linde', 'keller', 400), figure('mira', 'keller', 170)];
  expect(nearestTaker(movers, tokens, at)).toBe('mira');
});

test('fremde Figuren und andere Szenen zählen nicht', () => {
  const tokens = [
    figure('fremd', 'keller', 110),
    figure(null, 'keller', 110),
    figure('mira', 'wald', 100),
    figure('linde', 'keller', 900),
  ];
  expect(nearestTaker(movers, tokens, at)).toBe('linde');
});

test('ohne Figur in der Szene der erste, ohne Charaktere niemand', () => {
  expect(nearestTaker(movers, [], at)).toBe('ada');
  expect(nearestTaker([], [figure('mira', 'keller', 100)], at)).toBeUndefined();
});
