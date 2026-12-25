import { describe, expect, it } from 'vitest';
import {
  DND_CLASS_KEYS,
  LANDS,
  LevelUpError,
  bareValues,
  buildCharacter2024,
  chooseLand,
  fightingStyles,
  growLand,
  hasTome,
  keepPrepared,
  landOpen,
  levelUpItems,
  orderValues,
  planLevelUp,
  prepareSpells,
  restSheet,
  srdEntry,
  tomeOpen,
  tomeOptions,
  tomeSpells,
  untrainedSkills,
  writeTome,
  type Character,
  type Chargen2024Choice,
  type Edition,
  type GainChoice,
  type LevelUpChoice,
  type SheetItem,
} from '../src';
import { classSpells } from '../src/spell-classes-2024';

type Values = Character['values'];
const sheet = (values: Values, items: SheetItem[] = [], edition: Edition = '2024') => ({
  templateId: 'dnd5e',
  values: { ...(edition === '2024' ? { rulesEdition: '2024' } : {}), ...values },
  items,
});
const plan = (
  values: Values,
  choice: LevelUpChoice = {},
  items: SheetItem[] = [],
  edition: Edition = '2024',
) => planLevelUp(sheet(values, items, edition), choice, 'de', edition);
const fail = (values: Values, gains: GainChoice) => {
  try {
    plan(values, { gains });
    return 'ok';
  } catch (err) {
    return err instanceof LevelUpError ? err.code : String(err);
  }
};
const spell = (key: string, more: Partial<SheetItem> = {}): SheetItem => ({
  ...{ kind: 'ability', name: srdEntry('s', key, '2024')!.name, qty: 1, note: '', roll: '' },
  ...{ uses: null, usesMax: null, level: srdEntry('s', key, '2024')!.level! },
  ...more,
});
const nameOf = (key: string) => srdEntry('s', key, '2024')!.name;

describe('Expertise und Fertigkeiten beim Aufstieg', () => {
  const bard = { class: 'Barde 1', prof: 2, cha: 16, dex: 14, performance: 5, stealth: 4 };

  it('Barde 2: nur geübte Fertigkeiten ohne Expertise, Übungsbonus doppelt', () => {
    const p = plan({ ...bard, persuasion: 7, skills: 'Fertigkeiten: Auftreten, Heimlichkeit' });
    expect(p.offer.expertise).toEqual({ count: 2, options: ['performance', 'stealth'] });
    const done = plan(
      { ...bard, skills: 'Rüstung: leichte\nFertigkeiten: Auftreten, Heimlichkeit' },
      { gains: { expertise: ['stealth'] } },
    );
    expect(done.values).toMatchObject({ stealth: 6 });
    expect(done.values['performance']).toBeUndefined();
    expect(done.values['skills']).toBe(
      'Rüstung: leichte\nFertigkeiten: Auftreten, Heimlichkeit (Expertise)',
    );
    expect(done.features).toContain('Expertise: Heimlichkeit');
  });

  it('lehnt Ungeübtes, Doppeltes und zu viel ab', () => {
    expect(fail(bard, { expertise: ['arcana'] })).toBe('levelUpChoice');
    expect(fail(bard, { expertise: ['stealth', 'stealth'] })).toBe('levelUpChoice');
    expect(fail({ ...bard, class: 'Barde 3' }, { expertise: ['stealth'] })).toBe('levelUpChoice');
    expect(fail(bard, { style: 'archery' })).toBe('levelUpChoice');
    expect(fail(bard, { option: 'thaumaturge' })).toBe('levelUpChoice');
  });

  it('Stufe 9: Expertise rechnet mit dem neuen Übungsbonus', () => {
    const p = plan(
      { ...bard, class: 'Barde 8', prof: 3, performance: 6, stealth: 5 },
      { gains: { expertise: ['stealth'] } },
    );
    expect(p.values).toMatchObject({ prof: 4, performance: 7, stealth: 10 });
  });

  it('Magier 2: nur gelehrte Fertigkeiten; Schurke als zweite Klasse; 2014 nach alter Tabelle', () => {
    const wizard = { class: 'Magier 1', prof: 2, int: 16, arcana: 5, dex: 10, stealth: 2 };
    expect(plan(wizard).offer.expertise).toEqual({ count: 1, options: ['arcana'] });
    const multi = plan(wizard, { cls: 'rogue' }).offer.expertise;
    expect(multi).toEqual({ count: 2, options: ['arcana', 'stealth'] });
    expect(plan(bard, {}, [], '2014').offer.expertise).toBeNull();
    const old = plan({ ...bard, class: 'Barde 2' }, {}, [], '2014').offer;
    expect(old.expertise?.count).toBe(2);
  });

  it('Barde des Wissens 2014: Expertise auch auf die gerade gelernte Fertigkeit', () => {
    const p = plan(
      { ...bard, class: 'Barde 2' },
      { sub: 'Schule des Wissens', gains: { skills: ['arcana'], expertise: ['arcana'] } },
      [],
      '2014',
    );
    expect(p.values['arcana']).toBe(4);
  });

  it('Klasse ohne Regeln: keine Wahl', () => {
    expect(fail({ class: 'Alchemist 2', wis: 16 }, { option: 'thaumaturge' })).toBe(
      'levelUpChoice',
    );
  });

  it('Urwissen und Barde des Wissens: neue Fertigkeiten', () => {
    const barb = plan({ class: 'Barbar 2', prof: 2, wis: 12 }, { gains: { skills: ['nature'] } });
    expect(barb.offer.skills).toMatchObject({ count: 1 });
    expect(barb.offer.skills?.options).not.toContain('arcana');
    expect(barb.values['nature']).toBe(2);
    const lore = plan({ ...bard, class: 'Barde 2' }, { sub: 'Schule des Wissens' });
    expect(lore.offer.skills?.count).toBe(3);
    expect(plan({ ...bard, class: 'Barde 2' }).offer.skills).toBeNull();
  });
});

describe('Kampfstil', () => {
  it('Paladin 2 wählt Stil oder zwei Klerikertricks', () => {
    const pal = { class: 'Paladin 1', cha: 14 };
    const p = plan(pal, { gains: { style: 'defense' } });
    expect(p.values['fightingStyle1']).toBe('defense');
    expect(p.features).toContain('Kampfstil: Verteidigung');
    const styleCantrips = ['guidance', 'sacred-flame'];
    const tricks = plan(pal, { gains: { styleCantrips } });
    expect(tricks.items.map((it) => it.name)).toEqual(
      expect.arrayContaining(styleCantrips.map(nameOf)),
    );
    expect(fail(pal, { styleCantrips: ['guidance'] })).toBe('levelUpChoice');
    expect(fail(pal, { styleCantrips, style: 'defense' })).toBe('levelUpChoice');
    expect(fail(pal, { styleCantrips: ['fire-bolt', 'light'] })).toBe('levelUpChoice');
    expect(plan(pal, {}, [], '2014').offer.style?.cantrips).toEqual([]);
  });

  it('Champion 7 bekommt den zweiten Stil, nicht den schon gewählten', () => {
    const p = plan(
      { class: 'Kämpfer (Champion) 6', fightingStyle1: 'archery' },
      { gains: { style: 'defense' } },
    );
    expect(p.offer.style?.styles).not.toContain('archery');
    expect(p.values['fightingStyle2']).toBe('defense');
  });

  it('Kampfstil-Talent statt Attributswerterhöhung: nur mit dem Merkmal, wirkt dauerhaft', () => {
    const f = { class: 'Kämpfer 3', fightingStyle1: 'archery' };
    const p = plan(f, { asi: { pick: 'fightingStyle', style: 'defense' } });
    expect(p.features).toContain('Kampfstil (Verteidigung)');
    expect(fightingStyles(sheet({ ...f, ...p.values }))).toEqual(['archery', 'defense']);
    const again = () => plan(f, { asi: { pick: 'fightingStyle', style: 'archery' } });
    expect(again).toThrow(LevelUpError);
    const mage = () =>
      plan({ class: 'Magier 3' }, { asi: { pick: 'fightingStyle', style: 'defense' } });
    expect(mage).toThrow(LevelUpError);
    expect(fightingStyles(sheet({ class: 'Magier 4', fightingStyleFeats: 'defense' }))).toEqual([]);
  });
});

describe('Stufe 20 und Rettungswürfe', () => {
  it('Barbar: ST und KO +4 bis 25, TP rückwirkend; 2014 bis 24', () => {
    const barb = {
      class: 'Barbar 19',
      prof: 6,
      str: 22,
      con: 18,
      hpMax: 200,
      hp: 190,
      saveCon: 10,
    };
    const p = plan(barb);
    expect(p.values).toMatchObject({ str: 25, con: 22, saveCon: 12, hpMax: 238, hp: 228 });
    expect(p.hpRetro).toBe(38);
    expect(p.conMod).toBe(6);
    expect(p.abilities.map((a) => [a.key, a.to])).toEqual([
      ['str', 25],
      ['con', 22],
    ]);
    expect(plan(barb, {}, [], '2014').values).toMatchObject({ str: 24, con: 22 });
    expect(plan({ ...barb, str: 26 }).values['str']).toBeUndefined();
  });

  it('Mönch: GE und WE nur 2024, alle Rettungswürfe ab 14', () => {
    const monk = { class: 'Mönch 19', prof: 6, dex: 20, wis: 16 };
    expect(plan(monk).values).toMatchObject({ dex: 24, wis: 20 });
    expect(plan(monk, {}, [], '2014').values['dex']).toBeUndefined();
    const saves = plan({ class: 'Mönch 13', prof: 5, int: 8, dex: 18, saveDex: 9 }).values;
    expect(saves).toMatchObject({ saveInt: 4, saveCon: 5 });
    expect(saves['saveDex']).toBeUndefined();
  });
});

describe('Ordnungen: Thaumaturg und Magier', () => {
  const cleric = { class: 'Kleriker 1', prof: 2, int: 12, wis: 16, religion: 3, arcana: 1 };
  const built = { ...cleric, ...orderValues(cleric, ['thaumaturge']) };

  it('WE-Modifikator (mindestens +1) steckt in den Fertigkeiten und lässt sich abziehen', () => {
    expect(built).toMatchObject({ religion: 6, arcana: 4, thaumaturgeBonus: 3 });
    expect(bareValues(built)).toEqual(cleric);
    expect(bareValues(bareValues(built))).toEqual(cleric);
    expect(orderValues({ int: 8, wis: 8 }, ['magician'])).toMatchObject({ nature: 0, arcana: 0 });
    // Der Bonus zählt nicht als Übung.
    expect(untrainedSkills(built, 2)).toContain('arcana');
    expect(untrainedSkills(built, 2)).not.toContain('religion');
  });

  it('wächst mit Übungsbonus und Weisheit, ohne Ungeübtes zu üben', () => {
    const p = plan({ ...built, class: 'Kleriker 4' });
    expect(p.values).toMatchObject({ prof: 3, religion: 7, arcana: 4 });
    const asi = plan({ ...built, class: 'Kleriker 3' }, { asi: { plus: ['wis', 'wis'] } });
    expect(asi.values).toMatchObject({ religion: 7, arcana: 5, thaumaturgeBonus: 4 });
  });

  it('Mehrfachklasse: Ordnung beim ersten Aufstieg, ein Zaubertrick mehr', () => {
    const start = { class: 'Kämpfer 1', prof: 2, int: 10, wis: 14 };
    const without = plan(start, { cls: 'druid' });
    expect(without.offer.option?.keys).toEqual(['magician', 'warden']);
    const p = plan(start, { cls: 'druid', gains: { option: 'magician' } });
    expect(p.spellPick!.cantrips).toBe(without.spellPick!.cantrips + 1);
    expect(p.values).toMatchObject({ nature: 2, arcana: 2, magicianBonus: 2 });
    expect(p.features.join('\n')).toMatch(/Urtümliche Ordnung: Magier – /);
    expect(plan(start, { cls: 'druid' }, [], '2014').offer.option).toBeNull();
  });
});

describe('Magische Entdeckungen', () => {
  const lore = { class: 'Barde (Schule des Wissens) 5', prof: 3 };
  it('Stufe 6: zwei Zauber aus fremden Listen, immer vorbereitet', () => {
    const p = plan(lore, { gains: { discoveries: ['fireball', 'guidance'] } });
    const [cantrip, ball] = [nameOf('guidance'), nameOf('fireball')].map((n) =>
      p.items.find((it) => it.name === n)!,
    );
    expect(ball).toMatchObject({ alwaysPrepared: true, lent: { by: 'discovery' } });
    expect(cantrip!.alwaysPrepared).toBeUndefined();
    expect(fail(lore, { discoveries: ['cone-of-cold'] })).toBe('levelUpChoice');
    expect(fail(lore, { discoveries: ['eldritch-blast'] })).toBe('levelUpChoice');
    expect(fail({ class: 'Barde 5' }, { discoveries: ['fireball'] })).toBe('levelUpChoice');
  });

  it('danach je Bardenstufe eine tauschen', () => {
    const items = [spell('fireball', { alwaysPrepared: true, lent: { by: 'discovery' } })];
    const values = { ...lore, class: 'Barde (Schule des Wissens) 6' };
    const swap = { out: nameOf('fireball'), in: 'polymorph' };
    const p = plan(values, { gains: { discoverySwap: swap } }, items);
    expect(p.offer.discovery).toBeNull();
    const after = levelUpItems(items, p).map((it) => it.name);
    expect(after).toEqual([nameOf('polymorph')]);
    expect(() =>
      plan(values, { gains: { discoverySwap: { ...swap, out: 'Schild' } } }, items),
    ).toThrow(LevelUpError);
  });
});

describe('Zirkelzauber des Landes', () => {
  const druid = (level: number, items: SheetItem[] = [], more: Values = {}) =>
    sheet({ class: `Druide (Zirkel des Landes) ${level}`, ...more }, items);

  it.each(['2014', '2024'] as const)('alle Zauber gibt es im Kompendium %s', (edition) => {
    for (const land of Object.values(LANDS[edition]))
      for (const [, keys] of land.spells)
        for (const k of keys) expect(srdEntry('s', k, edition), k).toBeDefined();
  });

  it('Land wechseln: Geliehenes geht, Eigenes bleibt', () => {
    const own = [spell('fog-cloud', { prepared: false }), spell('hold-person', { prepared: true })];
    const c = druid(5, own);
    const polar = chooseLand('2024', c, 'polar', 'de');
    expect(polar.items).toHaveLength(4);
    const always = polar.items.filter((it) => it.alwaysPrepared).map((it) => it.name);
    expect(always.toSorted()).toEqual(
      ['fog-cloud', 'hold-person', 'sleet-storm'].map(nameOf).toSorted(),
    );
    expect(landOpen('2024', polar.values)).toBe(false);
    const arid = chooseLand('2024', { ...c, ...polar }, 'arid', 'de').items;
    expect(arid.slice(0, 2)).toEqual(own);
    expect(arid.map((it) => it.name)).toContain(nameOf('fireball'));
    expect(arid.map((it) => it.name)).not.toContain(nameOf('ray-of-frost'));
  });

  it('erst ab Stufe 3 und nur im Zirkel des Landes', () => {
    expect(() => chooseLand('2024', druid(2), 'polar', 'de')).toThrow();
    expect(() => chooseLand('2024', sheet({ class: 'Druide 5' }), 'polar', 'de')).toThrow();
    expect(() => chooseLand('2024', druid(5), 'coast', 'de')).toThrow();
  });

  it('Aufstieg bringt die Zauber der neuen Stufe', () => {
    const c = druid(4);
    const arid = { ...c, ...chooseLand('2024', c, 'arid', 'de') };
    const p = planLevelUp(arid, {}, 'de', '2024');
    expect(p.items).toContainEqual(expect.objectContaining({ lent: { by: 'land' }, level: 3 }));
    expect(p.spellOptions.map((e) => e.name)).not.toContain(nameOf('fireball'));
    const had = { ...arid, values: { ...arid.values, class: 'Druide (Zirkel des Landes) 7' } };
    const grown = growLand('2024', { ...had, items: [...had.items, spell('blight')] }, 'de');
    expect(grown.find((it) => it.name === nameOf('blight'))).toMatchObject({
      alwaysPrepared: true,
      lent: { by: 'land', had: false },
    });
  });

  it('lange Rast öffnet die Wahl nur 2024, die kurze nie', () => {
    const c = druid(3, [], { circleLand: 'arid', circleLandOpen: false });
    expect(landOpen('2024', restSheet('2024', c, 'long').values)).toBe(true);
    expect(landOpen('2024', restSheet('2024', c, 'short').values)).toBe(false);
    const old = druid(3, [], { circleLand: 'coast', circleLandOpen: false });
    expect(landOpen('2014', restSheet('2014', old, 'long').values)).toBe(false);
  });

  it('Spieler können die Herkunft eines Zaubers nicht ändern', () => {
    const c = druid(3);
    const { items } = chooseLand('2024', c, 'arid', 'de');
    const sent = items.map(({ lent: _lent, ...it }) => it);
    expect(keepPrepared(items, sent)).toEqual(items);
    const forged = [spell('fly', { lent: { by: 'land' } })];
    expect(keepPrepared([], forged)[0]!.lent).toBeUndefined();
    // Gleichnamiger Gegenstand erbt die Herkunft nicht, sonst ginge er beim Wechsel verloren.
    const gear = { ...spell('light'), kind: 'item' as const, name: items[0]!.name, level: 0 };
    expect(keepPrepared(items, [...items, gear]).at(-1)!.lent).toBeUndefined();
  });

  it('nach neuer Vorbereitung kommt ein Zauber unvorbereitet zurück', () => {
    const c = druid(3, [spell('fog-cloud', { prepared: true })]);
    const polar = { ...c, ...chooseLand('2024', c, 'polar', 'de') };
    const ready = { ...polar, ...prepareSpells('2024', polar, []) };
    const { items } = chooseLand('2024', ready, 'arid', 'de');
    expect(items.find((it) => it.name === nameOf('fog-cloud'))!.prepared).toBe(false);
  });
});

describe('Pakt des Buches', () => {
  const warlock = sheet({ class: 'Hexenmeister 1', features: 'Anrufung: Pakt des Buches – Buch' });
  const pick = {
    cantrips: ['guidance', 'light', 'mending'],
    rituals: ['detect-magic', 'identify'],
  };

  it('drei Zaubertricks und zwei Rituale aus allen Listen, ohne schon Vorhandenes', () => {
    const { cantrips, rituals } = tomeOptions('2024', { items: [spell('light')] });
    expect(cantrips.map((e) => e.name)).not.toContain(nameOf('light'));
    expect(rituals).toHaveLength(11);
    const all = new Set(DND_CLASS_KEYS.flatMap((k) => classSpells('2024', k)));
    expect(rituals.every((e) => all.has(e.id.replace(/^srd(24)?-s-/, '')))).toBe(true);
    const first = writeTome('2024', warlock, pick, 'de');
    expect(first.items).toHaveLength(5);
    expect(first.items.filter((it) => it.alwaysPrepared)).toHaveLength(2);
    const again = { ...warlock, ...first };
    expect(tomeSpells('2024', again).toSorted()).toEqual(
      [...pick.cantrips, ...pick.rituals].toSorted(),
    );
    const next = writeTome('2024', again, { ...pick, rituals: ['alarm', 'identify'] }, 'de');
    expect(next.items.map((it) => it.name)).not.toContain(nameOf('detect-magic'));
  });

  it('Zirkelzauber, der im Buch stand, bleibt nach dem Umschreiben', () => {
    const cls = 'Druide (Zirkel des Landes) 3, Hexenmeister 1';
    const c = { ...warlock, values: { ...warlock.values, class: cls } };
    const fire = { ...pick, cantrips: ['fire-bolt', 'light', 'mending'] };
    const book = { ...c, ...writeTome('2024', c, fire, 'de') };
    const both = { ...book, ...chooseLand('2024', book, 'arid', 'de') };
    const { items } = writeTome('2024', both, pick, 'de');
    expect(items.find((it) => it.name === nameOf('fire-bolt'))!.lent).toEqual({ by: 'land' });
  });

  it('prüft Pakt, Grad und Anzahl; jede Rast öffnet das Buch', () => {
    expect(hasTome(sheet({ class: 'Hexenmeister 1' }))).toBe(false);
    expect(hasTome(sheet({ class: 'Magier 1', features: 'Pakt des Buches' }))).toBe(false);
    const bad = (p: typeof pick) => () => writeTome('2024', warlock, p, 'de');
    expect(bad({ ...pick, rituals: ['magic-missile'] })).toThrow();
    expect(bad({ ...pick, cantrips: [...pick.cantrips, 'fire-bolt'] })).toThrow();
    expect(bad({ ...pick, cantrips: ['light', 'light'] })).toThrow();
    expect(() => writeTome('2014', warlock, pick, 'de')).toThrow();
    const c = { ...warlock, ...writeTome('2024', warlock, pick, 'de') };
    expect(tomeOpen(c.values)).toBe(false);
    expect(tomeOpen(restSheet('2024', c, 'short').values)).toBe(true);
  });
});

describe('Erstellung 2024 und Hügelzwerg 2014', () => {
  const cleric: Chargen2024Choice = {
    ...{ species: 'dwarf', cls: 'cleric', background: 'custom', backgroundPack: 0, pack: 0 },
    backgroundSkills: ['insight', 'history'],
    backgroundFeat: { pick: 'skilled', skills: ['arcana', 'stealth', 'nature'] },
    ...{ boost: ['wis', 'wis', 'con'], method: 'standard' },
    scores: { str: 14, dex: 10, con: 13, int: 8, wis: 15, cha: 12 },
    skills: ['medicine', 'religion'],
    ...{ languages: ['elvish', 'giant'], option: 'thaumaturge', masteries: [] },
    cantrips: ['guidance', 'light', 'sacred-flame', 'spare-the-dying'],
    spells: ['bless', 'cure-wounds', 'healing-word', 'guiding-bolt'],
  };
  it('Thaumaturg ist eingerechnet, auch auf „Begabt“', () => {
    const { values } = buildCharacter2024(cleric);
    // IN 8, WE 17: −1 + 2 (Übung) + 3.
    expect(values).toMatchObject({ arcana: 4, religion: 4, nature: 1, thaumaturgeBonus: 3 });
  });

  it('Hügelzwerg bekommt je Stufe 1 TP mehr, andere Völker nicht', () => {
    const at = (species: string) => plan({ class: 'Kämpfer 1', species }, {}, [], '2014').hpBonus;
    expect([at('Hügelzwerg'), at('Hill Dwarf'), at('Mensch'), at('')]).toEqual([1, 1, 0, 0]);
  });
});
