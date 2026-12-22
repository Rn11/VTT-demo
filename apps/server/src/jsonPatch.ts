import { isDeepStrictEqual } from 'node:util';

/**
 * Unterschied zweier JSON-Werte zum Zurücknehmen: `revert` nimmt nur zurück, was die Änderung
 * getan hat, und lässt alles stehen, was seither dazukam (Drei-Wege-Abgleich).
 */
export type Patch =
  /** Ganzer Wert: vorher `b`, nachher `a` (fehlt = Feld gab es nicht). */
  | { t: 'value'; b?: unknown; a?: unknown }
  | { t: 'object'; keys: Record<string, Patch> }
  /** Liste mit IDs: geänderte, entfernte (mit alter Stelle) und neue Einträge. */
  | { t: 'items'; keys: Record<string, Patch>; gone: [number, unknown][]; born: string[] }
  /** Liste einfacher Werte ohne Reihenfolge (Zustände). */
  | { t: 'set'; gone: unknown[]; born: unknown[] };

type Obj = Record<string, unknown>;

const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
/** Kennung eines Eintrags: `id`, bei Dauerwirkungen (`buffs`) Zauber und Wirker. */
function idOf(x: unknown): string | null {
  if (!isObj(x)) return null;
  if (typeof x['id'] === 'string') return x['id'];
  return typeof x['key'] === 'string' ? `${x['key']}:${String(x['caster'] ?? '')}` : null;
}
const isItems = (v: unknown): v is unknown[] =>
  Array.isArray(v) && v.every((x) => idOf(x) !== null) && new Set(v.map(idOf)).size === v.length;
/** Nur nach `isItems` benutzen. */
const key = (x: unknown): string => idOf(x)!;
const isSet = (v: unknown): v is unknown[] =>
  Array.isArray(v) && v.every((x) => typeof x !== 'object') && new Set(v).size === v.length;

/** Änderung von `b` nach `a`; null = gleich. */
export function diffJson(b: unknown, a: unknown): Patch | null {
  if (isDeepStrictEqual(b, a)) return null;
  if (isObj(b) && isObj(a)) {
    const names = [...new Set([...Object.keys(b), ...Object.keys(a)])];
    const own = (o: Obj, k: string) => (Object.hasOwn(o, k) ? o[k] : undefined);
    return {
      t: 'object',
      keys: Object.fromEntries(
        names.flatMap((k) => {
          const p = diffJson(own(b, k), own(a, k));
          return p ? [[k, p]] : [];
        }),
      ),
    };
  }
  if (isSet(b) && isSet(a))
    return {
      t: 'set',
      gone: b.filter((x) => !a.includes(x)),
      born: a.filter((x) => !b.includes(x)),
    };
  if (isItems(b) && isItems(a)) {
    const now = new Map(a.map((x) => [key(x), x]));
    const old = new Set(b.map((x) => key(x)));
    return {
      t: 'items',
      keys: Object.fromEntries(
        b.flatMap((x) => {
          const p = now.has(key(x)) ? diffJson(x, now.get(key(x))) : null;
          return p ? [[key(x), p]] : [];
        }),
      ),
      gone: b.flatMap((x, i): [number, unknown][] => (now.has(key(x)) ? [] : [[i, x]])),
      born: a.filter((x) => !old.has(key(x))).map((x) => key(x)),
    };
  }
  return { t: 'value', b, a };
}

/** Änderung aus dem jetzigen Wert herausrechnen. */
export function revertJson(p: Patch, now: unknown): unknown {
  switch (p.t) {
    case 'value':
      return isDeepStrictEqual(now, p.a) ? p.b : now;
    case 'object': {
      if (!isObj(now)) return now;
      const names = [...new Set([...Object.keys(now), ...Object.keys(p.keys)])];
      return Object.fromEntries(
        names.flatMap((k) => {
          const cur = Object.hasOwn(now, k) ? now[k] : undefined;
          const v = Object.hasOwn(p.keys, k) ? revertJson(p.keys[k]!, cur) : cur;
          return v === undefined ? [] : [[k, v]];
        }),
      );
    }
    case 'set': {
      if (!Array.isArray(now)) return now;
      const kept = now.filter((x) => !p.born.includes(x));
      return [...kept, ...p.gone.filter((x) => !kept.includes(x))];
    }
    case 'items': {
      if (!isItems(now)) return now;
      const kept: unknown[] = now
        .filter((x) => !p.born.includes(key(x)))
        .map((x) => (Object.hasOwn(p.keys, key(x)) ? revertJson(p.keys[key(x)]!, x) : x));
      const ids = new Set(now.map((x) => key(x)));
      return p.gone.reduce<unknown[]>(
        (list, [i, x]) => (ids.has(key(x)) ? list : [...list.slice(0, i), x, ...list.slice(i)]),
        kept,
      );
    }
  }
}
