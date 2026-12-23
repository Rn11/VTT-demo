import { describe, expect, it } from 'vitest';
import {
  BUILTIN_ENTRIES,
  adventureSystem,
  SHEET_TEMPLATES,
  creatureQuickRolls,
  localizeEntry,
  SRD_ENTRIES,
  compendiumDataSchema,
  crValue,
  entryToSheetItem,
  matchesQuery,
  monsterQuickRolls,
  monsterSize,
  parseDice,
  sheetItemSchema,
  builtinEntry as srdEntry,
} from '../src';

describe('SRD-Kompendium', () => {
  it('alle Einträge sind gültig, eindeutig und würfelbar', () => {
    const ids = new Set(BUILTIN_ENTRIES.map((e) => e.id));
    expect(ids.size).toBe(BUILTIN_ENTRIES.length);
    expect(BUILTIN_ENTRIES.length).toBeGreaterThan(SRD_ENTRIES.length);
    for (const e of BUILTIN_ENTRIES) {
      const { id: _i, source: _s, ...data } = e;
      expect(compendiumDataSchema.safeParse(data).success, e.id).toBe(true);
      if (e.roll) expect(() => parseDice(e.roll), e.id).not.toThrow();
      const rolls = e.monster
        ? monsterQuickRolls(e.monster)
        : e.creature
          ? creatureQuickRolls(e.system, e.creature)
          : [];
      for (const q of rolls)
        expect(() => parseDice(q.expression), `${e.id} ${q.label}`).not.toThrow();
      if (e.kind !== 'monster')
        expect(sheetItemSchema.safeParse(entryToSheetItem(e)).success, e.id).toBe(true);
    }
  });

  it('hat für jeden eingebauten Eintrag englische Texte', () => {
    for (const e of BUILTIN_ENTRIES) {
      const en = localizeEntry(e, 'en');
      expect(en, e.id).not.toBe(e);
      if (e.text) expect(en.text, e.id).not.toBe(e.text);
      e.monster?.actions.forEach((a, i) => expect(en.monster!.actions[i]!.hit).toBe(a.hit));
    }
    const goblin = localizeEntry(srdEntry('srd-m-goblin')!, 'en');
    expect(goblin.meta).toBe('Small humanoid · CR 1/4');
    expect(goblin.monster!.actions[0]!.name).toBe('Scimitar');
    expect(localizeEntry(srdEntry('srd-m-goblin')!, 'de').meta).toContain('HG');
  });

  it('Kreaturen anderer Systeme nutzen nur Felder ihrer Bogenvorlage', () => {
    const creatures = BUILTIN_ENTRIES.filter((e) => e.creature);
    for (const sys of ['coc7', 'deltagreen', 'shadowdark', 'morkborg'])
      expect(creatures.some((e) => e.system === sys)).toBe(true);
    for (const e of creatures) {
      const keys = new Set(
        SHEET_TEMPLATES.find((t) => t.id === e.system)!.sections.flatMap((s) =>
          s.fields.map((f) => f.key),
        ),
      );
      for (const k of Object.keys(e.creature!.values))
        expect(keys.has(k), `${e.id} ${k}`).toBe(true);
      expect(keys.has('gear'), e.id).toBe(true);
    }
    const ghoul = creatureQuickRolls('coc7', srdEntry('coc-m-ghoul')!.creature!);
    expect(ghoul[0]).toEqual({
      label: 'Klauen (40 %)',
      expression: 'd100',
      percent: { value: 40, melee: true },
    });
    const rat = creatureQuickRolls('shadowdark', srdEntry('sd-m-giant-rat')!.creature!);
    expect(rat[0]).toEqual({ label: 'Biss (+1)', expression: 'd20+1' });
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
    expect(monsterSize('Mittelgroßes Tier')).toBe(1);
    expect(monsterSize('Medium beast')).toBe(1);
    expect(monsterSize(srdEntry('srd-m-wolf')!.monster!.type)).toBe(1);
    expect(crValue('1/4')).toBe(0.25);
    expect(crValue('10')).toBe(10);
  });
});

describe('Spielsystem des Abenteuers', () => {
  const ch = (templateId: string, ownerPlayerId: string | null = 'p') => ({
    templateId,
    ownerPlayerId,
  });

  it('nimmt die häufigste Vorlage der Spielercharaktere', () => {
    expect(adventureSystem([ch('shadowdark'), ch('dnd5e'), ch('dnd5e'), ch('free')])).toBe('dnd5e');
  });

  it('zählt SL-Bögen nur ohne passende Spielercharaktere', () => {
    expect(adventureSystem([ch('coc7'), ch('dnd5e', null), ch('dnd5e', null)])).toBe('coc7');
    expect(adventureSystem([ch('free'), ch('shadowdark', null)])).toBe('shadowdark');
  });

  it('liefert null ohne Kompendium-System, Mörk Borg zählt', () => {
    expect(adventureSystem([])).toBeNull();
    expect(adventureSystem([ch('free')])).toBeNull();
    expect(adventureSystem([ch('free'), ch('morkborg')])).toBe('morkborg');
  });
});
