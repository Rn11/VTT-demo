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
/** Kennung eines Eintrags: `id`, im Bogen Art und Name, bei Dauerwirkungen (`buffs`) Zauber und Wirker. */
function idOf(x: unknown): string | null {
  if (!isObj(x)) return null;
  if (typeof x['id'] === 'string') return x['id'];
  if (typeof x['name'] === 'string' && typeof x['qty'] === 'number')
    return `${String(x['kind'])}:${x['name']}`;
  return typeof x['key'] === 'string' ? `${x['key']}:${String(x['caster'] ?? '')}` : null;
}
const isItems = (v: unknown): v is unknown[] =>
  Array.isArray(v) && v.every((x) => idOf(x) !== null) && new Set(v.map(idOf)).size === v.length;
/** Nur nach `isItems` benutzen. */
const key = (x: unknown): string => idOf(x)!;
const isSet = (v: unknown): v is unknown[] =>
  Array.isArray(v) && v.every((x) => typeof x !== 'object') && new Set(v).size === v.length;

/** Zwei Änderungen desselben Werts nacheinander als eine; null = verschiedene Stellen oder dazwischen geändert. */
export function chainPatch(first: Patch, then: Patch): Patch | null {
  if (first.t === 'value' && then.t === 'value')
    return isDeepStrictEqual(first.a, then.b) ? { t: 'value', b: first.b, a: then.a } : null;
  if (first.t !== 'object' || then.t !== 'object') return null;
  const names = Object.keys(first.keys);
  if (names.length !== Object.keys(then.keys).length) return null;
  const keys = names.flatMap((k): [string, Patch][] => {
    const next = Object.hasOwn(then.keys, k) ? chainPatch(first.keys[k]!, then.keys[k]!) : null;
    return next ? [[k, next]] : [];
  });
  return keys.length === names.length ? { t: 'object', keys: Object.fromEntries(keys) } : null;
}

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

/** Restzeiten (Runden, Sekunden): laufen auch nach der Änderung weiter. */
const COUNTDOWNS: ReadonlySet<string> = new Set(['rounds', 'left', 'madLeft']);

/** Restzeit zurückrechnen; ist sie seither gestiegen, wurde sie erneuert und bleibt. */
function revertCountdown(p: Patch, now: unknown): unknown {
  if (p.t !== 'value') return revertJson(p, now);
  const { b, a } = p;
  if (typeof b !== 'number' || typeof a !== 'number' || typeof now !== 'number')
    return revertJson(p, now);
  return now <= a ? now + b - a : now;
}

/** Anzahl eines Gegenstands: seither Verbrauchtes oder Dazugekommenes bleibt berücksichtigt. */
function revertAmount(p: Patch, now: unknown): unknown {
  if (p.t !== 'value') return revertJson(p, now);
  const { b, a } = p;
  if (typeof b !== 'number' || typeof a !== 'number' || typeof now !== 'number')
    return revertJson(p, now);
  return Math.max(0, now + b - a);
}

const revertField = (k: string) =>
  COUNTDOWNS.has(k) ? revertCountdown : k === 'qty' ? revertAmount : revertJson;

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
          const v = Object.hasOwn(p.keys, k) ? revertField(k)(p.keys[k]!, cur) : cur;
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
