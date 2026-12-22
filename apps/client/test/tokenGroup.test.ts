import { describe, expect, it } from 'vitest';
import type { Wall } from '@vtt/shared';
import { dragGroup, groupCrossesWall, insideFrame } from '../src/lib/tokenGroup';

const tok = (id: string, x: number, y: number, sceneId = 's') => ({ id, x, y, sceneId });
const tokens = {
  a: tok('a', 100, 100),
  b: tok('b', 150, 200),
  c: tok('c', 300, 300),
  far: tok('far', 100, 100, 'andere'),
};

describe('Gruppe ziehen', () => {
  it('nimmt die Auswahl mit Abständen mit, gegriffene Figur zuerst', () => {
    expect(dragGroup('b', ['a', 'b'], tokens, () => true)).toEqual([
      { id: 'b', ox: 0, oy: 0 },
      { id: 'a', ox: -50, oy: -100 },
    ]);
  });

  it('zieht nur die gegriffene Figur, wenn sie nicht ausgewählt ist', () => {
    expect(dragGroup('c', ['a', 'b'], tokens, () => true).map((m) => m.id)).toEqual(['c']);
  });

  it('lässt nicht ziehbare Figuren und andere Szenen stehen', () => {
    const group = dragGroup('a', ['a', 'b', 'c', 'far'], tokens, (id) => id !== 'c');
    expect(group.map((m) => m.id)).toEqual(['a', 'b']);
  });

  it('erkennt eine Wand vor irgendeiner Figur der Gruppe', () => {
    const group = dragGroup('a', ['a', 'c'], tokens, () => true);
    const wall: Wall[] = [[250, 350, 350, 350]];
    const down = { x: 100, y: 200 };
    expect(groupCrossesWall(group, tokens.a, down, wall)).toBe(true);
    expect(groupCrossesWall(group.slice(0, 1), tokens.a, down, wall)).toBe(false);
  });

  it('prüft jede Figur in ihrer Höhe: Fliegende kommen über niedrige Wände', () => {
    const flying = { ...tokens, a: { ...tokens.a, elevation: 2 } };
    const low: Wall[] = [[0, 150, 400, 150, 2]];
    const down = { x: 100, y: 200 };
    const alone = dragGroup('a', ['a'], flying, () => true);
    expect(alone).toEqual([{ id: 'a', ox: 0, oy: 0, up: 2 }]);
    expect(groupCrossesWall(alone, tokens.a, down, low)).toBe(false);
    expect(
      groupCrossesWall(
        dragGroup('a', [], tokens, () => true),
        tokens.a,
        down,
        low,
      ),
    ).toBe(true);
  });
});

describe('Rahmenauswahl', () => {
  it('wählt nach Figurenmitte, egal in welche Richtung gezogen', () => {
    const list = [tokens.a, tokens.b, tokens.c];
    expect(insideFrame(list, { x: 200, y: 250 }, { x: 50, y: 50 }).map((t) => t.id)).toEqual([
      'a',
      'b',
    ]);
  });
});
