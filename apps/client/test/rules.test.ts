import { afterEach, describe, expect, it, vi } from 'vitest';
import { COMPENDIUM_SYSTEMS, CONDITIONS, RULE_TITLES, type Character } from '@vtt/shared';
import { de } from '../src/i18n/de';
import { en } from '../src/i18n/en';
import { RULE_BOOKS, ruleBook } from '../src/i18n/rules';
import { parseMarkdown } from '../src/lib/markdown';
import { chooseSystem, conditionKey, houseRulesOf, rulesFor, rulesSystem } from '../src/lib/rules';

const sheet = (templateId: string) => ({ templateId, ownerPlayerId: 'p1' }) as Character;

afterEach(() => vi.unstubAllGlobals());

describe('Regelhilfe', () => {
  it.each(COMPENDIUM_SYSTEMS)('%s: Proben, Aktionen, Kampf und jeder Zustand erklärt', (system) => {
    const rules = rulesFor(system, true);
    expect(new Set(rules.map((r) => r.group)).size).toBe(4);
    for (const c of CONDITIONS)
      expect(rules.find((r) => r.key === conditionKey(c))?.text, c).toBeTruthy();
    expect(new Set(rules.map((r) => r.key)).size).toBe(rules.length);
  });

  it.each([
    ...COMPENDIUM_SYSTEMS.map((system) => [system, '2014'] as const),
    ['dnd5e', '2024'] as const,
  ])('%s (%s): beide Sprachen gleich gegliedert', (system, edition) => {
    const { entries, conditions } = ruleBook(system, edition);
    const shape = (text: string) =>
      parseMarkdown(text).map((b) => {
        if (b.type === 'list') return `list${b.items.length}`;
        return b.type === 'table' ? `table${b.head.length}x${b.rows.length}` : b.type;
      });
    for (const [de, en] of [...entries.map((e) => e.text), ...Object.values(conditions)]) {
      expect(shape(en), de).toEqual(shape(de));
      expect(en).not.toMatch(/\d[Ww]\d|\bSG\b/);
      expect(de).not.toMatch(/\dd\d|\bDC\b/);
    }
  });

  it('Hausregeln stehen nach Titel, die vom SL-Schirm markiert', () => {
    const rules = houseRulesOf({
      b: { id: 'b', title: 'Zeitdruck', body: 'Sanduhr', shown: false },
      a: { id: 'a', title: 'Kritische Treffer', body: '**Maximal**', shown: true },
    });
    expect(rules).toEqual([
      { key: 'a', group: 'house', title: 'Kritische Treffer', text: '**Maximal**', gm: false },
      { key: 'b', group: 'house', title: 'Zeitdruck', text: 'Sanduhr', gm: true },
    ]);
  });

  it('D&D 2024: nur die geänderten Texte weichen ab, Zusätze nur dort', () => {
    const text = (edition: '2014' | '2024', key: string) =>
      rulesFor('dnd5e', false, edition).find((r) => r.key === key)?.text;
    expect(rulesFor('dnd5e', false)).toEqual(rulesFor('dnd5e', false, '2014'));
    expect(text('2024', 'exhaustion')).toContain('−2');
    expect(text('2024', 'exhaustion')).not.toBe(text('2014', 'exhaustion'));
    expect(text('2024', 'cover')).toBe(text('2014', 'cover'));
    expect(text('2024', 'surprise')).toBeTruthy();
    expect(text('2014', 'surprise')).toBeUndefined();
    expect(ruleBook('coc7', '2024')).toBe(RULE_BOOKS.coc7);
  });

  it('der Server kennt genau die Titel, die Spieler nachschlagen können', () => {
    const lower = (s: string) => s.toLowerCase();
    const entries = [...Object.values(RULE_BOOKS), ruleBook('dnd5e', '2024')]
      .flatMap((b) => b.entries)
      .filter((e) => !e.gm)
      .flatMap((e) => e.title);
    const conditions = CONDITIONS.flatMap((c) => [de[`cond_${c}`], en[`cond_${c}`]]);
    const wanted = new Set([...entries, ...conditions].map(lower));
    expect(new Set(RULE_TITLES.map(lower))).toEqual(wanted);
  });

  it('Übersichten vom SL-Schirm fehlen bei Spielern', () => {
    const keys = (isGm: boolean) => rulesFor('dnd5e', isGm).map((r) => r.key);
    expect(keys(true)).toContain('improvised');
    expect(keys(false)).not.toContain('improvised');
    expect(keys(false)).toContain('dc');
  });

  it('System: gewählt vor abgeleitet vor D&D 5e', () => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
    });
    const adventure = { id: 'a1' };
    expect(rulesSystem({ adventure, characters: {} })).toBe('dnd5e');
    const characters = { c: sheet('coc7') };
    expect(rulesSystem({ adventure, characters })).toBe('coc7');
    chooseSystem('a1', 'shadowdark');
    expect(rulesSystem({ adventure, characters })).toBe('shadowdark');
    expect(rulesSystem({ adventure: { id: 'a2' }, characters })).toBe('coc7');
  });
});
