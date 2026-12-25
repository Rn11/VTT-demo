import { slotKey, slotMaxKey, SPELL_LEVEL_MAX } from './uses';
import { SHEET_ITEMS_MAX } from './sheet-item';
import { withoutSpellRolls } from './monster-spells';
import type { Character, QuickRoll, SheetItem } from './types';

/**
 * Gesetzte Monster auffrischen: Abgleich dreier Stände. `base` ist, was das Kompendium beim Setzen
 * (oder letzten Auffrischen) geliefert hat, `mine` der Bogen jetzt, `fresh` das Kompendium jetzt.
 * Nur was am Bogen noch wie in `base` steht, zieht nach; von Hand Geändertes und Gelöschtes bleibt.
 */

export type SheetParts = Pick<Character, 'values' | 'items' | 'quickRolls'>;

/** Woher ein Monsterbogen kommt (nur Server). */
export interface SheetOrigin {
  entryId: string;
  lang: 'de' | 'en';
  base: SheetParts;
  /** `base` ist erschlossen (Bogen ohne Vermerk): Von Hand Gelöschtes ist darin nicht erkennbar. */
  guessed?: true;
}

/** Eine Zeile der Vorschau: Bogenwert, Schnellwurf oder Bogenzeile (Zauber). */
export interface RefreshChange {
  part: 'value' | 'roll' | 'item';
  /** Schlüssel des Werts bzw. Name der Zeile. */
  name: string;
  how: 'new' | 'changed' | 'gone';
  /** Zeile: welche Angaben betroffen sind (hitEffect, save, note …). */
  fields?: string[];
  /** Kurze Werte vorher und nachher. */
  from?: string;
  to?: string;
}

export interface RefreshResult {
  next: SheetParts;
  changes: RefreshChange[];
  /** Im Kompendium anders, am Bogen von Hand geändert: bleibt. */
  kept: RefreshChange[];
}

/** Vorschau je Bogen. */
export interface RefreshSheet {
  id: string;
  name: string;
  /** Kompendium-Eintrag, aus dem der Bogen stammt. */
  entry: string;
  /** Stand beim Setzen unbekannt (vor Version 1.5 gesetzt). */
  guessed?: true;
  changes: RefreshChange[];
  kept: RefreshChange[];
}

/** Antwort der Vorschau. */
export interface RefreshPreview {
  sheets: RefreshSheet[];
  /** Namen der Monsterbögen, zu denen sich kein Eintrag findet (umbenannt, Eintrag gelöscht). */
  unknown: string[];
}

/** So viele Schnellwürfe und Zeilen fasst ein Bogen. */
const ROLLS_MAX = 30;
/** Längere Texte nennt die Vorschau nur beim Namen. */
const SHOWN_MAX = 60;

type Rec = Readonly<Record<string, unknown>>;

/** Vergleichsform: leer ist gleich fehlend, 15 gleich „15“, Reihenfolge der Schlüssel egal. */
function canon(v: unknown): unknown {
  if (v === undefined || v === null || v === '') return null;
  if (Array.isArray(v)) return v.map(canon);
  if (typeof v === 'object')
    return Object.entries(v)
      .filter(([, x]) => canon(x) !== null)
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([k, x]) => [k, canon(x)]);
  return String(v);
}
const blank = (v: unknown): boolean => canon(v) === null;
const same = (a: unknown, b: unknown): boolean =>
  JSON.stringify(canon(a)) === JSON.stringify(canon(b));

/** Vorräte: Höchstwert → laufender Wert. Der laufende gehört dem Spieltisch, nicht dem Kompendium. */
const VALUE_POOLS: Readonly<Record<string, string>> = {
  hpMax: 'hp',
  ...Object.fromEntries(
    Array.from({ length: SPELL_LEVEL_MAX }, (_, i) => [slotMaxKey(i + 1), slotKey(i + 1)]),
  ),
};
const ITEM_POOLS: Readonly<Record<string, string>> = { usesMax: 'uses' };

/** Unverbrauchtes bleibt voll, Angebrochenes bleibt stehen (höchstens so viel wie das neue Maximum). */
function pool(now: unknown, oldMax: unknown, newMax: unknown): unknown {
  if (blank(newMax)) return now;
  if (blank(now)) return newMax;
  // Mehr als das Maximum (Hilfe, von Hand) bleibt, solange sich das Maximum nicht ändert.
  if (same(oldMax, newMax)) return now;
  if (same(now, oldMax)) return newMax;
  const [n, max] = [Number(now), Number(newMax)];
  return Number.isFinite(n) && Number.isFinite(max) && n > max ? newMax : now;
}

interface Merged {
  next: Rec;
  changed: string[];
  kept: string[];
}

/** Ein Satz Felder: unverändert → nachziehen, von Hand geändert → behalten. */
function mergeFields(
  mine: Rec,
  base: Rec,
  fresh: Rec,
  pools: Readonly<Record<string, string>>,
): Merged {
  const running = new Set(Object.values(pools));
  const next: Record<string, unknown> = { ...mine };
  const changed: string[] = [];
  const kept: string[] = [];
  for (const k of new Set([...Object.keys(base), ...Object.keys(fresh)])) {
    if (running.has(k) || same(mine[k], fresh[k])) continue;
    if (same(mine[k], base[k])) {
      if (k in fresh) next[k] = fresh[k];
      else delete next[k];
      changed.push(k);
    } else if (!same(base[k], fresh[k])) kept.push(k);
  }
  for (const [max, now] of Object.entries(pools)) {
    // Vorrat ohne Höchstwert in diesem System: läuft am Tisch, bleibt.
    if (!(max in fresh) && !(max in base)) continue;
    const left = changed.includes(max) && blank(next[max]);
    const value = left ? undefined : pool(mine[now], mine[max], next[max]);
    if (same(value, mine[now])) continue;
    if (value !== undefined) next[now] = value;
    // Bogenzeilen führen `uses` immer, auch leer.
    else if (now === 'uses') next[now] = null;
    else delete next[now];
    changed.push(now);
  }
  return { next, changed, kept };
}

const shown = (v: unknown): string | undefined => {
  if (typeof v !== 'string' && typeof v !== 'number') return undefined;
  const s = String(v);
  return s && s.length <= SHOWN_MAX && !s.includes('\n') ? s : undefined;
};
const span = (from: unknown, to: unknown): Pick<RefreshChange, 'from' | 'to'> => {
  const [a, b] = [shown(from), shown(to)];
  // Halbe Angaben („→ 15“) nur, wenn die andere Seite wirklich leer ist.
  if ((a === undefined && !blank(from)) || (b === undefined && !blank(to))) return {};
  return { ...(a !== undefined ? { from: a } : {}), ...(b !== undefined ? { to: b } : {}) };
};

function valueChange(k: string, from: unknown, to: unknown): RefreshChange {
  const how = blank(from) ? 'new' : blank(to) ? 'gone' : 'changed';
  return { part: 'value', name: k, how, ...span(from, to) };
}

interface Rows<T> {
  next: T[];
  changes: RefreshChange[];
  kept: RefreshChange[];
  /** Neu dazugekommen. */
  added: T[];
}

/** Zeilen am Namen; der zweite „Biss“ gehört zum zweiten „Biss“. */
function keyed<T>(rows: readonly T[], nameOf: (r: T) => string): Map<string, T> {
  const seen = new Map<string, number>();
  return new Map(
    rows.map((r) => {
      const name = nameOf(r);
      const n = seen.get(name) ?? 0;
      seen.set(name, n + 1);
      return [`${name}\u0000${n}`, r];
    }),
  );
}

function mergeRows<T extends object>(
  part: 'roll' | 'item',
  nameOf: (r: T) => string,
  [mine, base, fresh]: readonly [readonly T[], readonly T[], readonly T[]],
  pools: Readonly<Record<string, string>>,
  max: number,
): Rows<T> {
  const [was, now] = [keyed(base, nameOf), keyed(fresh, nameOf)];
  const own = keyed(mine, nameOf);
  const changes: RefreshChange[] = [];
  const kept: RefreshChange[] = [];
  const next: T[] = [];
  for (const [key, row] of own) {
    const [b, f] = [was.get(key), now.get(key)];
    const name = nameOf(row);
    if (!f) {
      const untouched =
        !!b &&
        Object.keys({ ...b, ...row }).every(
          (k) => isRunning(pools, k) || same(at(b, k), at(row, k)),
        );
      if (untouched) changes.push({ part, name, how: 'gone' });
      else next.push(row);
      continue;
    }
    const m = mergeFields(row as Rec, (b ?? {}) as Rec, f as Rec, pools);
    next.push(m.changed.length ? (m.next as T) : row);
    if (m.changed.length) changes.push({ part, name, how: 'changed', fields: m.changed });
    if (m.kept.length) kept.push({ part, name, how: 'changed', fields: m.kept });
  }
  // War es schon da und fehlt jetzt, hat es jemand gelöscht.
  const added = [...now]
    .filter(([key]) => !own.has(key) && !was.has(key))
    .map(([, row]) => row)
    .slice(0, Math.max(0, max - next.length));
  return {
    next: [...next, ...added],
    changes: [...changes, ...added.map((r) => ({ part, name: nameOf(r), how: 'new' as const }))],
    kept,
    added,
  };
}

const at = (r: object, k: string): unknown => (r as Rec)[k];
const isRunning = (pools: Readonly<Record<string, string>>, k: string): boolean =>
  Object.values(pools).includes(k);

const rollName = (q: QuickRoll) => q.label;
const itemName = (it: SheetItem) => it.name;

/** Bogen gegen das Kompendium abgleichen; `guessed` = `base` stammt aus `guessBase`. */
export function refreshSheet(
  mine: SheetParts,
  base: SheetParts,
  fresh: SheetParts,
  guessed = false,
): RefreshResult {
  const v = mergeFields(mine.values, base.values, fresh.values, VALUE_POOLS);
  const items = mergeRows(
    'item',
    itemName,
    [mine.items, base.items, fresh.items],
    ITEM_POOLS,
    SHEET_ITEMS_MAX,
  );
  const rolls = mergeRows(
    'roll',
    rollName,
    [mine.quickRolls, base.quickRolls, fresh.quickRolls],
    {},
    ROLLS_MAX,
  );
  // Ohne Vermerk ersetzen neue Zauberzeilen Schnellwürfe, die denselben Zauber beschreiben; mit
  // Vermerk sind die alten schon weg, und was noch da ist, kommt von Hand.
  const quickRolls = guessed ? withoutSpellRolls(rolls.next, items.added) : rolls.next;
  const replaced = rolls.next.filter((q) => !quickRolls.includes(q));
  return {
    next: { values: v.next as Character['values'], items: items.next, quickRolls },
    changes: [
      ...v.changed.map((k) => valueChange(k, mine.values[k], v.next[k])),
      ...rolls.changes.filter((c) => !replaced.some((q) => q.label === c.name)),
      ...replaced.map((q) => ({ part: 'roll' as const, name: q.label, how: 'gone' as const })),
      ...items.changes,
    ],
    kept: [
      ...v.kept.map((k) => valueChange(k, mine.values[k], fresh.values[k])),
      ...rolls.kept,
      ...items.kept,
    ],
  };
}

const equalFields = (mine: Rec, fresh: Rec): Rec =>
  Object.fromEntries(Object.entries(fresh).filter(([k, x]) => k in mine && same(mine[k], x)));

function equalRows<T extends object>(
  mine: readonly T[],
  fresh: readonly T[],
  nameOf: (r: T) => string,
): T[] {
  const own = keyed(mine, nameOf);
  return [...keyed(fresh, nameOf)].flatMap(([key, f]) => {
    const row = own.get(key);
    return row ? [equalFields(row as Rec, f as Rec) as T] : [];
  });
}

/**
 * Ausgangsstand eines Bogens, der ihn nicht kennt (vor Version 1.5 gesetzt): Gleiches gilt als
 * unverändert, Fehlendes als nie dagewesen, Abweichendes als von Hand geändert.
 */
export const guessBase = (mine: SheetParts, fresh: SheetParts): SheetParts => ({
  values: equalFields(mine.values, fresh.values) as Character['values'],
  items: equalRows(mine.items, fresh.items, itemName),
  quickRolls: equalRows(mine.quickRolls, fresh.quickRolls, rollName),
});

/** Anteil der Kompendium-Werte, die der Bogen genauso trägt (0–1), ohne laufende Vorräte. */
export function sheetLikeness(mine: SheetParts, fresh: SheetParts): number {
  const keys = Object.keys(fresh.values).filter(
    (k) => !isRunning(VALUE_POOLS, k) && !blank(fresh.values[k]),
  );
  if (!keys.length) return 0;
  return keys.filter((k) => same(mine.values[k], fresh.values[k])).length / keys.length;
}
