import { describe, expect, it } from 'vitest';
import {
  SRD_ENTRIES,
  compendiumDataSchema,
  crValue,
  entryToSheetItem,
  matchesQuery,
  monsterQuickRolls,
  monsterSize,
  parseDice,
  sheetItemSchema,
  srdEntry,
} from '../src';

describe('SRD-Kompendium', () => {
  it('alle Einträge sind gültig, eindeutig und würfelbar', () => {
    const ids = new Set(SRD_ENTRIES.map((e) => e.id));
    expect(ids.size).toBe(SRD_ENTRIES.length);
    for (const e of SRD_ENTRIES) {
      const { id: _i, source: _s, ...data } = e;
      expect(compendiumDataSchema.safeParse(data).success, e.id).toBe(true);
      if (e.roll) expect(() => parseDice(e.roll), e.id).not.toThrow();
      for (const q of e.monster ? monsterQuickRolls(e.monster) : [])
        expect(() => parseDice(q.expression), `${e.id} ${q.label}`).not.toThrow();
      if (e.kind !== 'monster')
        expect(sheetItemSchema.safeParse(entryToSheetItem(e)).success, e.id).toBe(true);
    }
  });

  it('sucht deutsch, englisch, ohne Umlaute und nach HG', () => {
    const goblin = srdEntry('srd-m-goblin')!;
    expect(matchesQuery(goblin, 'gob')).toBe(true);
    expect(matchesQuery(srdEntry('srd-m-owlbear')!, 'owl')).toBe(true);
    expect(matchesQuery(srdEntry('srd-m-owlbear')!, 'eulenbar')).toBe(true);
    expect(matchesQuery(goblin, 'hg 1/4')).toBe(true);
    expect(matchesQuery(goblin, 'drache')).toBe(false);
  });

  it('liest Größe und HG', () => {
    expect(monsterSize('Großer Riese')).toBe(2);
    expect(monsterSize('Riesiger Riese')).toBe(3);
    expect(monsterSize('Kleiner Humanoide')).toBe(1);
    expect(crValue('1/4')).toBe(0.25);
    expect(crValue('10')).toBe(10);
  });
});
