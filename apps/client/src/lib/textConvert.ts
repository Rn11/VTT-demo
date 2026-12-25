import { REF_NAME_MAX, imageText, refAt, refKey } from '@vtt/shared';
import { ZIP_IMAGE_NAME, isImageKey } from './zipImages';

/**
 * Markdown aus anderen Programmen (vor allem Obsidian) in das übersetzen, was der Spieltisch zeigt
 * (`lib/markdown.ts`). Alle Muster haben feste Obergrenzen, damit große Dateien schnell bleiben.
 */

/** Weiteres aus dem Kopf der Datei; Verwaltung des anderen Programms interessiert am Tisch nicht. */
const HEAD_IGNORED =
  /^(title|titel|tags?|alias(es)?|css-?class(es)?|publish|created|updated|date)$/i;
const HEAD_KEY = /^([^\s:#>*-][^:]{0,59}):(?:[ \t]+(.*))?$/s;

export interface TextHead {
  /** `title:` aus dem Kopf, sonst leer. */
  title: string;
  /** Übrige Angaben (`volk: Elf`) als Liste. */
  facts: string;
  body: string;
}

function unquote(value: string): string {
  if (value.startsWith('"')) {
    try {
      const parsed: unknown = JSON.parse(value);
      if (typeof parsed === 'string') return parsed;
    } catch {
      // Kein sauberer Text in Anführungszeichen: unten nur die Zeichen entfernen.
    }
  }
  return value.replace(/^(["'])(.*)\1$/, '$2');
}

/** Wert samt Folgezeilen (Aufzählung, mehrzeiliger Text) in einer Zeile. */
function headValue(lines: readonly string[]): string {
  const [first = '', ...more] = lines.map((l) => l.trim());
  const start = /^[|>][+-]?$/.test(first) ? '' : unquote(first.replace(/^\[(.*)\]$/s, '$1'));
  const isList = more.some((l) => l.startsWith('- '));
  return [start, ...more.map((l) => unquote(l.replace(/^- /, '').trim()))]
    .filter(Boolean)
    .join(isList ? ', ' : ' ');
}

/**
 * Kopf (`---` … `---`) abtrennen. Beginnt der Block nicht mit einer Angabe `name: wert`, ist es
 * gewöhnlicher Text zwischen Trennlinien. Unverstandene Zeilen bleiben als Angabe erhalten.
 */
export function splitHead(text: string): TextHead {
  const none = { title: '', facts: '', body: text };
  if (!/^---[ \t]*\n/.test(text)) return none;
  const lines = text.split('\n');
  const end = lines.findIndex((l, i) => i > 0 && /^(---|\.\.\.)\s*$/.test(l));
  const head = lines.slice(1, end).filter((l) => l.trim() && !l.startsWith('#'));
  if (end < 0 || !HEAD_KEY.test(head[0] ?? '')) return none;
  const found: { key: string; lines: string[] }[] = [];
  for (const line of head) {
    const m = HEAD_KEY.exec(line);
    if (m) found.push({ key: unquote(m[1]!.trim()), lines: [m[2] ?? ''] });
    else if (/^(\s|- )/.test(line)) found.at(-1)!.lines.push(line);
    else found.push({ key: '', lines: [line] });
  }
  let title = '';
  const facts: string[] = [];
  for (const { key, lines: raw } of found) {
    const value = headValue(raw);
    if (!value) continue;
    if (/^(title|titel)$/i.test(key)) title = value;
    else if (!HEAD_IGNORED.test(key)) facts.push(key ? `- **${key}:** ${value}` : `- ${value}`);
  }
  const body = lines
    .slice(end + 1)
    .join('\n')
    .replace(/^\n+/, '');
  return { title, facts: facts.join('\n'), body };
}

export interface Uncommented {
  text: string;
  /** Ein Kommentar ohne Ende: Ab dort fehlt alles, wie Obsidian es verbirgt. */
  cut: boolean;
}

function removeBetween(text: string, open: string, close: string): Uncommented {
  let out = '';
  let at = 0;
  for (;;) {
    const from = text.indexOf(open, at);
    if (from < 0) return { text: out + text.slice(at), cut: false };
    out += text.slice(at, from);
    const to = text.indexOf(close, from + open.length);
    if (to < 0) return { text: out, cut: true };
    at = to + close.length;
  }
}

/** Kommentare sind für den Verfasser: In Handouts läsen sie sonst die Spieler. */
export function removeComments(source: string): Uncommented {
  const first = removeBetween(source, '%%', '%%');
  const second = removeBetween(first.text, '<!--', '-->');
  return { text: second.text, cut: first.cut || second.cut };
}

/** Klammern und Strich beendeten einen Verweis. */
export const refSafe = (name: string): string =>
  name.replace(/\[/g, '(').replace(/\]/g, ')').replace(/\|/g, '-');

/** Verweis auf eine eingelesene Datei, deren Name selbst `#` oder `/` enthält, sonst siehe unten. */
const targetName = (target: string, titles: ReadonlyMap<string, string>): string =>
  titles.has(refKey(target)) ? target.trim() : linkedName(target);

/** Letzter Teil eines Pfads ohne Überschrift, Absatzmarke und Endung `.md`. */
const linkedName = (target: string): string =>
  target
    .replace(/[#^].*$/, '')
    .replace(/^.*\//, '')
    .replace(/\.(md|markdown)$/i, '')
    .normalize('NFC')
    .trim();

const FILE_NAME = /\.(png|jpe?g|webp|gif|svg|avif|bmp|pdf|mp3|wav|ogg|m4a|mp4|webm|canvas|base)$/i;

/** Verweis auf einen Eintrag; `titles`: Dateiname (Schlüssel) → Titel am Tisch. */
function refTo(name: string, label: string, titles: ReadonlyMap<string, string>): string {
  const title = refSafe(titles.get(refKey(name)) ?? name).slice(0, REF_NAME_MAX);
  const shown = refSafe(label).trim().slice(0, REF_NAME_MAX);
  return shown && shown !== title ? `[[${title}|${shown}]]` : `[[${title}]]`;
}

/** Bild aus dem ZIP zu einer Angabe im Text; null = nicht dabei. */
export type ImageLookup = (target: string) => string | null;

/** Hinter dem Strich steht bei Obsidian die Breite (`300`, `300x200`), sonst eine Beschreibung. */
const IMAGE_SIZE = /^\s*\d{1,5}(x\d{1,5})?\s*$/;

function imageOr(target: string, label: string, imageOf: ImageLookup, text: string): string {
  const key = imageOf(target);
  if (!key) return text;
  const words = label.split('|').filter((part) => !IMAGE_SIZE.test(part));
  const name = linkedName(target).replace(ZIP_IMAGE_NAME, '');
  return imageText(key, words.join(' ').trim() || name);
}

const WIKI_LINK = /(!?)\[\[([^[\]\n]{1,400})\]\]/g;

const wikiLinks = (
  text: string,
  titles: ReadonlyMap<string, string>,
  imageOf: ImageLookup,
): string =>
  text.replace(WIKI_LINK, (raw: string, embed: string, inner: string) => {
    // Würfelknöpfe (`[[2W6+3]]`) versteht der Tisch schon.
    if (!embed && refAt(raw, 0)?.kind === 'roll') return raw;
    const bar = inner.indexOf('|');
    const target = (bar < 0 ? inner : inner.slice(0, bar)).replace(/\\$/, '');
    const label = bar < 0 ? '' : inner.slice(bar + 1);
    const name = targetName(target, titles);
    if (FILE_NAME.test(name))
      return embed ? imageOr(target, label, imageOf, `(${name})`) : label || name;
    // Sprung innerhalb derselben Datei: nur der Text.
    if (!name) return label || target.replace(/^[#^]+/, '');
    return refTo(name, label, titles);
  });

const MD_LINK =
  /(!?)\[([^[\]\n]{0,300})\]\([ \t]{0,3}<?([^()\s<>]{1,500})>?(?:[ \t]{1,3}"[^"\n]{0,200}")?[ \t]{0,3}\)/g;

function decoded(url: string): string {
  try {
    return decodeURIComponent(url);
  } catch {
    return url; // kein gültiges %-Zeichen: so lassen
  }
}

/** Links ins Netz bleiben lesbar, sind am Tisch aber bewusst nicht anklickbar. */
const mdLinks = (text: string, titles: ReadonlyMap<string, string>, imageOf: ImageLookup): string =>
  text.replace(MD_LINK, (raw: string, image: string, label: string, url: string) => {
    const web = /^(https?:\/\/|mailto:)/i.test(url);
    // Gerade erst aus `![[…]]` entstanden.
    if (image && isImageKey(url)) return raw;
    if (image) {
      const instead = `(${label || linkedName(decoded(url)) || url})`;
      return web ? instead : imageOr(decoded(url), label, imageOf, instead);
    }
    if (web) return label && label !== url ? `${label} (${url})` : url;
    const path = decoded(url);
    if (/\.(md|markdown)(#.*)?$/i.test(path)) return refTo(linkedName(path), label, titles);
    return label || linkedName(path);
  });

/** `1W20+3` und `dice: 1d20+3` (Würfel-Erweiterung für Obsidian) werden Würfelknöpfe. */
const inlineCode = (text: string): string =>
  text.replace(/(?<!`)`(?!`)([^`\n]{1,300})`(?!`)/g, (_raw, inner: string) => {
    const roll = `[[${inner.replace(/^\s*dice:\s*/i, '').trim()}]]`;
    return refAt(roll, 0)?.kind === 'roll' ? roll : inner;
  });

/** Schreibweisen, die der Tisch nicht kennt. */
const syntax = (text: string): string =>
  text
    .replace(/^( {0,3})#{4,6}(?=[ \t])/gm, '$1###')
    .replace(
      /^( {0,3}>[> \t]{0,20})\[!([\w-]{1,30})\][+-]?[ \t]*(.*)$/gm,
      (_raw, quote: string, _kind, title: string) =>
        title.trim() ? `${quote}**${title.trim()}**` : quote.trimEnd(),
    )
    .replace(/^([ \t]{0,40})\+(?=[ \t]+\S)/gm, '$1-')
    .replace(
      /^([ \t]{0,40}(?:[-*]|\d{1,4}[.)])[ \t]{1,4})\[([ xX])\](?=[ \t])/gm,
      (_raw, dot, mark) => (mark === ' ' ? `${dot}☐` : `${dot}☑`),
    )
    .replace(/(?<![\p{L}\p{N}=])==(?=\S)([^=\n]{1,300})(?<=\S)==(?![\p{L}\p{N}=])/gu, '**$1**')
    .replace(/(?<=\S)[ \t]\^[\w-]{1,40}$/gm, '');

/** Überschrift ganz oben, die nur den Titel wiederholt, entfällt. */
function dropTitleLine(text: string, title: string): string {
  const m = /^\s{0,20}#[ \t]+(.{1,300})(?:\n|$)/.exec(text);
  return m && refKey(refSafe(m[1]!)) === refKey(title) ? text.slice(m[0].length) : text;
}

export function convertText(
  text: string,
  title: string,
  titles: ReadonlyMap<string, string>,
  imageOf: ImageLookup = () => null,
): string {
  const linked = wikiLinks(dropTitleLine(text, title), titles, imageOf);
  return inlineCode(syntax(mdLinks(linked, titles, imageOf))).trim();
}

/** Zu lange Texte an Absätzen teilen; nichts geht verloren. */
export function splitBody(body: string, max: number): string[] {
  const parts: string[] = [];
  let rest = body;
  while (rest.length > max) {
    const head = rest.slice(0, max);
    const cut = ['\n\n', '\n', ' '].map((s) => head.lastIndexOf(s)).find((at) => at > max / 2);
    // Ohne Lücke hart trennen, aber kein Zeichenpaar (Emoji) zerreißen.
    const at = cut ?? (/[\uD800-\uDBFF]$/.test(head) ? max - 1 : max);
    parts.push(rest.slice(0, at).trimEnd());
    rest = rest.slice(at).replace(/^\s+/, '');
  }
  return rest || parts.length === 0 ? [...parts, rest] : parts;
}
