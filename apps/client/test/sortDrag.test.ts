import { describe, expect, it } from 'vitest';
import { floorCopyNames, NAME_MAX } from '../src/lib/copyName';
import { neighbourId, stepTarget } from '../src/lib/sortDrag';

describe('Sortieren von Hand', () => {
  const ids = ['a', 'b', 'c'];

  it('Pfeiltasten: ein Platz weiter, am Rand nichts', () => {
    expect(stepTarget(ids, 'b', 'up')).toBe('a');
    expect(stepTarget(ids, 'a', 'down')).toBe('c');
    expect(stepTarget(ids, 'b', 'down')).toBeNull();
    expect(stepTarget(ids, 'a', 'up')).toBeUndefined();
    expect(stepTarget(ids, 'c', 'down')).toBeUndefined();
    expect(stepTarget(ids, 'x', 'up')).toBeUndefined();
  });

  it('hinter eine Zeile: vor die nächste, die gezogene zählt nicht', () => {
    expect(neighbourId(ids, 'a', 'c')).toBe('b');
    expect(neighbourId(ids, 'a', 'b')).toBe('c');
    expect(neighbourId(ids, 'b', 'c')).toBeNull();
    expect(neighbourId(ids, 'c', 'neu')).toBeNull();
  });
});

describe('Namen beim Kopieren eines Gebäudes', () => {
  const ground = { id: 'g', name: 'Turm' };

  it('ersetzt den Gebäudenamen, eigene Namen bekommen „(Kopie)“', () => {
    const floors = [
      { id: 'o', name: 'Turm – 1. OG' },
      ground,
      { id: 'k', name: 'Verlies' },
      { id: 'z', name: 'Turmzimmer' },
    ];
    expect(floorCopyNames(floors, ground, 'Alter Turm')).toEqual([
      { id: 'o', name: 'Alter Turm – 1. OG' },
      { id: 'k', name: 'Verlies (Kopie)' },
      { id: 'z', name: 'Turmzimmer (Kopie)' },
    ]);
  });

  it('kürzt bei Überlänge den Namen, nicht das Stockwerk', () => {
    const [top] = floorCopyNames([{ id: 'o', name: 'Turm – 1. OG' }], ground, 'x'.repeat(NAME_MAX));
    expect(top!.name).toHaveLength(NAME_MAX);
    expect(top!.name.endsWith(' – 1. OG')).toBe(true);
  });
});
