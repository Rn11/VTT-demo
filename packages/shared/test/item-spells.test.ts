import { describe, expect, it } from 'vitest';
import {
  BUILTIN_ENTRIES,
  LOOT_NOTE_MAX,
  addToItems,
  areaForSpell,
  canBeScroll,
  catalogItem,
  characterQuickRolls,
  itemSpellLabel,
  itemSpellRolls,
  maskItem,
  publicItem,
  sheetItemSchema,
  spellBaseName,
  spellScroll,
  spendUse,
  withSpentScrolls,
  type Character,
  type SheetItem,
} from '../src';

const staff = (name: string, p: Partial<SheetItem> = {}): SheetItem => ({
  ...catalogItem(name)!,
  attuned: true,
  ...p,
});
const hero = (...items: SheetItem[]) => ({
  templateId: 'dnd5e',
  values: { int: 16, prof: 3 } as Character['values'],
  items,
  quickRolls: [],
});
const spell = (it: SheetItem, name: string) => it.spells!.find((s) => s.name === name)!;
const code = (fn: () => unknown) => {
  try {
    fn();
  } catch (e) {
    return (e as { code: string }).code;
  }
  return null;
};

describe('Zauber eines Stabs', () => {
  it('haben je eigene Kosten; der gemeinsame Zauberknopf entfällt', () => {
    const fire = staff('Stab des Feuers');
    expect(fire.spells!.map((s) => [s.name, s.cost])).toEqual([
      ['Brennende Hände', 1],
      ['Feuerball', 3],
      ['Feuerwand', 4],
    ]);
    expect(fire).toMatchObject({ roll: '', uses: 10 });
    expect(fire.save).toBeUndefined();
    expect(fire.usesCost).toBeUndefined();
  });

  it('ziehen ihre Ladungen ab und keinen Zauberplatz', () => {
    const c = hero(staff('Stab des Feuers', { uses: 4 }));
    c.values = { ...c.values, slot3: 1, slotMax3: 1 };
    const spent = spendUse(c, { item: 'Stab des Feuers', spell: 'Feuerball', slot: 3 });
    expect(spent.items[0]!.uses).toBe(1);
    expect(spent.values).toEqual(c.values);
    expect(spent.slot).toBe(3);
    const rest = hero(...spent.items);
    expect(code(() => spendUse(rest, { item: 'Stab des Feuers', spell: 'Feuerball' }))).toBe(
      'noUses',
    );
    expect(
      spendUse(rest, { item: 'Stab des Feuers', spell: 'Brennende Hände' }).items[0]!.uses,
    ).toBe(0);
  });

  it('brauchen die Einstimmung und einen Zauber, den der Stab kennt', () => {
    const use = { item: 'Stab des Feuers', spell: 'Feuerball' };
    const idle = hero(staff('Stab des Feuers', { attuned: false }));
    expect(code(() => spendUse(idle, use))).toBe('notAttuned');
    expect(characterQuickRolls(idle)).toEqual([]);
    const c = hero(staff('Stab des Feuers'));
    expect(code(() => spendUse(c, { ...use, spell: 'Wunsch' }))).toBe('noUses');
    expect(code(() => spendUse(c, { ...use, slot: 9 }))).toBe('noUses');
  });

  it('nehmen bei gleichnamigen Stäben den, der noch reicht', () => {
    const c = hero(staff('Stab des Feuers', { uses: 1 }), staff('Stab des Feuers', { uses: 5 }));
    const { items } = spendUse(c, { item: 'Stab des Feuers', spell: 'Feuerball' });
    expect(items.map((i) => i.uses)).toEqual([1, 2]);
  });

  it('kosten je Grad eine Ladung mehr, wo der Grad wählbar ist', () => {
    const it_ = staff('Stab der Heilung', { uses: 3 });
    const c = hero(it_);
    const cure = spell(it_, 'Wunden heilen');
    const [q] = itemSpellRolls(c, it_, cure);
    expect(q!.casts).toEqual([
      { level: 1, cost: 1 },
      { level: 2, cost: 2 },
      { level: 3, cost: 3 },
    ]);
    expect(itemSpellRolls(c, it_, cure, 3)[0]!.expression).toBe('3d8');
    const use = { item: it_.name, spell: cure.name };
    expect(spendUse(c, { ...use, slot: 2 }).items[0]!.uses).toBe(1);
    expect(code(() => spendUse(c, { ...use, slot: 4 }))).toBe('noUses');
  });

  it('wirken auf festem Grad mit mehr Würfeln', () => {
    const it_ = staff('Stab der Macht');
    const c = hero(it_);
    const [q] = itemSpellRolls(c, it_, spell(it_, 'Feuerball'));
    expect(q).toMatchObject({ expression: '10d6', use: { slot: 5 }, cost: 'action' });
    // Eigener SG (8 + 3 + 3); der Stab gibt ihn nicht vor.
    expect(q!.save).toMatchObject({ ability: 'dex', dc: 14 });
    // Schwächestrahl: Zauberangriff 3 + 3, dazu +2 vom eingestimmten Stab.
    expect(itemSpellRolls(c, it_, spell(it_, 'Schwächestrahl'))[0]!.expression).toBe('d20+8');
    // Als Waffe bleibt der Stab daneben nutzbar.
    expect(characterQuickRolls(c)[0]!.label).toBe('Stab der Macht');
  });

  it('sind kostenlos, wo der Text es sagt, und nutzen sonst den SG des Zauberstabs', () => {
    const wood = hero(staff('Stab der Waldlande', { uses: 0 }));
    const free = spendUse(wood, { item: 'Stab der Waldlande', spell: 'Spurloses Gehen' });
    expect(free.items[0]!.uses).toBe(0);
    const wand = staff('Zauberstab der Bindung');
    expect(itemSpellRolls(hero(wand), wand, spell(wand, 'Person festhalten'))[0]!.save!.dc).toBe(
      17,
    );
  });

  it('passen in alle Bögen und behalten in jeder Sprache ihre Werte', () => {
    for (const e of BUILTIN_ENTRIES.filter((x) => x.spells)) {
      const de = catalogItem(e.name, { edition: e.edition })!;
      const en = catalogItem(e.nameEn, { lang: 'en', edition: e.edition })!;
      expect(sheetItemSchema.parse(de), e.name).toEqual(de);
      const bare = (it: SheetItem) => it.spells!.map(({ name: _n, note: _o, ...s }) => s);
      expect(bare(en), e.name).toEqual(bare(de));
      expect(new Set(en.spells!.map((s) => s.name)).size).toBe(en.spells!.length);
    }
  });

  it('bleiben am unerkannten Stab verborgen', () => {
    const masked = maskItem(staff('Stab des Feuers'), { id: 'x', name: 'Stock', note: '' });
    expect(masked.spells).toBeUndefined();
    expect(JSON.stringify(publicItem(masked))).not.toContain('Feuerball');
  });
});

describe('Schriftrollen', () => {
  const entry = (name: string, system = 'dnd5e') =>
    BUILTIN_ENTRIES.find((e) => e.kind === 'spell' && e.name === name && e.system === system)!;

  it('gibt es für jeden Zauber, mit gültiger Bogenzeile', () => {
    const spells = BUILTIN_ENTRIES.filter(canBeScroll);
    expect(spells.length).toBeGreaterThan(300);
    for (const e of spells) {
      const s = spellScroll(e)!;
      expect(sheetItemSchema.safeParse(s).success, e.name).toBe(true);
      expect(spellBaseName(itemSpellLabel(s, { name: e.name })), e.name).toBe(
        spellBaseName(e.name),
      );
    }
    expect(spellScroll(BUILTIN_ENTRIES.find((e) => e.kind === 'item')!)).toBeNull();
    expect(catalogItem('Schriftrolle: Feuerball')!.note.length).toBeLessThan(LOOT_NOTE_MAX);
  });

  it('verbrauchen sich selbst, mit festem SG und Angriffsbonus', () => {
    const ball = spellScroll(entry('Feuerball'))!;
    const c = hero(...addToItems([ball], ball));
    expect(c.items).toHaveLength(1);
    const [q] = characterQuickRolls(c);
    expect(q).toMatchObject({ label: 'Feuerball (Schriftrolle)', save: { dc: 15 } });
    const { items } = spendUse(c, q!.use!);
    expect(items[0]!.qty).toBe(1);
    expect(code(() => spendUse(hero({ ...ball, qty: 0 }), q!.use!))).toBe('noUses');
    const bolt = spellScroll(entry('Feuerpfeil'))!;
    const [attack, damage] = characterQuickRolls(hero(bolt));
    expect(attack!.expression).toBe('d20+5');
    expect(attack!.use).not.toHaveProperty('slot');
    expect(damage!.label).toBe('Feuerpfeil (Schriftrolle) ⚔');
  });

  it('bleiben beim Auslösen auswählbar, wenn die letzte schon verbraucht ist', () => {
    const c = hero({ ...spellScroll(entry('Feuerball'))!, qty: 0 });
    expect(characterQuickRolls(c)).toEqual([]);
    expect(characterQuickRolls(withSpentScrolls(c))[0]!.label).toBe('Feuerball (Schriftrolle)');
  });

  it('finden auch Zauber ohne Würfel ihre Wirkung am Namen', () => {
    const it_ = spellScroll(entry('Nebelwolke'))!;
    expect(areaForSpell('2014', itemSpellLabel(it_, it_.spells![0]!))).not.toBeNull();
  });

  it('tragen in Shadowdark den Zauber für die Zauberprobe', () => {
    const e = BUILTIN_ENTRIES.find((x) => x.kind === 'spell' && x.system === 'shadowdark')!;
    const s = spellScroll(e)!;
    expect(s).toMatchObject({ kind: 'item', name: `Schriftrolle: ${e.name}` });
    expect(s.roll).toBe('');
    expect(s.spells).toMatchObject([{ name: e.name, level: e.level }]);
  });
});
