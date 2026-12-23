import { parseDice, rollDice, type Rng } from './dice';
import type { RollTable, TableStep } from './tables';

/** Regeln der Zufallstabellen: Bereiche, Untertabellen `[Name]` und Würfel im Text (`2W6 Goblins`). */

/** So tief dürfen Untertabellen einander aufrufen („zweimal würfeln“ ruft sich selbst auf). */
export const MAX_TABLE_DEPTH = 5;
/** Höchstens so viele Würfe (Würfel und Untertabellen) je Ergebnis. */
export const MAX_TABLE_STEPS = 50;
export const MAX_RESULT_LENGTH = 2000;

export interface TableEntry {
  from: number;
  to: number;
  text: string;
}

export type TableIssue = 'partial' | 'overlap' | 'gap';

export interface TableLayout {
  entries: TableEntry[];
  /** Tragen die Zeilen eigene Zahlen? Sonst zählt die Zeilennummer. */
  ranged: boolean;
  /** Auffälligkeit, auf die der Editor hinweist. */
  issue: TableIssue | null;
}

// Nach dem Trennzeichen keine Ziffer: „10:30 Uhr“ und „2.5 m“ sind Text.
const RANGE_RE = /^(\d{1,4})(?:\s*[-–—]\s*(\d{1,4}))?\s*[:.)]\s*(?!\d)(.*)$/s;

/** `00` steht auf dem W100 für 100. */
export const rangeNumber = (s: string): number => (s === '00' ? 100 : Number(s));

/** Zeile mit Bereich (`1–3: Goblins`, `4. Nichts`), sonst null. */
export function parseRange(row: string): TableEntry | null {
  const m = RANGE_RE.exec(row);
  if (!m) return null;
  const from = rangeNumber(m[1]!);
  const to = m[2] === undefined ? from : rangeNumber(m[2]);
  const text = m[3]!.trim();
  return to < from || !text ? null : { from, to, text };
}

function rangeIssue(entries: readonly TableEntry[]): TableIssue | null {
  const sorted = [...entries].sort((a, b) => a.from - b.from);
  const pairs = sorted.slice(1).map((e, i) => ({ prev: sorted[i]!, e }));
  if (pairs.some(({ prev, e }) => e.from <= prev.to)) return 'overlap';
  return pairs.some(({ prev, e }) => e.from > prev.to + 1) ? 'gap' : null;
}

/** Bereiche gelten nur, wenn jede Zeile einen hat; sonst sind alle Zeilen gleich wahrscheinlich. */
export function tableLayout(rows: readonly string[]): TableLayout {
  const parsed = rows.map(parseRange);
  const found = parsed.filter((e): e is TableEntry => e !== null);
  if (rows.length > 0 && found.length === rows.length)
    return { entries: found, ranged: true, issue: rangeIssue(found) };
  return {
    entries: rows.map((text, i) => ({ from: i + 1, to: i + 1, text })),
    ranged: false,
    issue: found.length > 0 ? 'partial' : null,
  };
}

type Span = Pick<TableEntry, 'from' | 'to'>;

/** Belegte Zahlen ohne Überschneidungen, aufsteigend: jede Zahl zählt genau einmal. */
function coveredSpans(entries: readonly TableEntry[]): Span[] {
  return [...entries]
    .sort((a, b) => a.from - b.from)
    .reduce<Span[]>((spans, { from, to }) => {
      const last = spans.at(-1);
      if (!last || from > last.to) return [...spans, { from, to }];
      return [...spans.slice(0, -1), { from: last.from, to: Math.max(last.to, to) }];
    }, []);
}

const sizeOf = (s: Span): number => s.to - s.from + 1;

/** Zahl der Seiten, mit denen ohne eigenen Ausdruck gewürfelt wird (Lücken zählen nicht). */
export const autoSides = (entries: readonly TableEntry[]): number =>
  coveredSpans(entries).reduce((n, s) => n + sizeOf(s), 0);

/** Zeile zu einer gewürfelten Zahl; außerhalb aller Bereiche zählt der nächste darunter, sonst der niedrigste. */
export function indexForTotal(entries: readonly TableEntry[], total: number): number {
  const hit = entries.findIndex((e) => total >= e.from && total <= e.to);
  if (hit >= 0) return hit;
  return entries.reduce((best, e, i) => {
    const b = entries[best]!;
    const below = e.to < total;
    if (below !== b.to < total) return below ? i : best;
    return (below ? e.to > b.to : e.from < b.from) ? i : best;
  }, 0);
}

function pickAuto(entries: readonly TableEntry[], rng: Rng): { index: number; total: number } {
  let left = rng(autoSides(entries));
  for (const span of coveredSpans(entries)) {
    if (left <= sizeOf(span)) {
      const total = span.from + left - 1;
      return { index: indexForTotal(entries, total), total };
    }
    left -= sizeOf(span);
  }
  throw new Error('Zufallszahl außerhalb der Tabelle');
}

export type TableSource = Pick<RollTable, 'name' | 'rows' | 'dice' | 'images'> &
  Partial<Pick<RollTable, 'once' | 'used'>>;

/** Zeilen, die noch gezogen werden können (ohne „ohne Zurücklegen“ immer alle). */
export const openRows = (t: Pick<TableSource, 'rows' | 'once' | 'used'>): number[] =>
  t.rows.flatMap((_, i) => (t.once && t.used?.[i] ? [] : [i]));

/** So oft wird der eigene Würfel wiederholt, wenn er auf Abgehaktes fällt. */
const MAX_REROLLS = 100;

function pickRow(table: TableSource, entries: readonly TableEntry[], rng: Rng) {
  if (!table.dice) return pickAuto(entries, rng);
  const { total } = rollDice(table.dice, rng);
  return { index: indexForTotal(entries, total), total };
}

/** Zieht nur aus den offenen Zeilen; `index` zählt in der ganzen Tabelle. */
function pickOpenRow(
  table: TableSource,
  entries: readonly TableEntry[],
  open: readonly number[],
  rng: Rng,
) {
  if (open.length === entries.length) return pickRow(table, entries, rng);
  if (table.dice)
    for (let i = 0; i < MAX_REROLLS; i++) {
      const hit = pickRow(table, entries, rng);
      if (open.includes(hit.index)) return hit;
    }
  // Ohne eigenen Würfel, oder die offenen Zeilen sind mit ihm kaum erreichbar.
  const { index, total } = pickAuto(
    open.map((i) => entries[i]!),
    rng,
  );
  return { index: open[index]!, total };
}

/** Untertabelle oder Ausdruck in Klammern, sonst Würfel mit Anzahl; ein bloßes „W20“ bleibt Text. */
const TOKEN_RE =
  /\[([^[\]]{1,80})\]|(?<![\p{L}\d])\d{1,3}[dw](?:\d{1,4}|%)(?:k[hl]?\d+|r\d+|!)*(?:[+\-−*×]\d+(?:[dw]\d+)?)*(?![\p{L}\d])/giu;

const sameName = (a: string, b: string): boolean =>
  a.trim().toLocaleLowerCase('de') === b.trim().toLocaleLowerCase('de');

export const findTable = <T extends { name: string }>(
  tables: readonly T[],
  name: string,
): T | undefined => tables.find((x) => sameName(x.name, name));

function isDiceText(text: string): boolean {
  if (!/[dw][\d%]/i.test(text)) return false;
  try {
    parseDice(text);
    return true;
  } catch {
    return false; // kein Würfelausdruck: bleibt als Text stehen
  }
}

/** Gültiger Ausdruck für das Feld „Würfel“ einer Tabelle; leer = automatisch. */
export const isTableDice = (text: string): boolean => text === '' || isDiceText(text);

/** Namen in eckigen Klammern, zu denen es keine Tabelle gibt. */
export function missingTables(
  rows: readonly string[],
  tables: readonly { name: string }[],
): string[] {
  const names = rows.flatMap((r) => [...r.matchAll(TOKEN_RE)].flatMap((m) => m[1] ?? []));
  return [...new Set(names)].filter((n) => !findTable(tables, n) && !isDiceText(n));
}

export interface TableOutcome {
  index: number;
  text: string;
  image: string | null;
  steps: TableStep[];
}

/** Gezogene Zeile einer Tabelle ohne Zurücklegen. */
export interface TableDraw<T> {
  table: T;
  index: number;
}

/**
 * Würfelt auf einer Tabelle und löst Würfel und Untertabellen im Text auf. `drawn` nennt die Zeilen,
 * die danach abzuhaken sind; innerhalb eines Wurfs kommt keine davon doppelt. Die Tabelle braucht
 * mindestens eine offene Zeile (oder `fixedIndex`).
 */
export function rollOnTable<T extends TableSource>(
  table: T,
  all: readonly T[],
  rng: Rng,
  fixedIndex?: number,
): TableOutcome & { drawn: TableDraw<T>[] } {
  const steps: TableStep[] = [];
  const drawn: TableDraw<T>[] = [];
  const openIn = (source: T) =>
    openRows(source).filter(
      (i) => !drawn.some((d) => sameName(d.table.name, source.name) && d.index === i),
    );
  let image: string | null = null;

  const resolve = (source: T, depth: number, fixed?: number) => {
    const { entries } = tableLayout(source.rows);
    const { index, total } =
      fixed === undefined
        ? pickOpenRow(source, entries, openIn(source), rng)
        : { index: fixed, total: null };
    if (total !== null) steps.push({ label: source.name, total, dice: false });
    if (source.once) drawn.push({ table: source, index });
    // Das Bild der äußeren Zeile geht vor, sonst zählt das erste einer Untertabelle.
    image ??= source.images[index] ?? null;
    const text = entries[index]!.text.replace(TOKEN_RE, (raw: string, ref?: string) => {
      if (steps.length >= MAX_TABLE_STEPS) return raw;
      const sub = ref === undefined ? undefined : findTable(all, ref);
      if (sub)
        return depth < MAX_TABLE_DEPTH && openIn(sub).length > 0
          ? resolve(sub, depth + 1).text
          : raw;
      const expression = ref ?? raw;
      if (!isDiceText(expression)) return raw;
      const roll = rollDice(expression, rng);
      steps.push({ label: roll.expression, total: roll.total, dice: true });
      return String(roll.total);
    });
    return { index, text };
  };

  const { index, text } = resolve(table, 1, fixedIndex);
  return { index, text: text.slice(0, MAX_RESULT_LENGTH), image, steps, drawn };
}

/**
 * Werte je Zeile (Bilder, Haken) nach einer Textänderung wieder zuordnen: gleicher Text behält seinen.
 * Geänderte Zeilen erben der Reihe nach von den alten Zeilen an derselben Stelle (nach derselben
 * unveränderten Zeile), solange dort keine weggefallen ist.
 */
export function alignRowValues<T>(
  oldRows: readonly string[],
  oldValues: readonly T[],
  newRows: readonly string[],
  empty: T,
): T[] {
  const used = new Set<number>();
  const matches = newRows.map((row) => {
    const i = oldRows.findIndex((old, k) => !used.has(k) && old === row);
    if (i >= 0) used.add(i);
    return i;
  });
  return matches.map((match, i) => {
    if (match >= 0) return oldValues[match] ?? empty;
    let start = i;
    while (start > 0 && matches[start - 1]! < 0) start--;
    let end = i + 1;
    while (end < matches.length && matches[end]! < 0) end++;
    const oldStart = start > 0 ? matches[start - 1]! + 1 : 0;
    let oldEnd = oldStart;
    while (oldEnd < oldRows.length && !used.has(oldEnd)) oldEnd++;
    const from = oldStart + i - start;
    return from < oldEnd && oldEnd - oldStart <= end - start ? (oldValues[from] ?? empty) : empty;
  });
}

export const alignImages = (
  oldRows: readonly string[],
  oldImages: readonly (string | null)[],
  newRows: readonly string[],
): (string | null)[] => alignRowValues(oldRows, oldImages, newRows, null);
