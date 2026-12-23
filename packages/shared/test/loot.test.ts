import { describe, expect, it } from 'vitest';
import {
  LOOT_NOTE_MAX,
  clientMessage,
  addLoot,
  lootFromSheet,
  newLootInput,
  playerLoot,
  type LootPile,
  type SheetItem,
} from '../src';

const item = (patch: Partial<SheetItem>): SheetItem => ({
  kind: 'item',
  name: 'Dolch',
  qty: 1,
  note: '',
  roll: '',
  uses: null,
  usesMax: null,
  ...patch,
});

describe('Beute', () => {
  it('Spieler: verborgene fehlt, verschlossene ohne Inhalt, offene ganz', () => {
    const base: LootPile = {
      ...newLootInput(1, 2),
      id: 'a',
      title: 'Truhe',
      coins: 7,
      items: [{ id: 'i', name: 'Dolch', qty: 1, note: 'vergiftet' }],
      rev: 3,
    };
    const seen = playerLoot([
      base,
      { ...base, id: 'b', state: 'closed' },
      { ...base, id: 'c', state: 'open' },
    ]);
    expect(seen.map((p) => p.id)).toEqual(['b', 'c']);
    expect(seen[0]).toMatchObject({ title: 'Truhe', coins: 0, items: [], rev: 0 });
    expect(seen[1]).toMatchObject({ coins: 7, items: [{ name: 'Dolch' }] });
  });

  it('andere Notiz ergibt eine eigene Zeile, gleiche oder leere stapelt', () => {
    const have = [item({ name: 'Trank', note: 'heilt' })];
    const qtys = (note: string) =>
      addLoot(have, { name: 'trank', qty: 1, note }).map((i) => [i.note, i.qty]);
    expect(qtys('heilt')).toEqual([['heilt', 2]]);
    expect(qtys('')).toEqual([['heilt', 2]]);
    expect(qtys('verflucht')).toEqual([
      ['heilt', 1],
      ['verflucht', 1],
    ]);
  });

  it('NSC-Bogen: Münzen und Gegenstände, keine Fähigkeiten', () => {
    const c = {
      templateId: 'dnd5e',
      values: { gold: '12' },
      items: [
        item({ qty: 2, note: 'x'.repeat(LOOT_NOTE_MAX + 100) }),
        item({ kind: 'ability', name: 'Feuerball' }),
        item({ name: ' ' }),
      ],
    };
    const loot = lootFromSheet(c);
    expect(loot.coins).toBe(12);
    expect(loot.items.map((i) => [i.name, i.qty, i.note.length])).toEqual([
      ['Dolch', 2, LOOT_NOTE_MAX],
    ]);
    const msg = {
      type: 'loot.save',
      sceneId: 's',
      pile: { ...newLootInput(0, 0), ...loot },
    };
    expect(clientMessage.safeParse(msg).success).toBe(true);
    expect(lootFromSheet({ ...c, templateId: 'coc7' }).coins).toBe(0);
  });
});
