import { describe, expect, it } from 'vitest';
import {
  AMBUSH_CELLS,
  BUILTIN_ENTRIES,
  MAX_ENCOUNTER_MONSTERS,
  builtinEntry,
  encounterNames,
  encounterSpots,
  findEncounter,
  type CompendiumEntry,
  type EncounterSource,
  type SpotScene,
} from '../src';

const names = (over: Partial<EncounterSource> = {}) =>
  encounterNames({
    entries: BUILTIN_ENTRIES,
    lang: 'de',
    edition: '2014',
    system: 'dnd5e',
    ...over,
  });
const NAMES = {
  de: names(),
  en: names({ lang: 'en' }),
  de2024: names({ edition: '2024' }),
};
const read = (text: string, list = NAMES.de) => {
  const { monsters, unknown } = findEncounter(text, list);
  return {
    monsters: monsters.map((m) => `${m.count} ${builtinEntry(m.entryId)?.name ?? m.entryId}`),
    unknown,
  };
};

describe('Monster in Tabellenzeilen erkennen', () => {
  it.each([
    ['7 Goblins und 1 Hobgoblin', ['7 Goblin', '1 Hobgoblin']],
    ['Drei hungrige Wölfe lauern am Weg', ['3 Wolf']],
    ['2 junge rote Drachen', ['2 Junger Roter Drache']],
    ['Zwei Eulenbären (schlafend), 10 m entfernt', ['2 Eulenbär']],
    ['3 Adelige mit 2 Wachen', ['3 Adeliger', '2 Wache']],
    ['Skelette ×5; Zombies (3)', ['5 Skelett', '3 Zombie']],
    ['2-4 Riesenspinnen', ['4 Riesenspinne']],
    ['eine Gruppe von 5 Kultisten und ihr Kultfanatiker', ['5 Kultist', '1 Kultfanatiker']],
    ['ein Geist, 2 Minotauren', ['1 Geist', '2 Minotaurus']],
    ['3 dire wolves', ['3 Schreckenswolf']],
  ])('%s', (text, monsters) => {
    expect(read(text).monsters).toEqual(monsters);
  });

  it.each([
    ['three hungry dire wolves', ['3 Schreckenswolf']],
    ['2 swarms of bats', ['2 Fledermausschwarm']],
    ['4 wolves, 2 mummies and an owlbear', ['4 Wolf', '2 Mumie', '1 Eulenbär']],
  ])('englisch: %s', (text, monsters) => {
    expect(read(text, NAMES.en).monsters).toEqual(monsters);
  });

  it('lässt Text ohne Monster in Ruhe', () => {
    for (const text of ['Nichts geschieht', 'Der Rat tagt', 'Sie bat um Hilfe', 'wache Augen', ''])
      expect(read(text)).toEqual({ monsters: [], unknown: [] });
  });

  it('nennt Unbekanntes mit Anzahl, aber keine Maße, Zeiten und Münzen', () => {
    expect(
      read('2 Goblins und dazu 3 Schattenbestien, 30 Gold, Zimmer 3 brennt, 2 Stunden entfernt'),
    ).toEqual({
      monsters: ['2 Goblin'],
      unknown: ['3 Schattenbestien'],
    });
  });

  it('zählt gleiche Monster zusammen, eine Erwähnung ohne Anzahl nicht', () => {
    expect(read('2 Orks, dahinter 3 Orks. Die Orks fliehen.').monsters).toEqual(['5 Ork']);
  });

  it('nimmt den Regelstand der Runde und frühere Namen', () => {
    expect(read('4 Goblins', NAMES.de2024).monsters).toEqual(['4 Goblinkrieger']);
    expect(read('4 Goblin-Bosse', NAMES.de2024).monsters).toEqual(['4 Goblin-Boss']);
  });

  it('bleibt im System der Runde', () => {
    const coc = names({ system: 'coc7' });
    expect(read('3 Kultisten und 2 Tiefe Wesen', coc).monsters).toEqual([
      '3 Kultist',
      '2 Tiefes Wesen',
    ]);
    expect(read('2 Goblins', coc)).toEqual({ monsters: [], unknown: ['2 Goblins'] });
  });

  it('zieht eigene Einträge den eingebauten vor', () => {
    const own: CompendiumEntry = {
      ...builtinEntry('srd-m-goblin')!,
      id: 'eigen',
      source: 'custom',
    };
    const list = names({ entries: [...BUILTIN_ENTRIES, own] });
    expect(findEncounter('2 Goblins', list).monsters).toEqual([{ entryId: 'eigen', count: 2 }]);
  });

  it('begrenzt die Zahl der Monster', () => {
    const { monsters } = findEncounter('30 Ratten und 40 Kobolde', NAMES.de);
    expect(monsters.reduce((n, m) => n + m.count, 0)).toBe(MAX_ENCOUNTER_MONSTERS);
  });
});

describe('Platz für die Begegnung', () => {
  const G = 50;
  const scene = (over: Partial<SpotScene> = {}): SpotScene => ({
    gridSize: G,
    gridType: 'square',
    gridVisible: true,
    gridOffsetX: 0,
    gridOffsetY: 0,
    mapWidth: 30 * G,
    mapHeight: 30 * G,
    walls: [],
    doors: [],
    regions: [],
    ...over,
  });
  const at = (a: number, b: number, size = 1) => ({ x: (a + 0.5) * G, y: (b + 0.5) * G, size });
  const cells = (p: { x: number; y: number }, q: { x: number; y: number }) =>
    Math.max(Math.abs(p.x - q.x), Math.abs(p.y - q.y)) / G;
  const center = { x: 15 * G, y: 15 * G };

  it.each(['square', 'hex'] as const)(
    'beieinander, nahe der Gruppe, jeder für sich (%s)',
    (gridType) => {
      const party = [at(15, 15), at(16, 15)];
      const others = [at(15, 9)];
      for (const roll of [1, 7, 20]) {
        const spots = encounterSpots(
          scene({ gridType }),
          [1, 1, 1, 1, 2, 1],
          { party, others, center },
          (n) => Math.min(roll, n),
        );
        const all = [...party, ...others, ...spots];
        for (const [i, p] of all.entries())
          for (const q of all.slice(i + 1)) expect(cells(p, q)).toBeGreaterThan(0.8);
        for (const p of spots) {
          const near = Math.min(...party.map((q) => cells(p, q)));
          expect(near).toBeGreaterThanOrEqual(1.5);
          expect(near).toBeLessThanOrEqual(AMBUSH_CELLS + 4);
        }
      }
    },
  );

  it('bleibt im Raum der Gruppe', () => {
    // Raum: Spalten 0–9, Zeilen 0–9.
    const walls: SpotScene['walls'] = [
      [10 * G, 0, 10 * G, 10 * G],
      [0, 10 * G, 10 * G, 10 * G],
    ];
    const room = scene({ walls });
    const spots = encounterSpots(
      room,
      Array.from({ length: 12 }, () => 1),
      { party: [at(2, 2)], others: [], center },
      (n) => n,
    );
    for (const p of spots) {
      expect(p.x).toBeLessThan(10 * G);
      expect(p.y).toBeLessThan(10 * G);
    }
  });

  it('findet auch auf einer winzigen oder vollen Karte für jeden einen Platz auf der Karte', () => {
    const tiny = scene({ mapWidth: 3 * G, mapHeight: 3 * G });
    const spots = encounterSpots(
      tiny,
      Array.from({ length: 20 }, () => 1),
      { party: [at(1, 1)], others: [], center: { x: 75, y: 75 } },
      () => 1,
    );
    expect(spots).toHaveLength(20);
    expect(new Set(spots.map((p) => `${p.x},${p.y}`)).size).toBe(8);
    for (const p of spots) {
      expect(p.x).toBeGreaterThanOrEqual(0);
      expect(p.x).toBeLessThanOrEqual(3 * G);
    }
  });

  it('ohne Gruppe in der Mitte', () => {
    const [p] = encounterSpots(scene(), [1], { party: [], others: [], center }, () => 1);
    expect(cells(p!, center)).toBeLessThanOrEqual(1);
  });
});
