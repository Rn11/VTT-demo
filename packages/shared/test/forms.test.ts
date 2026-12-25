import { describe, expect, it } from 'vitest';
import {
  builtinEntry,
  endForm,
  formModes,
  mayTakeForm,
  takeForm,
  wildShapeCr,
  type SheetItem,
} from '../src/index';

const wolf = builtinEntry('srd-m-wolf')!;
const item = (
  kind: SheetItem['kind'],
  name: string,
  extra: Partial<SheetItem> = {},
): SheetItem => ({
  kind,
  name,
  qty: 1,
  note: '',
  roll: '',
  uses: null,
  usesMax: null,
  ...extra,
});

const druid = {
  templateId: 'dnd5e',
  values: {
    class: 'Druide 4',
    str: 8,
    dex: 10,
    con: 14,
    wis: 18,
    ac: 16,
    acAuto: true,
    hp: 27,
    hpMax: 30,
    saveWis: 6,
    acrobatics: 2,
    slot1: 3,
    features: 'Druidisch',
  } as Record<string, string | number | boolean>,
  quickRolls: [{ label: 'Stab', expression: 'd20+1' }],
  items: [
    item('ability', 'Heilendes Wort', { level: 1 }),
    item('ability', 'Tiergestalt', { uses: 2, usesMax: 2 }),
    item('item', 'Kampfstab', { roll: 'd6', weapon: 'str' }),
  ],
};

describe('Erlaubte Gestalten', () => {
  it('Tiergestalt nach Druidenstufe, Mondzirkel stärker, andere Klassen nie', () => {
    expect(wildShapeCr({ class: 'Druide 1' })).toBe(0);
    expect(wildShapeCr({ class: 'Druide 2' })).toBe(0.25);
    expect(wildShapeCr({ class: 'Druide 4 / Kämpfer 9' })).toBe(0.5);
    expect(wildShapeCr({ class: 'Druid 8' })).toBe(1);
    expect(wildShapeCr({ class: 'Druide (Zirkel des Mondes) 6' })).toBe(2);
    expect(wildShapeCr({ class: 'Kämpfer 9' })).toBe(0);
  });

  it('Spieler: nur Tiere im Rahmen, Fliegen erst ab Stufe 8', () => {
    const owl = builtinEntry('srd-m-owl')!;
    expect(mayTakeForm('2014', druid, wolf, 'wild')).toBe(true);
    expect(mayTakeForm('2014', druid, owl, 'wild')).toBe(false);
    expect(mayTakeForm('2014', { ...druid, values: { class: 'Druide 8' } }, owl, 'wild')).toBe(
      true,
    );
    expect(mayTakeForm('2014', druid, builtinEntry('srd-m-goblin')!, 'wild')).toBe(false);
    expect(mayTakeForm('2014', druid, builtinEntry('srd-m-brown-bear')!, 'wild')).toBe(false);
    expect(mayTakeForm('2014', druid, { ...wolf, source: 'custom' }, 'wild')).toBe(false);
  });

  it('Verwandlung nur mit dem Zauber im Bogen, HG bis Stufe', () => {
    const mage = {
      templateId: 'dnd5e',
      values: { class: 'Magier 7' },
      items: [item('ability', 'Verwandlung', { level: 4 })],
    };
    expect(formModes(druid)).toEqual(['wild']);
    expect(formModes(mage)).toEqual(['polymorph']);
    expect(formModes({ ...mage, templateId: 'shadowdark' })).toEqual([]);
    expect(mayTakeForm('2014', mage, builtinEntry('srd-m-brown-bear')!, 'polymorph')).toBe(true);
    expect(mayTakeForm('2014', druid, wolf, 'polymorph')).toBe(false);
  });
});

describe('takeForm / endForm', () => {
  it('Tiergestalt: Körper vom Tier, Geist und Übungen bleiben', () => {
    const f = takeForm('2014', druid, wolf.monster!, 'wild');
    const m = wolf.monster!;
    expect(f.values).toMatchObject({
      str: m.abilities[0],
      dex: m.abilities[1],
      wis: 18,
      ac: m.ac,
      acAuto: false,
      hp: m.hp,
      hpMax: m.hp,
      saveWis: 6,
      class: 'Druide 4',
      slot1: 3,
    });
    // Akrobatik +2 bei GE 10: Übung +2 bleibt, dazu GE des Wolfs.
    expect(f.values['acrobatics']).toBe(2 + Math.floor((m.abilities[1] - 10) / 2));
    expect(f.values['features']).toContain('Druidisch');
    expect(f.items.map((i) => i.name)).toEqual(['Tiergestalt']);
    expect(f.quickRolls.length).toBeGreaterThan(0);
    expect(f.quickRolls).not.toContainEqual(druid.quickRolls[0]);
  });

  it('Verwandlung ersetzt auch Geist und Merkmale', () => {
    const f = takeForm('2014', druid, wolf.monster!, 'polymorph');
    expect(f.values['wis']).toBe(wolf.monster!.abilities[4]);
    expect(f.values['saveWis']).toBe('');
    expect(f.values['features']).not.toContain('Druidisch');
    expect(f.items).toEqual([]);
  });

  it('zurück: exakt der alte Bogen, laufende Werte und neue Beute bleiben', () => {
    const f = takeForm('2014', druid, wolf.monster!, 'wild');
    const used = f.items.map((i) => ({ ...i, uses: 1 }));
    const later = {
      ...f,
      values: { ...f.values, slot1: 1, gold: 12 },
      items: [...used, item('item', 'Rubin')],
    };
    const back = endForm('2014', later, f.saved, 'wild');
    expect(back.values).toEqual({ ...druid.values, slot1: 1, gold: 12 });
    expect(back.quickRolls).toEqual(druid.quickRolls);
    expect(back.items.map((i) => i.name)).toEqual([
      'Heilendes Wort',
      'Tiergestalt',
      'Kampfstab',
      'Rubin',
    ]);
    expect(back.items[1]!.uses).toBe(1);
  });

  it('Restschaden trifft die eigenen TP, nie unter 0', () => {
    const f = takeForm('2014', druid, wolf.monster!, 'wild');
    expect(endForm('2014', f, f.saved, 'wild', 7).values['hp']).toBe(20);
    expect(endForm('2014', f, f.saved, 'wild', 99).values['hp']).toBe(0);
  });

  it('Erschöpfung Stufe 4 halbiert auch die TP der Gestalt', () => {
    const tired = { ...druid, values: { ...druid.values, exhaustion: 4 } };
    const f = takeForm('2014', tired, wolf.monster!, 'wild');
    expect(f.values['hp']).toBe(Math.floor(wolf.monster!.hp / 2));
  });

  it('Regelstand 2024: eigene TP bleiben, temporäre TP kommen dazu und stapeln nie', () => {
    const wild = takeForm('2024', druid, wolf.monster!, 'wild');
    expect(wild.values).toMatchObject({ hp: 27, hpMax: 30, hpTemp: 4, ac: wolf.monster!.ac });
    const warded = { ...druid, values: { ...druid.values, hpTemp: 9 } };
    expect(takeForm('2024', warded, wolf.monster!, 'wild').values['hpTemp']).toBe(9);
    // Schaden in der Tiergestalt bleibt, übrige temporäre TP auch.
    const hurt = { ...wild, values: { ...wild.values, hp: 20, hpTemp: 1 } };
    expect(endForm('2024', hurt, wild.saved, 'wild').values).toMatchObject({ hp: 20, hpTemp: 1 });

    const poly = takeForm('2024', druid, wolf.monster!, 'polymorph');
    expect(poly.values).toMatchObject({ hp: 27, hpMax: 30, hpTemp: wolf.monster!.hp });
    expect(endForm('2024', poly, poly.saved, 'polymorph').values).toMatchObject({
      hp: 27,
      hpTemp: 0,
    });
  });

  it('Schwimmende Tiere: 2014 ab Stufe 4, 2024 ab Stufe 2', () => {
    const young = { ...druid, values: { ...druid.values, class: 'Druide 2' } };
    const swimmer = {
      source: 'srd' as const,
      monster: { ...wolf.monster!, speedNote: 'Schwimmen 9 m' },
    };
    expect(mayTakeForm('2014', young, swimmer, 'wild')).toBe(false);
    expect(mayTakeForm('2024', young, swimmer, 'wild')).toBe(true);
  });
});
