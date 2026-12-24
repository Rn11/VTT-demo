import { describe, expect, it } from 'vitest';
import { BUILTIN_ENTRIES } from '../src/compendium-i18n';
import {
  disguiseSecrets,
  emptyLayout,
  isSolid,
  layoutDoorSegments,
  layoutWalls,
  mapLayoutSchema,
  tileAt,
  type MapLayout,
} from '../src/mapgen/layout';
import { fillRect, itemAt, paint, toggleDoor, withItem } from '../src/mapgen/edit';
import { rateMonsters } from '../src/mapgen/dungeon-monsters';
import {
  DUNGEON_SIZES,
  generateDungeon,
  type DungeonOptions,
  type DungeonSize,
} from '../src/mapgen/dungeon';

const base: DungeonOptions = {
  seed: 1,
  extent: 'medium',
  rooms: 8,
  system: 'dnd5e',
  edition: '2014',
  level: 3,
  size: 4,
  secrets: true,
  traps: true,
  loot: true,
  encounters: true,
};
const dungeon = (o: Partial<DungeonOptions> = {}) =>
  generateDungeon({ ...base, ...o }, BUILTIN_ENTRIES);
const SEEDS = Array.from({ length: 25 }, (_, i) => i * 7919 + 1);

/** Begehbare Felder ab (x, y); `blocked` hält zusätzlich auf. */
function reach(l: MapLayout, x: number, y: number, blocked: ReadonlySet<string>): Set<string> {
  const seen = new Set([`${x},${y}`]);
  const stack = [[x, y] as const];
  while (stack.length) {
    const [cx, cy] = stack.pop()!;
    for (const [nx, ny] of [
      [cx + 1, cy],
      [cx - 1, cy],
      [cx, cy + 1],
      [cx, cy - 1],
    ] as const) {
      const key = `${nx},${ny}`;
      const k = tileAt(l, nx, ny);
      if (seen.has(key) || !k || isSolid(k) || blocked.has(key)) continue;
      seen.add(key);
      stack.push([nx, ny]);
    }
  }
  return seen;
}
const stairs = (l: MapLayout) => {
  const s = l.props.find((p) => p.k === 'stairs')!;
  return [Math.floor(s.x), Math.floor(s.y)] as const;
};
const floorCount = (l: MapLayout) => [...l.tiles].filter((c) => c !== 'x').length;

/** Räume = zusammenhängender Boden, wenn man Gänge (schmale Felder) weglässt. */
function countRooms(l: MapLayout): number {
  const open = (x: number, y: number) => !isSolid(tileAt(l, x, y) ?? 'rock');
  const wide = new Set<string>();
  for (let y = 0; y < l.h - 2; y++)
    for (let x = 0; x < l.w - 2; x++) {
      const cells = [0, 1, 2].flatMap((dy) => [0, 1, 2].map((dx) => [x + dx, y + dy] as const));
      if (cells.every(([cx, cy]) => open(cx, cy))) for (const c of cells) wide.add(c.join());
    }
  let n = 0;
  while (wide.size) {
    n++;
    const stack = [[...wide][0]!];
    while (stack.length) {
      const key = stack.pop()!;
      if (!wide.delete(key)) continue;
      const [x, y] = key.split(',').map(Number) as [number, number];
      stack.push(`${x + 1},${y}`, `${x - 1},${y}`, `${x},${y + 1}`, `${x},${y - 1}`);
    }
  }
  return n;
}

describe('Zufallsverlies', () => {
  it('gleicher Samen ergibt dasselbe Verlies, ein anderer ein anderes', () => {
    expect(dungeon()).toEqual(dungeon());
    expect(dungeon({ seed: 2 }).layout.tiles).not.toBe(dungeon().layout.tiles);
  });

  for (const extent of Object.keys(DUNGEON_SIZES) as DungeonSize[])
    it(`${extent}: gewünschte Raumzahl, gültiger Bauplan, alles erreichbar`, () => {
      const { w, h, maxRooms } = DUNGEON_SIZES[extent];
      for (const seed of SEEDS)
        for (const rooms of [3, maxRooms]) {
          const { layout: l, spots } = dungeon({ seed, extent, rooms });
          expect(mapLayoutSchema.safeParse(l).success).toBe(true);
          expect([l.w, l.h]).toEqual([w, h]);
          expect(countRooms(l)).toBe(rooms);
          expect(reach(l, ...stairs(l), new Set()).size).toBe(floorCount(l));
          for (const s of spots) expect(isSolid(tileAt(l, s.x, s.y))).toBe(false);
        }
    });

  it('Endgegner bleibt ohne Geheimtüren erreichbar, versteckte Räume nicht', () => {
    let hidden = 0;
    for (const seed of SEEDS) {
      const { layout: l, spots } = dungeon({ seed });
      const secret = new Set(l.doors.filter((d) => d.secret).map((d) => `${d.x},${d.y}`));
      hidden += secret.size;
      const seen = reach(l, ...stairs(l), secret);
      const boss = spots.find((s) => s.kind === 'encounter' && s.boss)!;
      expect(seen.has(`${boss.x},${boss.y}`)).toBe(true);
      if (secret.size) expect(seen.size + secret.size).toBeLessThan(floorCount(l));
    }
    expect(hidden).toBeGreaterThan(SEEDS.length / 2);
  });

  it('Begegnungen passen zur Stufe: Endgegner schwer, sonst leicht bis mittel', () => {
    for (const [system, edition] of [
      ['dnd5e', '2014'],
      ['dnd5e', '2024'],
      ['shadowdark', '2014'],
    ] as const)
      for (const level of [1, 5, 11])
        for (const seed of SEEDS.slice(0, 8)) {
          const party = { system, edition, level, size: 4 };
          const found = dungeon({ seed, ...party }).spots.filter((s) => s.kind === 'encounter');
          expect(found.length).toBeGreaterThan(0);
          for (const s of found) {
            const entry = BUILTIN_ENTRIES.find((e) => e.id === s.groups[0]!.entryId)!;
            expect(entry.system).toBe(system);
            expect(entry.edition ?? edition).toBe(edition);
            if (system !== 'dnd5e') continue;
            const d = rateMonsters(entry, s.groups[0]!.count, party);
            expect(s.boss ? ['hard'] : ['easy', 'medium']).toContain(d);
          }
        }
  });

  it('Bewohner wiederholen sich nicht, solange es andere gibt', () => {
    for (const size of [3, 4])
      for (const seed of SEEDS) {
        const ids = dungeon({ seed, size }).spots.flatMap((s) =>
          s.kind === 'encounter' && !s.boss ? s.groups.map((g) => g.entryId) : [],
        );
        expect(new Set(ids).size, `Samen ${seed}`).toBe(ids.length);
      }
  });

  it('legt immer mindestens eine Falle, nie auf anderen Inhalt', () => {
    for (let seed = 1; seed <= 300; seed++) {
      const { spots } = dungeon({ seed, extent: 'small', rooms: 3 + (seed % 3) });
      expect(
        spots.some((s) => s.kind === 'trap'),
        `Samen ${seed}`,
      ).toBe(true);
      expect(new Set(spots.map((s) => `${s.x},${s.y}`)).size).toBe(spots.length);
    }
  });

  it('Fallen werden mit der Stufe gefährlicher', () => {
    const trap = (o: Partial<DungeonOptions>) =>
      dungeon(o).spots.find((s) => s.kind === 'trap')!.effect;
    expect(trap({ level: 1 })).toMatchObject({ dc: 12, damage: '2d6' });
    expect(trap({ level: 17 })).toMatchObject({ dc: 18, damage: '12d6' });
    expect(trap({ level: 1, system: 'shadowdark' }).damage).toBe('1d6');
  });

  it('Abgewähltes fehlt; ohne Monster im System gibt es keine Begegnungen', () => {
    const plain = dungeon({ secrets: false, traps: false, loot: false, encounters: false });
    expect(plain.spots).toEqual([]);
    expect(plain.layout.doors.some((d) => d.secret)).toBe(false);
    const others = BUILTIN_ENTRIES.filter((e) => e.system !== 'morkborg');
    const kinds = generateDungeon({ ...base, system: 'morkborg' }, others).spots.map((s) => s.kind);
    expect(kinds).not.toContain('encounter');
    expect(kinds).toContain('loot');
  });
});

describe('Geheimtüren im Bauplan', () => {
  // Raum (1..5 × 1..4), Gang nach rechts ab Feld 6.
  const plan = () =>
    toggleDoor(
      fillRect(fillRect(emptyLayout(14, 7), 1, 1, 5, 4, 'stone'), 6, 2, 12, 2, 'stone'),
      6,
      2,
      'stone',
      'secret',
    );

  it('schließt bündig mit dem Raum ab und ist im Kartenbild Fels', () => {
    const l = plan();
    expect(l.doors).toEqual([{ x: 6, y: 2, d: 'v', secret: true, findDc: 13 }]);
    expect(layoutDoorSegments(l)).toEqual([[420, 140, 420, 210]]);
    const shown = disguiseSecrets(l);
    expect(tileAt(shown, 6, 2)).toBe('rock');
    expect(shown.doors).toEqual([]);
    // Wände folgen dem echten Durchgang.
    expect(layoutWalls(l)).not.toEqual(layoutWalls(shown));
  });

  it('andere Art ersetzt die Tür, dieselbe entfernt sie', () => {
    const locked = toggleDoor(plan(), 6, 2, 'stone', 'locked');
    expect(locked.doors).toEqual([{ x: 6, y: 2, d: 'v', locked: true, pickDc: 13, forceDc: 15 }]);
    expect(toggleDoor(locked, 6, 2, 'stone', 'locked').doors).toEqual([]);
  });
});

describe('Inhalt im Bauplan', () => {
  const loot = { kind: 'loot' as const, x: 2, y: 2, name: 'Truhe', coins: 5, items: [] };
  const plan = { ...emptyLayout(8, 6, 'stone'), items: [loot] };

  it('lässt sich finden, verschieben und entfernen', () => {
    expect(itemAt(plan, 2, 2)).toBe(0);
    expect(itemAt(plan, 3, 2)).toBe(-1);
    const moved = withItem(plan, 0, { ...loot, x: 3 });
    expect(itemAt(moved, 3, 2)).toBe(0);
    expect(withItem(plan, 0, null).items).toEqual([]);
  });

  it('verschwindet mit übermaltem Boden; außerhalb der Karte ungültig', () => {
    expect(paint(plan, 2, 2, 'rock').items).toEqual([]);
    expect(mapLayoutSchema.safeParse(plan).success).toBe(true);
    expect(mapLayoutSchema.safeParse({ ...plan, items: [{ ...loot, x: 8 }] }).success).toBe(false);
  });
});
