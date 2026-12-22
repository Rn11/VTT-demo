/** Knöpfe über dem Textfeld: fügen die Zeichen für die Formatierung ein (siehe `markdown.ts`). */

export type FormatKind = 'bold' | 'italic' | 'heading' | 'list' | 'table' | 'readAloud';

export interface TextEdit {
  text: string;
  start: number;
  end: number;
}

const WRAP: Partial<Record<FormatKind, string>> = { bold: '**', italic: '*' };
const PREFIX: Partial<Record<FormatKind, string>> = {
  heading: '## ',
  list: '- ',
  readAloud: '> ',
};

/** Zeilenzeichen (Überschrift, Liste, Kasten), hinter denen die Auszeichnung beginnt. */
const LINE_START = /^\s*(?:(?:#{1,3}|[-*•>]|\d{1,4}[.)])\s+)*/;

const starsBefore = (s: string) => /\**$/.exec(s)![0].length;
const starsAfter = (s: string) => /^\**/.exec(s)![0].length;

/** Umschließen die Sterne die Auswahl schon mit genau dieser Auszeichnung? */
const isWrapped = (before: string, after: string, mark: string): boolean => {
  const stars = Math.min(starsBefore(before), starsAfter(after));
  return mark.length === 2 ? stars >= 2 : stars === 1 || stars === 3;
};

/** Auswahl einfassen oder die Zeichen wieder entfernen; Leerraum am Rand bleibt außen. */
function wrap({ text, start, end }: TextEdit, mark: string): TextEdit {
  const picked = text.slice(start, end);
  if (picked.includes('\n')) {
    // Auszeichnung gilt nur innerhalb eines Blocks: jede Zeile für sich einfassen.
    const changed = picked
      .split('\n')
      .map((line) => {
        const lead = LINE_START.exec(line)![0];
        const rest = line.slice(lead.length).trimEnd();
        return rest ? lead + mark + rest + mark : line;
      })
      .join('\n');
    return {
      text: text.slice(0, start) + changed + text.slice(end),
      start,
      end: start + changed.length,
    };
  }
  const from = start + (picked.length - picked.trimStart().length);
  const to = Math.max(from, end - (picked.length - picked.trimEnd().length));
  const before = text.slice(0, from);
  const after = text.slice(to);
  const inner = text.slice(from, to);
  const n = mark.length;
  if (isWrapped(before, after, mark))
    return { text: before.slice(0, -n) + inner + after.slice(n), start: from - n, end: to - n };
  return { text: before + mark + inner + mark + after, start: from + n, end: to + n };
}

/** Zeichen vor jede ausgewählte Zeile setzen, oder entfernen, wenn alle es schon haben. */
function prefixLines({ text, start, end }: TextEdit, prefix: string): TextEdit {
  const from = start === 0 ? 0 : text.lastIndexOf('\n', start - 1) + 1;
  // Auswahl bis hinter den Umbruch: die Folgezeile gehört nicht dazu.
  const last = end > start && text[end - 1] === '\n' ? end - 1 : end;
  const next = text.indexOf('\n', last);
  const to = next < 0 ? text.length : next;
  const lines = text.slice(from, to).split('\n');
  const all = lines.every((l) => l.startsWith(prefix));
  const changed = lines.map((l) => (all ? l.slice(prefix.length) : prefix + l)).join('\n');
  const caret = from + changed.length;
  return {
    text: text.slice(0, from) + changed + text.slice(to),
    start: start === end ? caret : from,
    end: caret,
  };
}

/** Leere Tabelle in eigenen Zeilen, erste Kopfzelle ausgewählt. */
function insertTable({ text, end }: TextEdit, columnName: string): TextEdit {
  const before = text.slice(0, end);
  const gap = before === '' || before.endsWith('\n\n') ? '' : before.endsWith('\n') ? '\n' : '\n\n';
  const table = `| ${columnName} | ${columnName} |\n| --- | --- |\n|  |  |\n`;
  const start = end + gap.length + 2;
  return { text: before + gap + table + text.slice(end), start, end: start + columnName.length };
}

export function applyFormat(edit: TextEdit, kind: FormatKind, columnName: string): TextEdit {
  const mark = WRAP[kind];
  if (mark) return wrap(edit, mark);
  const prefix = PREFIX[kind];
  return prefix ? prefixLines(edit, prefix) : insertTable(edit, columnName);
}
