import { describe, expect, it } from 'vitest';
import {
  catalogItem,
  characterQuickRolls,
  heldSdSpell,
  highestCastable,
  itemStats,
  markRead,
  restSheet,
  scrollCheck,
  scrollSpell,
  sheetItemSchema,
  spendUse,
  type Character,
  type SheetItem,
} from '../src';

const scroll = catalogItem('Schriftrolle: Feuerball')!;
const sheet = (values: Character['values'], items: SheetItem[] = [scroll]) => ({
  templateId: 'dnd5e',
  ownerPlayerId: 'p1' as string | null,
  quickRolls: [],
  values,
  items,
});
const use = { item: scroll.name, spell: 'Feuerball', slot: 3 };

describe('Schriftrollen lesen (D&D 5e)', () => {
  it('kennt den höchsten eigenen Grad aus Plätzen oder Klasse', () => {
    expect(highestCastable('2014', sheet({}))).toBe(0);
    expect(highestCastable('2014', sheet({ class: 'Magier 5' }))).toBe(3);
    expect(highestCastable('2014', sheet({ class: 'Kämpfer 5' }))).toBe(0);
    expect(
      highestCastable('2014', sheet({ class: 'Eigene Klasse', slotMax1: 4, slotMax2: 2 })),
    ).toBe(2);
  });

  it('verlangt die Probe nur über dem eigenen Grad: SG 10 + Grad, Zauberattribut', () => {
    const low = sheet({ class: 'Magier 4', int: 16, prof: 2 });
    expect(scrollCheck('2014', low, scroll)).toMatchObject({
      level: 3,
      dc: 13,
      expression: '1d20+3',
    });
    expect(scrollCheck('2014', sheet({ class: 'Magier 5', int: 16 }), scroll)).toBeNull();
    // Attributsprobe: Erschöpfung gibt Nachteil.
    expect(
      scrollCheck('2014', { ...low, values: { ...low.values, exhaustion: 1 } }, scroll)!.expression,
    ).toBe('2d20kl1+3');
  });

  it('nicht bei Zaubertricks, NSC, Stäben und nach gelungener Probe', () => {
    const c = sheet({});
    expect(scrollCheck('2014', c, catalogItem('Schriftrolle: Feuerpfeil')!)).toBeNull();
    expect(scrollCheck('2014', { ...c, ownerPlayerId: null }, scroll)).toBeNull();
    expect(scrollSpell(catalogItem('Stab des Feuers')!)).toBeNull();
    expect(scrollCheck('2014', c, markRead(scroll))).toBeNull();
  });

  it('der Schnellwurf liest erst und wirkt dann unter demselben Namen', () => {
    const [read, ...rest] = characterQuickRolls(sheet({}));
    expect(read).toMatchObject({ spellDc: 13, scroll: { item: scroll.name, spell: 'Feuerball' } });
    expect(rest).toEqual([]);
    const [cast] = characterQuickRolls(sheet({}, [markRead(scroll)]));
    expect(cast).toMatchObject({ label: read!.label, save: { ability: 'dex' } });
    expect(cast!.scroll).toBeUndefined();
  });

  it('gilt für ein Stück: Wirken und Rast löschen das Ergebnis, Weitergeben nimmt es nicht mit', () => {
    const pile = markRead({ ...scroll, qty: 3 });
    const c = sheet({}, [scroll, pile]);
    const { items } = spendUse(c, use);
    expect(items[0]).toBe(scroll);
    expect(items[1]).toEqual({ ...scroll, qty: 2 });
    expect(restSheet('2014', sheet({}, [pile]), 'short').items[0]!.read).toBeUndefined();
    expect(itemStats(pile)).not.toHaveProperty('read');
    expect(sheetItemSchema.parse(pile).read).toBe(true);
  });
});

describe('Schriftrollen in Shadowdark', () => {
  const rune = (name: string): SheetItem => ({
    ...scroll,
    name: `Schriftrolle: ${name}`,
    spells: [{ name, note: '', level: 2, cost: 1, roll: '1d6', concentration: true }],
  });

  it('Schnellwurf ist die Zauberprobe gegen SG 10 + Stufe', () => {
    const c = { ...sheet({ class: 'Magier', int: 16 }, [rune('Frost')]), templateId: 'shadowdark' };
    expect(characterQuickRolls(c)).toEqual([
      { label: 'Schriftrolle: Frost', expression: '1d20+3', spellDc: 12, concentration: true },
    ]);
  });

  it('der gehaltene Zauber ist auch nach dem Zerfall bekannt', () => {
    const c = { templateId: 'shadowdark', items: [{ ...rune('Frost'), qty: 0 }] };
    expect(heldSdSpell(c, 'Frost (Schriftrolle)')?.level).toBe(2);
    expect(heldSdSpell(c, 'Glut (Schriftrolle)')).toBeNull();
  });
});
