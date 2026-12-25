import { isDeepStrictEqual } from 'node:util';
import {
  HIT_DIE_SIZES,
  SHEET_LOG_CHANGES,
  SPELL_LEVEL_MAX,
  fieldKeys,
  getTemplate,
  hdSpentKey,
  publicItem,
  slotKey,
  slotMaxKey,
  type Character,
  type SheetChange,
  type SheetItem,
  type SheetItemBit,
  type SheetLogValue,
} from '@vtt/shared';

/**
 * Lesbarer Unterschied zweier Stände eines Bogens, je einmal für die SL und für Spieler. Die Fassung
 * der Spieler entsteht aus dem, was sie vom Bogen bekommen (`publicItem`): Die Wahrheit hinter
 * Unerkanntem kommt darin nicht vor.
 */

/** Bogen, wie ihn der Verlauf vergleicht; `form` = Name der Gestalt. */
export type SheetState = Pick<
  Character,
  'name' | 'templateId' | 'values' | 'custom' | 'quickRolls' | 'items' | 'conditions'
> & { form: string | null };

const TEXT_MAX = 120;
const short = (s: string): string => (s.length > TEXT_MAX ? `${s.slice(0, TEXT_MAX - 1)}…` : s);

/** Zähler neben den Feldern der Vorlage, die der Bogen anzeigt. */
const EXTRA_KEYS: readonly string[] = [
  ...Array.from({ length: SPELL_LEVEL_MAX }, (_, i) => [slotKey(i + 1), slotMaxKey(i + 1)]).flat(),
  ...HIT_DIE_SIZES.map(hdSpentKey),
];

/** Leer, nicht angekreuzt und „gab es nicht“ sehen im Bogen gleich aus. */
function shown(v: unknown): SheetLogValue {
  if (v === undefined || v === null || v === '' || v === false) return null;
  if (typeof v === 'number' || v === true) return v;
  return String(v);
}

/** So viel steht vor der ersten Abweichung noch da. */
const LEAD = 20;

/** Lange Texte: Ausschnitt ab der Stelle, an der sie sich unterscheiden. */
function excerpts(from: SheetLogValue, to: SheetLogValue): [SheetLogValue, SheetLogValue] {
  const [b, a] = [from, to].map((v) => (typeof v === 'string' ? v : ''));
  let at = 0;
  if (Math.max(b!.length, a!.length) > TEXT_MAX) while (at < b!.length && b![at] === a![at]) at++;
  const start = Math.max(0, at - LEAD);
  const cut = (v: SheetLogValue): SheetLogValue =>
    typeof v === 'string' ? `${start ? '…' : ''}${short(v.slice(start))}` : v;
  return [cut(from), cut(to)];
}

/** Gekürztes taugt nicht zum Vergleichen: Zwei Ausschnitte können gleich aussehen. */
const isCut = (v: SheetLogValue): boolean => typeof v === 'string' && /^…|…$/.test(v);

function fieldChanges(b: SheetState, a: SheetState): SheetChange[] {
  const fields = getTemplate(a.templateId).sections.flatMap((s) => s.fields.flatMap(fieldKeys));
  return [...new Set([...fields, ...EXTRA_KEYS])].flatMap((key): SheetChange[] => {
    const read = (c: SheetState) => shown(Object.hasOwn(c.values, key) ? c.values[key] : undefined);
    const [from, to] = [read(b), read(a)];
    if (from === to || (from !== null && to !== null && String(from) === String(to))) return [];
    const [before, after] = excerpts(from, to);
    return [{ t: 'field', key, from: before, to: after }];
  });
}

function customChanges(b: SheetState, a: SheetState): SheetChange[] {
  const change = (label: string, from: string | null, to: string | null): SheetChange => ({
    t: 'custom',
    label: short(label),
    from: from === null ? null : short(from),
    to: to === null ? null : short(to),
  });
  // Gleich viele Felder: an ihrer Stelle vergleichen, sonst nach Beschriftung.
  if (b.custom.length === a.custom.length)
    return a.custom.flatMap((x, i) => {
      const old = b.custom[i]!;
      if (old.label !== x.label)
        return [change(old.label, old.value, null), change(x.label, null, x.value)];
      return old.value === x.value ? [] : [change(x.label, old.value, x.value)];
    });
  const extra = (list: SheetState['custom'], other: SheetState['custom']) => {
    const left = [...other];
    return list.filter((x) => {
      const i = left.findIndex((o) => o.label === x.label && o.value === x.value);
      if (i >= 0) left.splice(i, 1);
      return i < 0;
    });
  };
  return [
    ...extra(b.custom, a.custom).map((x) => change(x.label, x.value, null)),
    ...extra(a.custom, b.custom).map((x) => change(x.label, null, x.value)),
  ];
}

export type Pair = [before: SheetItem, after: SheetItem];

/** Einträge beider Stände zuordnen: gleicher Name, sonst (umbenannt) gleiche Stelle. */
export function matchItems(
  b: readonly SheetItem[],
  a: readonly SheetItem[],
): { pairs: Pair[]; lost: SheetItem[]; gained: SheetItem[] } {
  const partner = new Map<number, number>();
  const used = new Set<number>();
  const pair = (fits: (old: SheetItem, it: SheetItem, i: number, j: number) => boolean) =>
    a.forEach((it, j) => {
      if (partner.has(j)) return;
      const i = b.findIndex((old, k) => !used.has(k) && fits(old, it, k, j));
      if (i < 0) return;
      used.add(i);
      partner.set(j, i);
    });
  const same = (x: SheetItem, y: SheetItem) => x.kind === y.kind && x.name === y.name;
  // Von mehreren Gleichnamigen gehören zuerst die unveränderten zusammen.
  pair(isDeepStrictEqual);
  pair(same);
  if (b.length === a.length) pair((old, it, i, j) => i === j && old.kind === it.kind);
  return {
    pairs: [...partner].sort(([x], [y]) => x - y).map(([j, i]) => [b[i]!, a[j]!]),
    lost: b.filter((_, i) => !used.has(i)),
    gained: a.filter((_, j) => !partner.has(j)),
  };
}

/** Name für den Verlauf; die SL liest die Wahrheit dahinter mit. */
const nameOf = (it: SheetItem): string =>
  it.secret?.real ? `${it.name} (${it.secret.real.name})` : it.name;

const usesText = (it: SheetItem): string =>
  it.usesMax === null ? '' : `${it.uses ?? it.usesMax}/${it.usesMax}`;

const NAMED: ReadonlySet<string> = new Set<keyof SheetItem>([
  ...(['name', 'qty', 'note', 'uses', 'usesMax'] as const),
  ...(['equipped', 'attuned', 'prepared', 'secret'] as const),
]);

/** Alles, was nicht einzeln genannt wird (Waffe, Rüstung, Magie, Wurf …). */
function otherStats(it: SheetItem): unknown {
  const rest = Object.entries(it).filter(([k]) => !NAMED.has(k));
  return { ...Object.fromEntries(rest), real: it.secret?.real };
}

function bitsOf([b, a]: Pair): SheetItemBit[] {
  const text = (prop: 'name' | 'qty' | 'uses', from: string, to: string): SheetItemBit[] =>
    from === to ? [] : [{ prop, from, to }];
  const flag = (prop: 'equipped' | 'attuned' | 'prepared'): SheetItemBit[] =>
    Boolean(b[prop]) === Boolean(a[prop]) ? [] : [{ prop, on: Boolean(a[prop]) }];
  return [
    ...text('name', nameOf(b), nameOf(a)),
    ...text('qty', String(b.qty), String(a.qty)),
    ...text('uses', usesText(b), usesText(a)),
    ...flag('equipped'),
    ...flag('attuned'),
    ...flag('prepared'),
    ...(b.note === a.note ? [] : [{ prop: 'note' } as const]),
    ...(isDeepStrictEqual(otherStats(b), otherStats(a)) ? [] : [{ prop: 'stats' } as const]),
  ];
}

function itemChanges(b: readonly SheetItem[], a: readonly SheetItem[]): SheetChange[] {
  const { pairs, lost, gained } = matchItems(b, a);
  const whole = (t: 'gain' | 'loss') => (it: SheetItem) =>
    ({ t, kind: it.kind, name: nameOf(it), qty: it.qty }) as const;
  return [
    ...lost.map(whole('loss')),
    ...gained.map(whole('gain')),
    ...pairs.flatMap((p): SheetChange[] => {
      const bits = bitsOf(p);
      return bits.length ? [{ t: 'item', kind: p[1].kind, name: nameOf(p[1]), bits }] : [];
    }),
  ];
}

/** Gerade erst verdeckt: Vorher stand an dieser Stelle der echte Name offen da. */
export interface Masked {
  kind: SheetItem['kind'];
  real: string;
  cover: string;
  /** Es gibt daneben noch einen offenen Gegenstand dieses Namens. */
  twin: boolean;
}

export function newlyMasked(b: readonly SheetItem[], a: readonly SheetItem[]): Masked[] {
  const known = new Set(b.flatMap((it) => (it.secret ? [it.secret.id] : [])));
  return a.flatMap((it, i): Masked[] => {
    const real = it.secret?.real?.name;
    const old = b[i];
    if (!it.secret || !real || known.has(it.secret.id) || !old || old.secret) return [];
    if (old.name !== real) return [];
    const twin = a.some((x) => !x.secret && x.kind === it.kind && x.name === real);
    return [{ kind: it.kind, real, cover: it.name, twin }];
  });
}

/**
 * Änderungen ohne den echten Namen. `start`: Hier kam der Gegenstand auf den Bogen, Älteres meint
 * einen anderen gleichen Namens.
 */
export function coverChanges(
  changes: readonly SheetChange[],
  m: Masked,
): { changes: SheetChange[]; start: boolean } {
  // Vorher ging einer dieses Namens verloren: Das war ein anderer, von da an bleibt alles stehen.
  if (changes.some((c) => c.t === 'loss' && c.kind === m.kind && c.name === m.real))
    return { changes: [...changes], start: true };
  let start = false;
  const out = changes.map((c): SheetChange => {
    if (c.t === 'gain' && c.kind === m.kind && c.name === m.real) {
      start = true;
      return { ...c, name: m.cover };
    }
    if (c.t !== 'item' || c.kind !== m.kind || c.name !== m.real) return c;
    const named = c.bits.some((x) => x.prop === 'name' && x.to === m.real);
    if (named) start = true;
    // Ein zweiter gleichen Namens: Ob dieser hier gemeint war, ist offen.
    if (m.twin && !named) return c;
    const bits = c.bits.map((x) =>
      x.prop === 'name' && x.to === m.real ? { ...x, to: m.cover } : x,
    );
    return { ...c, name: m.cover, bits };
  });
  return { changes: out, start };
}

const capped = (list: SheetChange[]): SheetChange[] =>
  list.length <= SHEET_LOG_CHANGES
    ? list
    : [...list.slice(0, SHEET_LOG_CHANGES), { t: 'more', count: list.length - SHEET_LOG_CHANGES }];

/** Unterschied von `b` nach `a` für die SL (`gm`) und für Spieler (`open`). */
export function sheetChanges(
  b: SheetState,
  a: SheetState,
): { gm: SheetChange[]; open: SheetChange[] } {
  // Die Gestalt tauscht den halben Bogen aus: Gemeint ist nur der Wechsel.
  if (b.form !== a.form) {
    const change: SheetChange[] = [{ t: 'form', from: b.form, to: a.form }];
    return { gm: change, open: change };
  }
  const conditions = [
    ...a.conditions.filter((x) => !b.conditions.includes(x)).map((x) => ({ x, on: true })),
    ...b.conditions.filter((x) => !a.conditions.includes(x)).map((x) => ({ x, on: false })),
  ].map(({ x, on }): SheetChange => ({ t: 'condition', condition: x, on }));
  const head: SheetChange[] = [
    ...(b.name === a.name ? [] : [{ t: 'name', from: b.name, to: a.name } as const]),
    ...fieldChanges(b, a),
    ...conditions,
  ];
  const tail: SheetChange[] = [
    ...customChanges(b, a),
    ...(isDeepStrictEqual(b.quickRolls, a.quickRolls) ? [] : [{ t: 'quickRolls' } as const]),
  ];
  const masked = newlyMasked(b.items, a.items);
  // Das Verdecken selbst: Für Spieler stand dort schon immer der Deckname.
  const before = b.items.map((it, i) =>
    masked.length && a.items[i]?.secret && masked.some((m) => m.real === it.name)
      ? a.items[i]!
      : it,
  );
  return {
    gm: capped([...head, ...itemChanges(b.items, a.items), ...tail]),
    open: capped([
      ...head,
      ...itemChanges(before.map(publicItem), a.items.map(publicItem)),
      ...tail,
    ]),
  };
}

/** Zwei Einträge über dieselben Felder als einer; null = geht nicht zusammen. */
export function chainFields(
  first: readonly SheetChange[],
  then: readonly SheetChange[],
): SheetChange[] | null {
  if (first.length !== then.length) return null;
  const out: SheetChange[] = [];
  for (const b of then) {
    const a = first.find((x) => x.t === 'field' && b.t === 'field' && x.key === b.key);
    if (a?.t !== 'field' || b.t !== 'field' || a.to !== b.from) return null;
    if ([a.from, a.to, b.to].some(isCut)) return null;
    if (a.from !== b.to) out.push({ ...a, to: b.to });
  }
  return out;
}
