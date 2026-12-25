import { describe, expect, it } from 'vitest';
import { itemProblem } from '../src/components/builder/itemEdit';
import { emptyLayout, mapLayoutSchema, type LayoutTrap } from '@vtt/shared/mapgen';
import type { Character } from '@vtt/shared';
import {
  buildDungeonLayout,
  defaultDungeon,
  groupsText,
  newItem,
  rollChest,
  rollMonsters,
  withGroups,
} from '../src/lib/dungeon';

const pc = (level: number, templateId = 'dnd5e', ownerPlayerId: string | null = 'p') =>
  ({ templateId, ownerPlayerId, values: { level } }) as unknown as Character;

describe('Zufallsverlies im Baukasten', () => {
  it('übernimmt System, mittlere Stufe und Größe der Gruppe', () => {
    expect(defaultDungeon([pc(4), pc(5), pc(6), pc(20, 'dnd5e', null)])).toMatchObject({
      ...{ system: 'dnd5e', level: 5, size: 3 },
    });
    expect(defaultDungeon([pc(2, 'shadowdark')])).toMatchObject({ system: 'shadowdark', level: 2 });
    expect(defaultDungeon([])).toMatchObject({ system: 'dnd5e', level: 1, size: 4 });
  });

  it('füllt Namen und Beute; gültig für den Server und je Samen gleich', () => {
    const form = { ...defaultDungeon([]), level: 6 };
    for (let seed = 1; seed <= 20; seed++) {
      const l = buildDungeonLayout(form, seed, []);
      expect(mapLayoutSchema.safeParse(l).error).toBeUndefined();
      expect(l.items!.every((i) => i.name)).toBe(true);
      const loot = l.items!.filter((i) => i.kind === 'loot');
      expect(loot.some((i) => i.coins > 0 || i.items.length > 0)).toBe(true);
      const names = loot.flatMap((i) => i.items.map((it) => it.name));
      expect(names.join()).not.toMatch(/\[Beute|\dW\d/);
      expect(buildDungeonLayout(form, seed, [])).toEqual(l);
    }
  });

  it('füllt auch Höhlen', () => {
    const form = { ...defaultDungeon([]), shape: 'cave' as const };
    const l = buildDungeonLayout(form, 3, []);
    expect(mapLayoutSchema.safeParse(l).error).toBeUndefined();
    expect(l.items!.map((i) => i.kind)).toContain('encounter');
  });

  it('nennt Monster mit Anzahl', () => {
    expect(
      groupsText([
        { entryId: 'srd-m-goblin', count: 3 },
        { entryId: 'srd-m-ogre', count: 1 },
      ]),
    ).toMatch(/^Goblin ×3, O/);
  });
});

describe('Inhalt von Hand', () => {
  it('erkennt, was der Server ablehnen würde', () => {
    const trap = newItem('trap', at, party) as LayoutTrap;
    expect(itemProblem(trap)).toBeNull();
    expect(itemProblem({ ...trap, damage: '' })).toBeNull();
    expect(itemProblem({ ...trap, damage: '2 Würfel' })).toBe('dice');
    expect(itemProblem(newItem('encounter', at, party))).toBe('empty');
  });

  const party = { system: 'dnd5e' as const, level: 5, size: 4 };
  const at = { x: 1, y: 1 };
  const valid = (item: unknown) =>
    mapLayoutSchema.safeParse({ ...emptyLayout(6, 6, 'stone'), items: [item] }).success;

  it('Falle und Truhe sind sofort speicherbar, die Falle passt zur Stufe', () => {
    const trap = newItem('trap', at, party);
    expect(trap).toMatchObject({ ...at, name: 'Fallgrube', dc: 14, damage: '4W6' });
    expect(valid(trap)).toBe(true);
    expect(valid(newItem('loot', at, party))).toBe(true);
  });

  it('Begegnung braucht erst Monster; ihr Name zieht mit, ein eigener bleibt', () => {
    const empty = newItem('encounter', at, party);
    if (empty.kind !== 'encounter') throw new Error('keine Begegnung');
    expect(valid(empty)).toBe(false);
    const goblins = (count: number) => [{ entryId: 'srd-m-goblin', count }];
    const three = withGroups(empty, goblins(3));
    expect(three.name).toBe('Goblin ×3');
    expect(valid(three)).toBe(true);
    expect(withGroups(three, goblins(2)).name).toBe('Goblin ×2');
    expect(withGroups({ ...three, name: 'Wache' }, goblins(2)).name).toBe('Wache');
  });

  it('würfelt Beute und Monster; ein enges Feld bekommt nur ein Monster', () => {
    const loot = { ...newItem('loot', at, party), ...rollChest('hoard', 4, party) };
    expect(valid(loot)).toBe(true);
    for (let seed = 1; seed <= 20; seed++)
      expect(rollMonsters({ space: 1, boss: false }, seed, party)?.map((g) => g.count)).toEqual([
        1,
      ]);
  });

  it('mehr als 50 Monster je Begegnung sind ungültig', () => {
    const groups = ['a', 'b', 'c'].map((entryId) => ({ entryId, count: 20 }));
    expect(valid({ ...at, kind: 'encounter', name: '', groups })).toBe(false);
    expect(valid({ ...at, kind: 'encounter', name: '', groups: groups.slice(1) })).toBe(true);
  });
});
