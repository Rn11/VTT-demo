/**
 * Kleine Markdown-Teilmenge für Handouts, Notizen, Kartennotizen und Tagebuch. Liefert einen Baum,
 * den `components/FormattedText.tsx` als React-Elemente zeichnet: kein HTML, keine Links ins Netz.
 * `[[…]]` verweist auf Eigenes am Tisch oder würfelt (shared/refs.ts), `![…](bild:…)` zeigt ein Bild
 * aus der eigenen Bibliothek (shared/textImages.ts), nie eine fremde Adresse.
 * Zeilenumbrüche bleiben erhalten, damit ältere Texte ohne Formatierung aussehen wie bisher.
 */

import { germanExpression, imageAt, refAt, type TextImage, type TextRef } from '@vtt/shared';

export type Inline =
  | { type: 'text'; text: string }
  | { type: 'strong'; children: Inline[] }
  | { type: 'em'; children: Inline[] }
  | { type: 'ref'; ref: TextRef }
  | { type: 'image'; image: TextImage };

export interface ListItem {
  children: Inline[];
  sub: ListBlock[];
}

export interface ListBlock {
  type: 'list';
  ordered: boolean;
  start: number;
  items: ListItem[];
}

export type Block =
  | { type: 'heading'; level: 1 | 2 | 3; children: Inline[] }
  | { type: 'paragraph'; children: Inline[] }
  | ListBlock
  | { type: 'table'; head: Inline[][]; rows: Inline[][][] }
  /** Zitat (`>`), dargestellt als Vorlesekasten. */
  | { type: 'readAloud'; children: Block[] }
  | { type: 'rule' };

/** Grenzen gegen absichtlich tief verschachtelte Texte (Spieler schreiben im Tagebuch mit). */
const MAX_INLINE_DEPTH = 4;
const MAX_LIST_DEPTH = 4;
const MAX_BOX_DEPTH = 2;
const MAX_COLUMNS = 12;
/** So viele Leerzeichen mehr als der Punkt darüber machen einen Unterpunkt. */
const SUB_INDENT = 2;

const HEADING = /^ {0,3}(#{1,3})[ \t]+(\S.*)$/;
const RULE = /^ {0,3}(?:-{3,}|\*{3,}|_{3,})[ \t]*$/;
const QUOTE = /^ {0,3}>[ \t]?/;
const LIST_ITEM = /^([ \t]*)(?:([-*•])|(\d{1,4})[.)])[ \t]+(\S.*)$/;
const DIVIDER_CELL = /^:?-+:?$/;
const WORD = /[\p{L}\p{N}]/u;
const ESCAPABLE = '\\*_#>|-.)[!';

// ---------- Text in der Zeile ----------

const isEscape = (s: string, i: number) =>
  s[i] === '\\' && i + 1 < s.length && ESCAPABLE.includes(s[i + 1]!);

const runLength = (s: string, i: number): number => {
  let end = i;
  while (s[end] === s[i]) end++;
  return end - i;
};

/** Beginn der schließenden Zeichen oder -1. `from` liegt hinter den öffnenden. */
function findClose(s: string, from: number, char: string, size: 1 | 2): number {
  for (let i = from; i < s.length; i++) {
    if (isEscape(s, i)) {
      i++;
      continue;
    }
    const whole = refAt(s, i) ?? imageAt(s, i);
    if (whole) {
      i += whole.length - 1;
      continue;
    }
    if (s[i] !== char) continue;
    const run = runLength(s, i);
    const fits = run === size || run === 3;
    const end = i + run;
    if (fits && /\S/.test(s[i - 1]!) && !WORD.test(s[end] ?? '')) return end - size;
    i = end - 1;
  }
  return -1;
}

export function parseInline(s: string, depth = 0): Inline[] {
  const out: Inline[] = [];
  let text = '';
  /** Schon erfolglos gesuchte Enden: hält die Laufzeit linear. */
  const missing = new Set<string>();
  const flush = () => {
    if (text) out.push({ type: 'text', text });
    text = '';
  };
  let i = 0;
  while (i < s.length) {
    if (isEscape(s, i)) {
      text += s[i + 1];
      i += 2;
      continue;
    }
    const ref = refAt(s, i);
    if (ref) {
      flush();
      out.push({ type: 'ref', ref });
      i += ref.length;
      continue;
    }
    const image = imageAt(s, i);
    if (image) {
      flush();
      out.push({ type: 'image', image });
      i += image.length;
      continue;
    }
    const char = s[i]!;
    if (char !== '*' && char !== '_') {
      text += char;
      i++;
      continue;
    }
    const run = runLength(s, i);
    const size = run === 1 ? 1 : 2;
    const key = `${char}${size}`;
    const opens =
      run <= 3 &&
      depth < MAX_INLINE_DEPTH &&
      !missing.has(key) &&
      /\S/.test(s[i + run] ?? ' ') &&
      !WORD.test(s[i - 1] ?? '');
    const close = opens ? findClose(s, i + run, char, size) : -1;
    if (close < 0) {
      if (opens) missing.add(key);
      text += s.slice(i, i + run);
      i += run;
      continue;
    }
    flush();
    out.push({
      type: size === 2 ? 'strong' : 'em',
      children: parseInline(s.slice(i + size, close), depth + 1),
    });
    i = close + size;
  }
  flush();
  return out;
}

// ---------- Blöcke ----------

/** Zellen einer Tabellenzeile; `\|` und der Strich in einem Verweis trennen nicht. */
function cells(line: string): string[] {
  const inner = line.trim().replace(/^\|/, '');
  const out: string[] = [];
  let cell = '';
  for (let i = 0; i < inner.length; i++) {
    const ref = refAt(inner, i);
    if (ref) {
      cell += inner.slice(i, i + ref.length);
      i += ref.length - 1;
    } else if (isEscape(inner, i)) {
      cell += inner[i]! + inner[i + 1]!;
      i++;
    } else if (inner[i] === '|') {
      out.push(cell.trim());
      cell = '';
    } else cell += inner[i];
  }
  if (cell.trim()) out.push(cell.trim());
  return out;
}

/** Spaltenzahl, wenn hier eine Tabelle beginnt (Kopfzeile, darunter `---|---`), sonst 0. */
function tableColumns(lines: string[], i: number): number {
  const divider = lines[i + 1];
  if (!lines[i]!.includes('|') || !divider?.includes('|')) return 0;
  const marks = cells(divider);
  if (marks.length > MAX_COLUMNS || !marks.every((c) => DIVIDER_CELL.test(c))) return 0;
  return cells(lines[i]!).length === marks.length ? marks.length : 0;
}

interface RawItem {
  indent: number;
  ordered: boolean;
  start: number;
  text: string;
}

function rawItem(line: string): RawItem | null {
  const m = LIST_ITEM.exec(line);
  if (!m || RULE.test(line)) return null;
  return {
    indent: m[1]!.replace(/\t/g, '    ').length,
    ordered: m[3] !== undefined,
    start: Number(m[3] ?? 1),
    text: m[4]!,
  };
}

function nestLists(items: RawItem[], depth = 0): ListBlock[] {
  const lists: ListBlock[] = [];
  let i = 0;
  while (i < items.length) {
    const item = items[i]!;
    let end = i + 1;
    while (end < items.length && items[end]!.indent >= item.indent + SUB_INDENT) end++;
    const nested = items.slice(i + 1, end);
    const flat = depth + 1 >= MAX_LIST_DEPTH;
    const entry: ListItem = {
      children: parseInline(item.text),
      sub: flat ? [] : nestLists(nested, depth + 1),
    };
    const extra = flat ? nested.map((n) => ({ children: parseInline(n.text), sub: [] })) : [];
    const last = lists.at(-1);
    if (last && last.ordered === item.ordered) last.items.push(entry, ...extra);
    else {
      const { ordered, start } = item;
      lists.push({ type: 'list', ordered, start, items: [entry, ...extra] });
    }
    i = end;
  }
  return lists;
}

/** Liest eine Liste ab Zeile `i`; Leerzeilen zwischen Punkten trennen nicht. */
function readList(lines: string[], i: number): { blocks: ListBlock[]; next: number } {
  const items: RawItem[] = [];
  let next = i;
  while (next < lines.length) {
    const item = rawItem(lines[next]!);
    if (item) {
      items.push(item);
      next++;
      continue;
    }
    const line = lines[next]!;
    if (line.trim()) {
      // Eingerückte Zeile direkt unter einem Punkt gehört dazu.
      if (!/^\s/.test(line) || !lines[next - 1]!.trim()) break;
      const last = items.pop()!;
      items.push({ ...last, text: `${last.text}\n${line.trim()}` });
      next++;
      continue;
    }
    let after = next;
    while (after < lines.length && !lines[after]!.trim()) after++;
    if (after >= lines.length || !rawItem(lines[after]!)) break;
    next = after;
  }
  return { blocks: nestLists(items), next };
}

function parseLines(lines: string[], boxes: number): Block[] {
  const out: Block[] = [];
  const isBox = (line: string) => boxes < MAX_BOX_DEPTH && QUOTE.test(line);
  const startsLine = (i: number) =>
    HEADING.test(lines[i]!) ||
    RULE.test(lines[i]!) ||
    isBox(lines[i]!) ||
    rawItem(lines[i]!) !== null;
  const startsBlock = (i: number) => startsLine(i) || tableColumns(lines, i) > 0;
  let i = 0;
  while (i < lines.length) {
    const line = lines[i]!;
    if (!line.trim()) {
      i++;
      continue;
    }
    const heading = HEADING.exec(line);
    if (heading) {
      const level = heading[1]!.length as 1 | 2 | 3;
      out.push({ type: 'heading', level, children: parseInline(heading[2]!.trimEnd()) });
      i++;
      continue;
    }
    if (RULE.test(line)) {
      out.push({ type: 'rule' });
      i++;
      continue;
    }
    if (isBox(line)) {
      const start = i;
      while (i < lines.length && QUOTE.test(lines[i]!)) i++;
      const inner = lines.slice(start, i).map((l) => l.replace(QUOTE, ''));
      out.push({ type: 'readAloud', children: parseLines(inner, boxes + 1) });
      continue;
    }
    if (rawItem(line)) {
      const { blocks, next } = readList(lines, i);
      out.push(...blocks);
      i = next;
      continue;
    }
    const columns = tableColumns(lines, i);
    if (columns > 0) {
      const head = cells(line).map((c) => parseInline(c));
      const rows: Inline[][][] = [];
      for (i += 2; i < lines.length && lines[i]!.includes('|') && !startsLine(i); i++)
        rows.push(
          cells(lines[i]!)
            .slice(0, columns)
            .map((c) => parseInline(c)),
        );
      out.push({ type: 'table', head, rows });
      continue;
    }
    const start = i;
    i++;
    while (i < lines.length && lines[i]!.trim() && !startsBlock(i)) i++;
    out.push({ type: 'paragraph', children: parseInline(lines.slice(start, i).join('\n')) });
  }
  return out;
}

export const parseMarkdown = (source: string): Block[] => parseLines(source.split(/\r\n|\r|\n/), 0);

// ---------- Nur Text (Vorschau in Listen, Suchtreffer) ----------

/** Lesbarer Text eines Verweises, wo es nichts zu klicken gibt. */
export const refText = (ref: TextRef): string =>
  ref.label ?? (ref.kind === 'link' ? ref.name : germanExpression(ref.expression));

const inlineText = (nodes: Inline[]): string =>
  nodes
    .map((n) => {
      if (n.type === 'text') return n.text;
      if (n.type === 'image') return n.image.alt;
      return n.type === 'ref' ? refText(n.ref) : inlineText(n.children);
    })
    .join('');

const listLines = (list: ListBlock): string[] =>
  list.items.flatMap((item) => [inlineText(item.children), ...item.sub.flatMap(listLines)]);

function blockLines(block: Block): string[] {
  switch (block.type) {
    case 'heading':
    case 'paragraph':
      return [inlineText(block.children)];
    case 'list':
      return listLines(block);
    case 'table':
      return [block.head, ...block.rows].map((row) => row.map(inlineText).join(' · '));
    case 'readAloud':
      return block.children.flatMap(blockLines);
    case 'rule':
      return [];
  }
}

/** Text ohne Formatierungszeichen. */
export const plainText = (source: string): string =>
  parseMarkdown(source).flatMap(blockLines).join('\n');
