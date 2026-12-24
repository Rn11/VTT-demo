import { headingOf, isSpellLine, sectionOf, type Heading, type StatblockSection } from './headings';
import { joinWrapped, type StatblockLang, type TextLine } from './text';

/** Merkmale, Aktionen usw. nach dem Kopf: Zeilen zu Einträgen „Name. Text“ zusammensetzen. */

export interface BodyEntry {
  section: StatblockSection;
  name: string;
  text: string;
}

export interface Body {
  entries: BodyEntry[];
  /** Einleitung der legendären Aktionen bzw. des Horts. */
  intro: Partial<Record<StatblockSection, string>>;
  /** Hortaktionen ohne Namen (Aufzählung). */
  lair: string[];
  unknown: string[];
}

/** Satz zu Ende; „(2W6)“ am Zeilenende ist es nicht. */
const SENTENCE_END = /[.!?…][)”“"»]*$/;

export function readBody(lines: readonly TextLine[], lang: StatblockLang): Body {
  const entries: BodyEntry[] = [];
  const intro: Partial<Record<StatblockSection, string>> = {};
  const lair: string[] = [];
  const unknown: string[] = [];
  let section: StatblockSection = 'traits';
  let open: BodyEntry | null = null;
  let inList = false;

  /** Zeile ohne offenen Eintrag: Einleitung, Hort-Aufzählung oder Unbekanntes. */
  const loose = ({ text, bullet, para }: TextLine) => {
    if (section === 'lair' && (bullet || (lair.length > 0 && para))) lair.push(text);
    else if (section === 'lair' && lair.length > 0) lair.push(joinWrapped(lair.pop()!, text));
    else if (section === 'legendary' || section === 'lair')
      intro[section] = joinWrapped(intro[section] ?? '', text);
    else if (unknown.length > 0 && !para) unknown.push(joinWrapped(unknown.pop()!, text));
    else unknown.push(text);
  };

  for (const line of lines) {
    const next = sectionOf(line.text);
    if (next) {
      section = next;
      open = null;
      inList = false;
      if (next === 'other') unknown.push(line.text);
      continue;
    }
    if (section === 'other') {
      loose(line);
      continue;
    }
    const mayStart: boolean =
      !open || inList || line.para || !open.text || SENTENCE_END.test(open.text);
    const heading: Heading | null = mayStart ? headingOf(line.text, lang) : null;
    if (heading) {
      open = { section, name: heading.name, text: heading.rest };
      entries.push(open);
      inList = false;
    } else if (!open) {
      loose(line);
    } else if (line.bullet || isSpellLine(line.text)) {
      open.text = `${open.text}\n${line.text}`;
      inList = true;
    } else {
      open.text = joinWrapped(open.text, line.text);
    }
  }
  return { entries, intro, lair, unknown };
}
