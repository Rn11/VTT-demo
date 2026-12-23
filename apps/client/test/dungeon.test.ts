import { describe, expect, it } from 'vitest';
import { mapLayoutSchema } from '@vtt/shared/mapgen';
import type { Character } from '@vtt/shared';
import { buildDungeonLayout, defaultDungeon, groupsText } from '../src/lib/dungeon';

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

  it('nennt Monster mit Anzahl', () => {
    expect(
      groupsText([
        { entryId: 'srd-m-goblin', count: 3 },
        { entryId: 'srd-m-ogre', count: 1 },
      ]),
    ).toMatch(/^Goblin ×3, O/);
  });
});
