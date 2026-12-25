import { SCALE_MAX_LENGTH } from '../upcast';
import { SPELL_SCHOOLS, type SpellSchool } from '../srd-spells/types';
import { joinWrapped, toLines, detectLang, type TextLine } from '../statblock/text';
import { classKeyOf } from '../levelup';
import {
  DICE_PATTERN,
  capital,
  flow,
  headIndex,
  lower,
  openParen,
  rollOf,
  toDiceText,
  toResult,
  type EntryGap,
  type EntryTextResult,
  type StatblockLang,
} from './result';

/**
 * Zauber aus eingefügtem Text: D&D 5e (Aufbau von 2014 und 2024, deutsch oder englisch) und die
 * Kurzform von Shadowdark („Tier 2, wizard“). Rettungswurf, Zustand und Schadensart liest das
 * Programm wie bei jedem eigenen Eintrag aus dem Text.
 */

const SCHOOL_WORDS: Record<SpellSchool, RegExp> = {
  abj: /abjuration|bann(?:magie|zauber)/i,
  con: /conjuration|beschwörung/i,
  div: /divination|erkenntnis|wahrsagung|weissagung/i,
  enc: /enchantment|verzauberung/i,
  evo: /evocation|hervorrufung/i,
  ill: /illusion/i,
  nec: /necromancy|nekromantie/i,
  tra: /transmutation|verwandlung/i,
};
const LEVEL =
  /(?<!\d)([1-9])(?:st|nd|rd|th)[- ]level|(?<!\p{L})level ([1-9])(?!\d)|(?<!\d)([1-9])\.\s*grad|(?<!\p{L})grad ([1-9])(?!\d)/iu;
const CANTRIP = /cantrip|zaubertrick/i;
const TIER = /^(?:tier|stufe|rang)\s+([1-5])\s*[,·]\s*(\p{L}[\p{L}\s,/]*)$/iu;
/** Längere Zeilen sind Fließtext, der einen Grad nur erwähnt. */
const LEVEL_LINE_MAX = 160;

const levelOf = (line: string): number | null => {
  const m = LEVEL.exec(line);
  if (m) return Number(m[1] ?? m[2] ?? m[3] ?? m[4]);
  return CANTRIP.test(line) ? 0 : null;
};
const schoolOf = (line: string): SpellSchool | null =>
  (Object.keys(SCHOOL_WORDS) as SpellSchool[]).find((k) => SCHOOL_WORDS[k].test(line)) ?? null;

const isLevelLine = (line: string): boolean =>
  TIER.test(line) ||
  (line.length <= LEVEL_LINE_MAX && levelOf(line) !== null && schoolOf(line) !== null);

const LABELS = {
  casting: 'Casting Time|Zeitaufwand|Zauberzeit|Wirkzeit',
  range: 'Range(?:/Area)?|Reichweite',
  components: 'Components?|Komponenten?',
  duration: 'Duration|Wirkungsdauer|Dauer',
  classes: 'Classes|Klassen',
} as const;
type Label = keyof typeof LABELS;
const ANY_LABEL = Object.values(LABELS).join('|');
/** Mehrere Angaben in einer Zeile (PDF-Spalten) trennen. */
const SPLIT = new RegExp(`(?<=\\S)\\s+(?=(?:${ANY_LABEL})\\s*:)`);
const FIELD = new RegExp(`^(${ANY_LABEL})\\s*:\\s*(.*)$`, 'i');

const labelOf = (word: string): Label =>
  (Object.keys(LABELS) as Label[]).find((k) => new RegExp(`^(?:${LABELS[k]})$`, 'i').test(word))!;

/** So viele Zeilen darf eine umgebrochene Angabe höchstens gehen. */
const WRAP_MAX = 6;

/** Angaben unter der Kennzeile; danach beginnt der Text. */
function readFields(lines: readonly TextLine[]): {
  fields: Partial<Record<Label, string>>;
  rest: TextLine[];
} {
  const all = lines.flatMap((l) =>
    FIELD.test(l.text)
      ? l.text.split(SPLIT).map((text, i) => ({ ...l, text, para: l.para && i === 0 }))
      : [l],
  );
  const fields: Partial<Record<Label, string>> = {};
  let i = 0;
  while (i < all.length) {
    const m = FIELD.exec(all[i]!.text);
    if (!m) break;
    const label = labelOf(m[1]!);
    if (fields[label] !== undefined) break;
    let value = m[2]!;
    i += 1;
    const next = all.slice(i, i + WRAP_MAX).findIndex((l) => FIELD.test(l.text));
    for (let n = 0; n < WRAP_MAX && i < all.length; n++) {
      // Bis zur nächsten Angabe gehört alles hierher, nach der letzten nur eine offene Klammer.
      if (next >= 0 ? n >= next : !openParen(value)) break;
      value = joinWrapped(value, all[i]!.text);
      i += 1;
    }
    fields[label] = value.trim();
  }
  return { fields, rest: all.slice(i) };
}

const WORDS = {
  de: { cantrip: 'Zaubertrick', casting: 'Zeitaufwand', parts: 'Komponenten', classes: 'Klassen' },
  en: { cantrip: 'Cantrip', casting: 'Casting time', parts: 'Components', classes: 'Classes' },
} as const;
const ORDINAL = ['', 'st', 'nd', 'rd'];
const grade = (level: number, lang: StatblockLang): string => {
  if (level === 0) return WORDS[lang].cantrip;
  return lang === 'de' ? `Grad ${level}` : `${level}${ORDINAL[level] ?? 'th'} level`;
};

/** Zeitaufwand für die Kurzinfo: eine Aktion ist der Normalfall und fehlt. */
function castingInfo(value: string, lang: StatblockLang): string {
  const short = value
    .split(/,|\s+(?:or|oder)\s+/i)[0]!
    .replace(/^(?:1|one|eine?)\s+(?=\S*(?:action|aktion))/i, '')
    .trim();
  if (!short || /^a[ck]tion$/i.test(short)) return '';
  return /a[ck]tion$/i.test(short) ? short : `${lower(WORDS[lang].casting)} ${short}`;
}

const durationInfo = (value: string): string =>
  /^(?:instantaneous|sofort|unmittelbar|augenblicklich)/i.test(value)
    ? ''
    : value.replace(/,?\s*(?:up to|bis zu|maximal|höchstens)\s+/i, (m) =>
        m.startsWith(',') ? ', ' : ' ',
      );

const RITUAL = /\britual/i;

/** Abschnitt über höhere Grade; seine Würfel gehören nicht zum Grundwurf. */
const HIGHER =
  /(?:^|\n|(?<=[.!?]\s))(?:at higher levels|using a higher-level spell slot|cantrip upgrade|auf höheren graden|(?:mit|bei) (?:einem )?höher\p{L}* (?:zauber)?(?:platz|grad)\p{L}*|(?:wirken|zauber) (?:auf|mit) höher\p{L}+ \p{L}+|zaubertrick-(?:aufwertung|verbesserung)|höhere (?:zauber)?grade)\s*[.:]/iu;
const GROWS = new RegExp(
  `(?:increases?|steigt|steigen|erhöh\\p{L}*|nimmt|nehmen|wächst)[^.\\n]{0,90}?(?:by|um)\\s+(${DICE_PATTERN})`,
  'iu',
);
/** „für je zwei Grade“: passt nicht zu einem Würfel je Grad. */
const EVERY_TWO = /every two|je zwei|jeweils zwei|every other/i;
const GROWS_SPAN = 200;

/** Zusatzwürfel je Grad bzw. Stufe. */
function scaleOf(text: string): string | undefined {
  const m = GROWS.exec(text);
  if (!m || EVERY_TWO.test(text.slice(m.index, m.index + GROWS_SPAN))) return undefined;
  return toDiceText(m[1]!).slice(0, SCALE_MAX_LENGTH);
}

/** Klassen hinter der Schule („(Sorcerer, Wizard)“), ohne „(ritual)“. */
const classesOf = (line: string): string =>
  [...line.matchAll(/\(([^)]*)\)/g)]
    .map((m) => m[1]!)
    .filter((s) => !RITUAL.test(s))
    .join(', ');

/** Schlüssel der genannten SRD-Klassen; Unbekanntes bleibt nur im Text. */
const classRefs = (names: string): string[] => [
  ...new Set(names.split(/,|\s(?:und|and)\s/i).flatMap((s) => classKeyOf(s) ?? [])),
];

/** Die Feldnamen verraten die Sprache auch bei kurzen Texten. */
const GERMAN_FIELD =
  /^(?:Zeitaufwand|Zauberzeit|Wirkzeit|Reichweite|Komponenten?|(?:Wirkungs)?dauer)\s*:/im;

export function parseSpellText(input: string): EntryTextResult | null {
  const lines = toLines(input);
  const plain = lines.map((l) => l.text).join('\n');
  const lang = GERMAN_FIELD.test(plain) ? 'de' : detectLang(plain);
  const at = headIndex(lines, isLevelLine, 5);
  if (at < 0) return null;
  let line = lines[at]!.text;
  let next = at + 1;
  if (openParen(line) && lines[next]) line = joinWrapped(line, lines[next++]!.text);
  const { fields, rest } = readFields(lines.slice(next));
  const names = lines.slice(0, at);
  const words = WORDS[lang];
  const duration = durationInfo(fields.duration ?? '');
  const body = flow(rest);
  const higher = HIGHER.exec(body)?.index ?? body.length;
  const gaps: EntryGap[] = [
    ...(fields.range ? [] : (['range'] as const)),
    ...(fields.duration ? [] : (['duration'] as const)),
  ];

  const tier = TIER.exec(line);
  if (tier) {
    const german = /^(?:stufe|rang)/i.test(line);
    const info = [capital(tier[2]!.trim()), lower(fields.range ?? ''), lower(duration)];
    return toResult(
      names,
      {
        ...{ kind: 'spell', system: 'shadowdark', level: Number(tier[1]) },
        meta: [`${german ? 'Stufe' : 'Tier'} ${tier[1]}`, ...info].filter(Boolean).join(' · '),
        text: body,
        roll: rollOf(body),
      },
      gaps,
    );
  }

  const level = levelOf(line)!;
  const casting = fields.casting ?? '';
  const castingShort = castingInfo(casting, lang);
  const ritual = RITUAL.test(line) || RITUAL.test(casting);
  const info = [castingShort, ritual ? 'Ritual' : '', fields.range ?? '', duration]
    .filter(Boolean)
    .map((s) => (lang === 'en' ? s.toLowerCase() : s))
    .join(', ');
  const classes = fields.classes ?? classesOf(line);
  const listed = classRefs(classes);
  // Auslöser einer Reaktion, Material und Klassen passen nicht in die Kurzinfo.
  const extras = [
    casting.includes(',') ? `${words.casting}: ${casting}` : '',
    fields.components ? `${words.parts}: ${fields.components}` : '',
    classes ? `${words.classes}: ${classes}` : '',
  ];
  const scale = scaleOf(body);
  return toResult(
    names,
    {
      ...{ kind: 'spell', level },
      meta: [grade(level, lang), SPELL_SCHOOLS[schoolOf(line)!][lang === 'de' ? 0 : 1], info]
        .filter(Boolean)
        .join(' · '),
      text: [body, ...extras].filter(Boolean).join('\n'),
      roll: rollOf(body.slice(0, higher)),
      ...(scale ? { scale } : {}),
      ...(listed.length ? { classes: listed } : {}),
    },
    gaps,
  );
}
