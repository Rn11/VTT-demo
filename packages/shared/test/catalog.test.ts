import { describe, expect, it } from 'vitest';
import {
  BUILTIN_ENTRIES,
  LOOT_NOTE_MAX,
  catalogItem,
  entryToSheetItem,
  lootFromText,
  lootWithStats,
  type CompendiumEntry,
} from '../src';

const custom = {
  ...BUILTIN_ENTRIES.find((e) => e.name === 'Heiltrank')!,
  id: 'eigen',
  source: 'custom',
  text: 'Schmeckt nach Minze.',
} as CompendiumEntry;

describe('catalogItem', () => {
  it('findet Gegenstände auf Deutsch und Englisch, egal wie geschrieben', () => {
    const de = catalogItem('zauberstab der feuerbälle')!;
    expect(de).toMatchObject({ name: 'Zauberstab der Feuerbälle', uses: 7, usesMax: 7 });
    expect(de.magic?.attune).toBe(true);
    expect(de.save).toMatchObject({ ability: 'dex', dc: 15, half: true });
    expect(catalogItem('Wand of Fireballs', { lang: 'en' })?.name).toBe('Wand of Fireballs');
    expect(catalogItem('Rostiger Nagel')).toBeNull();
    expect(catalogItem('  ')).toBeNull();
  });

  it('nimmt eigene Einträge zuerst und bleibt beim System des Abenteuers', () => {
    expect(catalogItem('Heiltrank', { custom: [custom] })?.note).toContain('Minze');
    expect(catalogItem('Zauberstab der Feuerbälle', { system: 'shadowdark' })).toBeNull();
  });

  it('leitet Waffen und Rüstungen mit Bonus ab', () => {
    const sword = catalogItem('Langschwert +1')!;
    expect(sword).toMatchObject({ name: 'Langschwert +1', roll: '1d8', magic: { bonus: 1 } });
    expect(sword.weapon).toBe('str');
    expect(sword.note).toContain('ungewöhnlich. +1 auf Angriffs- und Schadenswürfe.');
    const plate = catalogItem('Plate +2', { lang: 'en' })!;
    expect(plate.armor).toMatchObject({ category: 'heavy', base: 20 });
    expect(plate.note).toContain('very rare. +2 to AC');
    expect(catalogItem('Fackel +1')).toBeNull();
    expect(catalogItem('Flammenzunge +1')).toBeNull();
  });

  it('macht aus einem Zauber eine Schriftrolle mit festem SG', () => {
    const de = catalogItem('Schriftrolle: Feuerball')!;
    expect(de).toMatchObject({ kind: 'item', name: 'Schriftrolle: Feuerball', roll: '' });
    expect(de.spells).toHaveLength(1);
    expect(de.spells![0]).toMatchObject({ name: 'Feuerball', roll: '8d6', level: 3, dc: 15 });
    expect(de.spells![0]!.save).toEqual({ ability: 'dex', half: true });
    expect(de.level).toBeUndefined();
    const en = catalogItem('Scroll: Fireball', { lang: 'en' })!;
    expect(en.name).toBe('Scroll: Fireball');
    expect(en.spells![0]).toMatchObject({ name: 'Fireball', dc: 15 });
    expect(catalogItem('Schriftrolle: Unfug')).toBeNull();
  });
});

describe('lootWithStats', () => {
  it('ergänzt Werte und behält Anzahl, Münzen und Notiz der Tabelle', () => {
    const { coins, items } = lootWithStats(
      lootFromText('20 GM; 2× Dolch (schartig); Öl (Flasche); Wappenrock (fremdes Haus)'),
      {},
    );
    expect(coins).toBe(20);
    expect(items[0]).toMatchObject({ name: 'Dolch', qty: 2, stats: { roll: '1d4' } });
    expect(items[0]!.note).toMatch(/Nahkampfwaffe.* – schartig$/);
    expect(items[1]!.name).toBe('Öl (Flasche)');
    expect(items[2]).toEqual({ name: 'Wappenrock', qty: 1, note: 'fremdes Haus' });
  });

  it('lässt vorhandene Werte stehen', () => {
    const row = { name: 'Dolch', qty: 1, note: 'eigen', stats: { roll: '9d9' } };
    expect(lootWithStats({ items: [row] }, {}).items).toEqual([row]);
  });

  it('kürzt keinen eingebauten Gegenstand', () => {
    for (const e of BUILTIN_ENTRIES.filter((x) => x.kind === 'item'))
      expect(entryToSheetItem(e).note.length, e.name).toBeLessThanOrEqual(LOOT_NOTE_MAX);
  });
});
