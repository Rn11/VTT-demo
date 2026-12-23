import { describe, expect, it } from 'vitest';
import {
  catalogItem,
  isTableDice,
  lootFromText,
  LOOT_NOTE_MAX,
  MAX_ROW_LENGTH,
  MAX_TABLE_NAME,
  MAX_TABLE_ROWS,
  missingTables,
  partyItemSchema,
  rollOnTable,
  tableLayout,
} from '@vtt/shared';
import { READY_TABLES } from '../src/i18n/tables';
import { partsToAdd, withParts } from '../src/lib/readyTables';

const roller = (x: (typeof READY_TABLES)['de'][number]) => ({
  name: x.name,
  rows: [...x.rows],
  dice: x.dice ?? '',
  images: x.rows.map(() => null),
});

describe.each(['de', 'en'] as const)('Fertige Tabellen (%s)', (lang) => {
  const all = READY_TABLES[lang];

  it('halten die Grenzen ein und verweisen nur auf vorhandene Tabellen', () => {
    expect(new Set(all.map((x) => x.name.toLowerCase())).size).toBe(all.length);
    for (const x of all) {
      expect(x.name.length).toBeLessThanOrEqual(MAX_TABLE_NAME);
      expect(x.rows.length).toBeLessThanOrEqual(MAX_TABLE_ROWS);
      expect(new Set(x.rows).size, x.name).toBe(x.rows.length);
      expect(x.rows.every((r) => r.trim() === r && r && r.length <= MAX_ROW_LENGTH)).toBe(true);
      expect(isTableDice(x.dice ?? '')).toBe(true);
      expect(tableLayout(x.rows).issue, x.name).toBeNull();
      expect(missingTables(x.rows, all), x.name).toEqual([]);
    }
  });

  it('hat keinen verwaisten Baustein und löst jeden Verweis auf', () => {
    const reachable = new Set(
      all.filter((x) => x.group).flatMap((x) => withParts(x, all).map((p) => p.id)),
    );
    expect(all.filter((x) => !reachable.has(x.id))).toEqual([]);
    for (const x of all)
      for (let i = 0; i < x.rows.length; i++)
        expect(rollOnTable(roller(x), all.map(roller), () => 1, i).text).not.toMatch(/[[\]]/);
  });

  it('ergibt aus jeder Beutetabelle brauchbare Beute', () => {
    for (const x of all.filter((y) => y.group === 'loot'))
      for (let i = 0; i < x.rows.length; i++) {
        const { text } = rollOnTable(roller(x), all.map(roller), () => 1, i);
        const { coins, items } = lootFromText(text);
        for (const it of items) {
          expect(partyItemSchema.safeParse(it).success).toBe(true);
          expect(it.name.replace(/ \+[1-3]$/, '')).not.toMatch(/\d|\(/);
          expect(it.note.length).toBeLessThanOrEqual(LOOT_NOTE_MAX);
        }
        // Magisches steht im Kompendium und bringt Werte mit.
        if (/magic|scrolls/.test(x.id))
          for (const it of items)
            expect(catalogItem(it.name, { lang })?.name, it.name).toBe(it.name);
        expect(coins + items.length > 0 || text === '–', text).toBe(true);
      }
  });
});

it('Deutsch und Englisch haben dieselben Tabellen', () => {
  const shape = (l: 'de' | 'en') =>
    READY_TABLES[l].map(({ id, group, dice, once, rows }) => [id, group, dice, once, rows.length]);
  expect(shape('en')).toEqual(shape('de'));
});

it('ergänzt nur, was dem Abenteuer fehlt', () => {
  const all = READY_TABLES.de;
  const npc = all.find((x) => x.id === 'npc')!;
  const added = partsToAdd(npc, all, [{ name: 'vornamen' }]).map((x) => x.name);
  expect(added).toContain('NSC');
  expect(added).toContain('NSC: Geheimnis');
  expect(added).not.toContain('Vornamen');
});
