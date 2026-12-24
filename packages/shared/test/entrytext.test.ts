import { describe, expect, it } from 'vitest';
import {
  compendiumDataSchema,
  entryToSheetItem,
  parseItemText,
  parseSpellText,
  spellRoll,
  type EntryTextResult,
} from '../src';

/* Alle Texte sind selbst geschrieben, nur ihr Aufbau folgt dem der Bücher. */

const SPELL_EN = `EMBER LASH
2nd-level evocation (ritual)
Casting Time: 1 action
Range: 60 feet
Components: V, S, M (a braided cord
soaked in lamp oil)
Duration: Concentration, up to 1 minute
A whip of embers strikes one creature you can see. The tar-
get must make a Dexterity saving throw. It takes 3d6 fire damage on a
failed save, or half as much damage on a successful one.
At Higher Levels. When you cast this spell using a spell slot of 3rd level
or higher, the damage increases by 1d6 for each slot level above 2nd.`;

const SPELL_2024 = `Tidal Mending
Level 1 Abjuration (Cleric, Druid)
Casting Time: Bonus Action
Range: Touch
Components: V, S
Duration: Instantaneous

A creature you touch regains a number of Hit Points equal to 2d8 plus your spellcasting ability modifier.

Using a Higher-Level Spell Slot. The healing increases by 2d8 for each spell slot level above 1.`;

const SPELL_DE = `Glutpeitsche
Hervorrufung 2. Grades
Zeitaufwand: 1 Aktion
Reichweite: 18 m
Komponenten: V, G, M (eine Schnur)
Wirkungsdauer: Konzentration, bis zu 1 Minute
Das Ziel muss einen Geschicklichkeitsrettungswurf ablegen. Bei einem Misserfolg erleidet es
3W6 Feuerschaden, bei einem Erfolg die Hälfte.
Auf höheren Graden. Der Schaden steigt um 1W6 für jeden Grad über dem 2.`;

const save = (r: EntryTextResult | null) => {
  expect(compendiumDataSchema.safeParse(r!.entry).error).toBeUndefined();
  return entryToSheetItem({ ...r!.entry, id: 'x', source: 'custom' });
};

describe('Zauber aus Text', () => {
  it('liest den Aufbau von 2014 aus einem PDF', () => {
    const r = parseSpellText(SPELL_EN)!;
    expect(r).toMatchObject({ missing: [], unknown: [] });
    expect(r.entry).toMatchObject({
      name: 'Ember Lash',
      kind: 'spell',
      level: 2,
      meta: '2nd level · Evocation · ritual, 60 feet, concentration, 1 minute',
      roll: '3d6',
      scale: '1d6',
    });
    expect(r.entry.text).toContain('The target must make');
    expect(r.entry.text).toContain('Components: V, S, M (a braided cord soaked in lamp oil)');
    expect(save(r)).toMatchObject({
      level: 2,
      concentration: true,
      damageType: 'fire',
      save: { ability: 'dex', half: true },
    });
  });

  it('liest den Aufbau von 2024; Heilung nimmt den Zaubermodifikator mit', () => {
    const r = parseSpellText(SPELL_2024)!;
    expect(r.entry).toMatchObject({
      level: 1,
      meta: '1st level · Abjuration · bonus action, touch',
      roll: '2d8',
      scale: '2d8',
    });
    expect(r.entry.text).toContain('Classes: Cleric, Druid');
    const it = save(r);
    expect(it.save).toBeUndefined();
    expect(spellRoll({ values: { wis: 16, spellAbility: 'wis' } }, it, 2)).toMatch(/^4d8/);
    expect(spellRoll({ values: { wis: 16 } }, it)).toContain('+3');
  });

  it('liest deutsche Texte', () => {
    const r = parseSpellText(SPELL_DE)!;
    expect(r.entry).toMatchObject({
      name: 'Glutpeitsche',
      level: 2,
      meta: 'Grad 2 · Hervorrufung · 18 m, Konzentration, 1 Minute',
      roll: '3d6',
      scale: '1d6',
    });
    expect(save(r)).toMatchObject({
      concentration: true,
      damageType: 'fire',
      save: { ability: 'dex', half: true },
    });
  });

  it('Zaubertrick, Reaktion mit Auslöser und Angaben in einer Zeile', () => {
    const trick = parseSpellText(`Funkenstich
Zaubertrick der Hervorrufung
Zeitaufwand: 1 Aktion Reichweite: 36 m Komponenten: V, G Wirkungsdauer: Unmittelbar
Mache einen Fernkampf-Zauberangriff. Bei einem Treffer erleidet das Ziel 1W8 Blitzschaden.
Der Schaden steigt um 1W8, wenn du die 5. Stufe (2W8) erreichst.`)!;
    expect(trick.entry).toMatchObject({
      level: 0,
      meta: 'Zaubertrick · Hervorrufung · 36 m',
      roll: '1d8',
      scale: '1d8',
    });
    const ward = parseSpellText(`Sudden Ward
1st-level abjuration
Casting Time: 1 reaction, which you take when a
stone is thrown at you
Range: Self
Components: S
Duration: 1 round
The stone misses.`)!;
    expect(ward.entry.meta).toBe('1st level · Abjuration · reaction, self, 1 round');
    expect(ward.entry.text).toContain('when a stone is thrown at you');
    expect(ward.entry).toMatchObject({ roll: '' });
    expect(ward.entry.scale).toBeUndefined();
  });

  it('Würfel je zwei Grade und Würfel nur im Abschnitt für höhere Grade zählen nicht', () => {
    const r = parseSpellText(`Slow Burn
3rd-level necromancy
Casting Time: 1 action
Range: 30 feet
Components: V
Duration: 1d4 rounds
The target feels cold.
At Higher Levels. It also takes 2d6 cold damage, and the damage increases by 1d6 for every two slot levels above 3rd.`)!;
    expect(r.entry.roll).toBe('');
    expect(r.entry.scale).toBeUndefined();
  });

  it('Shadowdark: Stufe, Klasse, Reichweite, Dauer', () => {
    const r = parseSpellText(`GRAVE FROST
Tier 2, wizard
Duration: Focus
Range: Near
One creature takes 2d6 damage and shivers.`)!;
    expect(r.entry).toMatchObject({
      name: 'Grave Frost',
      system: 'shadowdark',
      level: 2,
      meta: 'Tier 2 · Wizard · near · focus',
      roll: '2d6',
    });
  });

  it('kurzer deutscher Text ohne Artikel bleibt deutsch', () => {
    const r = parseSpellText(`Moorsinn
1. Grad, Erkenntniszauber (Ritual)
Zeitaufwand: 1 Aktion
Reichweite: Selbst
Komponenten: V, G
Wirkungsdauer: Konzentration, bis zu 10 Minuten
Du spürst Wasser in 9 m Umkreis.`)!;
    expect(r.entry.meta).toBe(
      'Grad 1 · Erkenntnismagie · Ritual, Selbst, Konzentration, 10 Minuten',
    );
  });

  it('nennt Fehlendes und erkennt Fremdes nicht als Zauber', () => {
    const r = parseSpellText('Evocation cantrip\nIt glows.')!;
    expect(r.missing).toEqual(['name', 'range', 'duration']);
    expect(parseSpellText('Nur eine Geschichte über Hervorrufung.')).toBeNull();
    expect(parseSpellText('')).toBeNull();
  });

  it('überlange Texte bleiben speicherbar, der Rest wird genannt', () => {
    const r = parseSpellText(`${SPELL_EN}\n\n${'Asche. '.repeat(1500)}`)!;
    save(r);
    expect(r.unknown[0]).toContain('Asche.');
  });
});

describe('Gegenstand aus Text', () => {
  it('Waffe: Grundwerte aus dem Kompendium, Bonus und Einstimmung aus dem Text', () => {
    const r = parseItemText(`Duskfang
Weapon (rapier), rare (requires attunement by a rogue)
You gain a +1 bonus to attack and damage rolls made with this magic weapon. It has 3 charges.`)!;
    expect(r.entry).toMatchObject({ name: 'Duskfang', kind: 'item', roll: '1d8', uses: 3 });
    expect(r.entry.meta).toContain('rare (attunement by a rogue)');
    expect(save(r)).toMatchObject({
      weapon: 'finesse',
      damageType: 'piercing',
      magic: { attune: true, bonus: 1 },
    });
  });

  it('Rüstung und Schild tragen den Bonus in der RK', () => {
    const plate = parseItemText(`Aschepanzer
Rüstung (Plattenpanzer), sehr selten (erfordert Einstimmung)
Du erhältst einen Bonus von +2 auf deine Rüstungsklasse, solange du ihn trägst.`)!;
    expect(plate.entry.meta).toBe('Schwere Rüstung · RK 20, ST 15 · sehr selten (Einstimmung)');
    const it = save(plate);
    expect(it.armor).toMatchObject({ category: 'heavy', base: 20 });
    expect(it.magic).toEqual({ attune: true });
    const shield = parseItemText(`Tide Wall
Armor (shield), uncommon
You have a +1 bonus to AC while holding it.`)!;
    expect(save(shield).armor).toEqual({ category: 'shield', base: 3 });
  });

  it('Trank, Ring mit RK und Rettung, Stab mit Rettungswurf', () => {
    const potion = parseItemText(`Moortrank
Trank, ungewöhnlich
Wer ihn trinkt, erhält 3W4 + 3 Trefferpunkte zurück.`)!;
    expect(potion.entry).toMatchObject({ meta: 'Trank · ungewöhnlich', roll: '3d4+3' });
    const ring = parseItemText(`Ring of the Heron
Ring, rare (requires attunement)
You gain a +1 bonus to AC and saving throws while wearing this ring.`)!;
    expect(ring.entry.name).toBe('Ring of the Heron');
    expect(save(ring).magic).toEqual({ attune: true, ac: 1, saves: 1 });
    const wand = parseItemText(`Wand of Hail
Wand, rare
This wand has 7 charges. Each creature nearby must make a DC 15 Dexterity saving throw, taking 4d6 cold damage on a failed save, or half as much on a success.`)!;
    expect(wand.entry).toMatchObject({ uses: 7, roll: '4d6' });
    expect(save(wand)).toMatchObject({ save: { ability: 'dex', half: true, dc: 15 } });
  });

  it.each([
    ['Wand, rare', 'It has 7 charges. The wand regains 1d6 + 1 expended charges daily at dawn.'],
    ['Stab, selten', 'Er hat 7 Ladungen und erhält täglich 1W6 + 1 verbrauchte Ladungen zurück.'],
  ])('Aufladen ist kein Wurf (%s)', (kind, text) => {
    expect(parseItemText(`Moorstab\n${kind}\n${text}`)!.entry).toMatchObject({ roll: '', uses: 7 });
  });

  it('gesetzte Attribute zählen, Bedingungen nicht', () => {
    const belt = (text: string) =>
      save(parseItemText(`Belt\nWondrous item, rare (requires attunement)\n${text}`)).magic;
    expect(belt('Your Strength score is 21 while you wear it.')?.set).toEqual({
      ability: 'str',
      value: 21,
    });
    expect(belt('Beasts whose Intelligence is 3 or lower obey you.')?.set).toBeUndefined();
  });

  it('Kennzeile über zwei Zeilen; ohne Kennzeile kein Gegenstand', () => {
    const r = parseItemText(`Mantel der Krähe
Wundersamer Gegenstand, selten (erfordert
Einstimmung durch einen Barden)
Du hörst die Krähen flüstern.`)!;
    expect(r.entry.meta).toBe('Wundersamer Gegenstand · selten (Einstimmung: Barden)');
    expect(parseItemText('Ringelnatter\nEine Schlange, sehr selten zu sehen.')).toBeNull();
    expect(parseItemText('Waffen sind hier verboten.')).toBeNull();
  });

  it('bleibt bei bösartigen Eingaben schnell', () => {
    const start = Date.now();
    for (const s of ['(', 'Weapon (', 'steigt ', '1d6 ', 'Range: ', 'heilt 1', ', selten ('])
      for (const parse of [parseItemText, parseSpellText])
        parse(`X\nWeapon, rare\n1st-level evocation\n${s.repeat(30_000 / s.length)}`);
    expect(Date.now() - start).toBeLessThan(3000);
  });
});
