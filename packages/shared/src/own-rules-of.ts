import { ownSources } from './own-sources';
import { OWN_RULES_KEY, formatRules, ruleByName, withoutOwnRules, type OwnRule } from './own-rules';
import type { Rulebook } from './rulebook';
import type { Character, SheetItem } from './types';

/** Regeln aus eigenem Material (#253) auf einen Bogen bringen: Marke in den Werten und an Zählern. */

type Values = Character['values'];
type Sheet = Pick<Character, 'values' | 'items'>;

const norm = (s: string) => s.trim().toLocaleLowerCase();

/** Erreichte Merkmale mit Regel: höchste Stufe je Regel und die Namen, die sie tragen. */
function reached(values: Values, book: Rulebook) {
  const levels = new Map<OwnRule, number>();
  const names = new Map<string, OwnRule>();
  for (const { features, level, ruleOf } of ownSources(book, values)) {
    for (const f of features) {
      const rule = f.level <= level ? ruleOf(f) : null;
      if (!rule) continue;
      levels.set(rule, Math.max(level, levels.get(rule) ?? 0));
      names.set(norm(f.name), rule);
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

/** Zähler umbenannter Merkmale („Blutwut“ statt „Kampfrausch“) tragen ihre Regel selbst. */
function tagged(it: SheetItem, names: ReadonlyMap<string, OwnRule>): SheetItem {
  const rule =
    it.kind === 'ability' && it.usesMax !== null && it.level === undefined
      ? names.get(norm(it.name))
      : undefined;
  if (!rule || it.rule === rule || (!it.rule && ruleByName(it.name, null) === rule)) return it;
  return { ...it, rule };
}

/** Bogen nach Erstellung, Aufstieg oder geändertem Material; unverändert = dieselben Objekte. */
export function applyOwnRules(c: Sheet, book: Rulebook): Sheet {
  const { names } = reached(c.values, book);
  const items = c.items.map((it) => tagged(it, names));
  return {
    values: withOwnRules(c.values, book),
    items: items.some((it, i) => it !== c.items[i]) ? items : c.items,
  };
}
