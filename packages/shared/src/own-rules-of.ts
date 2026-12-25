import { ownSources } from './own-sources';
import { OWN_RULES_KEY, formatRules, withoutOwnRules, type OwnRule } from './own-rules';
import type { Rulebook } from './rulebook';
import type { Character, SheetItem } from './types';

/** Regeln aus eigenem Material (#253) auf einen Bogen bringen: Marke in den Werten und an Zählern. */

type Values = Character['values'];
type Sheet = Pick<Character, 'values' | 'items'>;

const norm = (s: string) => s.trim().toLocaleLowerCase();

/** Erreichte Merkmale mit Regel: höchste Stufe je Regel und die Namen, die sie tragen. */
function reached(values: Values, book: Rulebook) {
  const levels = new Map<OwnRule, number>();
  const names = new Map<string, OwnRule | null>();
  for (const { features, level, ruleOf } of ownSources(book, values)) {
    for (const f of features) {
      if (f.level > level) continue;
      const rule = ruleOf(f);
      names.set(norm(f.name), rule ?? names.get(norm(f.name)) ?? null);
      if (rule) levels.set(rule, Math.max(level, levels.get(rule) ?? 0));
    }
  }
  return { levels, names };
}

/** Werte mit der Marke der eigenen Regeln; ohne eigene fehlt sie. */
export function withOwnRules(values: Values, book: Rulebook): Values {
  const text = formatRules(reached(values, book).levels);
  if (String(values[OWN_RULES_KEY] ?? '') === text) return values;
  return { ...withoutOwnRules(values), ...(text ? { [OWN_RULES_KEY]: text } : {}) };
}

/**
 * Zähler eigener Merkmale („Blutwut“ statt „Kampfrausch“) tragen ihre Regel selbst. Bringt das Material
 * sie nicht mehr, geht auch die Marke; von Hand umbenannte Zähler behalten sie so lange.
 */
function tagged(it: SheetItem, { names, levels }: ReturnType<typeof reached>): SheetItem {
  if (it.kind !== 'ability' || it.usesMax === null || it.level !== undefined) return it;
  const known = names.get(norm(it.name));
  const rule = known !== undefined ? known : it.rule && levels.has(it.rule) ? it.rule : null;
  if ((it.rule ?? null) === rule) return it;
  const { rule: _old, ...rest } = it;
  return rule ? { ...rest, rule } : rest;
}

/** Bogen nach Erstellung, Aufstieg oder geändertem Material; unverändert = dieselben Objekte. */
export function applyOwnRules(c: Sheet, book: Rulebook): Sheet {
  const found = reached(c.values, book);
  const items = c.items.map((it) => tagged(it, found));
  return {
    values: withOwnRules(c.values, book),
    items: items.some((it, i) => it !== c.items[i]) ? items : c.items,
  };
}
