import {
  FOLDER_MAX,
  TEXT_BODY_MAX,
  TEXT_IMPORT_BYTES,
  TEXT_IMPORT_MAX,
  TEXT_TITLE_MAX,
  refKey,
  type Handout,
  type LoreEntry,
  type Note,
  type TextEntry,
  type TextTarget,
} from '@vtt/shared';
import { convertText, refSafe, removeComments, splitBody, splitHead } from './textConvert';
import type { TextFile } from './textFiles';
import { findImage, type ZipImage } from './zipImages';

/** Aus gelesenen Dateien Einträge für den Server machen (#234). */

export type TextChoice = TextTarget | 'skip';

const words = (list: string) => new Set(list.split(' '));
/** Ordnernamen, die verraten, was darin liegt (deutsch und englisch). */
const HINTS: [TextTarget, ReadonlySet<string>][] = [
  ['handout', words('handout handouts')],
  [
    'person',
    words('person personen people npc npcs nsc nscs sc pc pcs charaktere characters figuren leute'),
  ],
  ['place', words('ort orte place places location locations schauplatze gegenden regionen')],
];

/** Vorschlag je Datei; der unterste passende Ordner zählt. */
export function guessTarget(dirs: readonly string[]): TextTarget {
  for (const dir of [...dirs].reverse()) {
    const parts = refKey(dir).split(/[^\p{L}\p{N}]+/u);
    const hint = HINTS.find(([, names]) => parts.some((p) => names.has(p)));
    if (hint) return hint[0];
  }
  return 'note';
}

/** Verschachtelte Ordner werden einer: „Kapitel 1 / Orte“; zu lang nur der unterste. */
export function folderOf(dirs: readonly string[]): string {
  const clean = dirs.map((d) => d.trim()).filter(Boolean);
  const full = clean.join(' / ');
  return full.length <= FOLDER_MAX ? full : clean.at(-1)!.slice(0, FOLDER_MAX).trim();
}

export interface Existing {
  notes: Record<string, Pick<Note, 'title' | 'folder'>>;
  handouts: Record<string, Pick<Handout, 'title' | 'folder'>>;
  lore: Record<string, Pick<LoreEntry, 'name'>>;
}

const isLore = (target: TextTarget) => target === 'person' || target === 'place';

const sameKey = (target: TextTarget, title: string, folder: string): string =>
  isLore(target) ? `lore|${refKey(title)}` : `${target}|${folder}|${refKey(title)}`;

function existingKeys({ notes, handouts, lore }: Existing): Set<string> {
  return new Set([
    ...Object.values(notes).map((n) => sameKey('note', n.title, n.folder)),
    ...Object.values(handouts).map((h) => sameKey('handout', h.title, h.folder)),
    ...Object.values(lore).map((e) => sameKey('person', e.name, '')),
  ]);
}

const partTitle = (title: string, i: number): string => {
  const suffix = ` (${i + 1})`;
  return i === 0 ? title : title.slice(0, TEXT_TITLE_MAX - suffix.length) + suffix;
};

interface Converted {
  body: string;
  cut: boolean;
}

interface PreparedText {
  file: TextFile;
  title: string;
  /** Umgewandelt je Verwendung, erst bei Bedarf und nur einmal. */
  convert: (forPlayers: boolean) => Converted;
}

/** Titel und Verweise hängen nur an den Dateien: einmal bestimmen, dann wählen lassen. */
export function prepareTexts(
  files: readonly TextFile[],
  images: readonly ZipImage[] = [],
): PreparedText[] {
  const read = files.map((file) => {
    const head = splitHead(file.text);
    const title = refSafe(head.title || file.name)
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, TEXT_TITLE_MAX)
      .trim();
    return { file, head, title: title || '?' };
  });
  // Auch für Ausgelassenes: Der Verweis soll auf den Eintrag zeigen, den es am Tisch schon gibt.
  // Dateinamen gehen vor; Titel daneben, weil gesicherte Notizen auf Titel verweisen.
  const titles = new Map([
    ...read.map((r) => [refKey(r.title), r.title] as const),
    ...read.map((r) => [refKey(r.file.name), r.title] as const),
  ]);
  return read.map(({ file, head, title }) => {
    const done = new Map<boolean, Converted>();
    const imageOf = findImage(images, file);
    const run = (forPlayers: boolean): Converted => {
      if (!forPlayers) {
        const text = convertText(head.body, title, titles, imageOf);
        return { body: [head.facts, text].filter(Boolean).join('\n\n'), cut: false };
      }
      // Handouts lesen später die Spieler: ohne Kommentare und ohne den Kopf der Datei.
      const { text, cut } = removeComments(head.body);
      return { body: convertText(text, title, titles, imageOf), cut };
    };
    const convert = (forPlayers: boolean): Converted => {
      const result = done.get(forPlayers) ?? run(forPlayers);
      done.set(forPlayers, result);
      return result;
    };
    return { file, title, convert };
  });
}

export interface TextBuild {
  entries: TextEntry[];
  /** Ausgelassen, weil es am Tisch schon einen gleichnamigen Eintrag gibt. */
  known: number;
  /** Handouts, denen ab einem Kommentar ohne Ende der Rest fehlt. */
  cut: string[];
}

export function buildEntries(
  texts: readonly PreparedText[],
  choiceOf: (file: TextFile) => TextChoice,
  existing: Existing,
  skipKnown: boolean,
): TextBuild {
  const taken = existingKeys(existing);
  const cut: string[] = [];
  let known = 0;
  const entries = texts.flatMap(({ file, title, convert }): TextEntry[] => {
    const target = choiceOf(file);
    if (target === 'skip') return [];
    const folder = isLore(target) ? '' : folderOf(file.dirs);
    if (skipKnown && taken.has(sameKey(target, title, folder))) {
      known += 1;
      return [];
    }
    const text = convert(target === 'handout');
    if (text.cut) cut.push(title);
    return splitBody(text.body, TEXT_BODY_MAX).map((part, i) => ({
      target,
      title: partTitle(title, i),
      folder,
      body: part,
    }));
  });
  return { entries, known, cut };
}

/** Was der Server nicht annähme; null = passt. */
export function importLimit(entries: readonly TextEntry[]): 'count' | 'size' | null {
  if (entries.length > TEXT_IMPORT_MAX) return 'count';
  const bytes = new TextEncoder().encode(JSON.stringify({ entries })).length;
  return bytes > TEXT_IMPORT_BYTES ? 'size' : null;
}
