import { ABILITY_KEYS, abilityMod, type MonsterStats, type Portrait } from '../compendium';
import { creatureKind, type CreatureKind } from '../creature-kind';
import { parseDamageTypes, type DamageType } from '../damage';
import { FT_TO_M } from '../range';
import { parseBonuses } from './bonuses';
import { headingOf, sectionOf } from './headings';
import { joinWrapped, titleCase, toDice, type StatblockLang, type TextLine } from './text';

/** Kopf eines D&D-Werteblocks: Name, Art und die beschrifteten Zeilen bis zum HG. */

const FIELDS = {
  ac: 'Armor Class|AC|Rüstungsklasse|RK',
  init: 'Initiative',
  hp: 'Hit Points|HP|Trefferpunkte|TP',
  speed: 'Speed|Bewegungsrate|Geschwindigkeit|Bewegung',
  abilities: 'STR|STÄ|ST|Strength|Stärke',
  saves: 'Saving Throws|Saves|Rettungswürfe',
  skills: 'Skills|Fertigkeiten',
  vulnerable:
    '(?:Damage )?Vulnerabilities|Schadensanfälligkeiten|Schadensempfindlichkeiten|Anfälligkeiten|Verwundbarkeiten',
  resist: '(?:Damage )?Resistances|Schadensresistenzen|Resistenzen',
  immune: '(?:Damage )?Immunities|Schadensimmunitäten|Immunitäten',
  conditions: 'Condition Immunities|Zustandsimmunitäten',
  senses: 'Senses|Sinne',
  languages: 'Languages|Sprachen',
  cr: 'Challenge Rating|Challenge|CR|Herausforderungsgrad|Herausforderung|HG',
  prof: 'Proficiency Bonus|PB|Übungsbonus',
  gear: 'Gear|Ausrüstung',
} as const;
type FieldKey = keyof typeof FIELDS;
type Fields = Partial<Record<FieldKey, string>>;

const FIELD_RES = (Object.entries(FIELDS) as [FieldKey, string][]).map(
  ([key, names]) => [key, new RegExp(`^(?:${names})(?![\\p{L}-])\\s*:?\\s*(.*)$`, 'iu')] as const,
);

function fieldOf(line: string): { key: FieldKey; value: string } | null {
  if (!/^\p{Lu}/u.test(line)) return null;
  for (const [key, re] of FIELD_RES) {
    const m = re.exec(line);
    if (m) return { key, value: key === 'abilities' ? line : m[1]! };
  }
  return null;
}

/** Felder mit genau einem Wert: danach beginnen die Merkmale. */
const ONE_LINE: readonly FieldKey[] = ['cr', 'prof', 'init'];
const openParen = (s: string) => s.lastIndexOf('(') > s.lastIndexOf(')');

/** Merkmal, dessen Name mit einem Feldnamen beginnt (Feldwerte tragen Zahlen oder Kommas). */
function isTraitStart(line: string, lang: StatblockLang): boolean {
  const h = headingOf(line, lang);
  return (
    !!h && h.rest !== '' && /\s/.test(h.name) && !/\d/.test(h.name) && line[h.name.length] === '.'
  );
}

export interface RawHeader {
  /** Zeilen vor dem ersten Feld (Name, Art). */
  top: string[];
  fields: Fields;
  /** Erste Zeile nach dem Kopf. */
  next: number;
}

export function readHeader(lines: readonly TextLine[], lang: StatblockLang): RawHeader {
  const top: string[] = [];
  const fields: Fields = {};
  let current: FieldKey | null = null;
  let i = 0;
  for (; i < lines.length; i++) {
    const { text } = lines[i]!;
    if (sectionOf(text)) break;
    // „Initiative Advantage. …“ ist ein Merkmal, kein Feld.
    if (fields.ac && fields.hp && isTraitStart(text, lang)) break;
    const field = fieldOf(text);
    if (field && fields[field.key] === undefined) {
      current = field.key;
      fields[current] = field.value;
      continue;
    }
    if (!current) {
      top.push(text);
      continue;
    }
    const value: string = fields[current]!;
    const complete = ONE_LINE.includes(current) && value !== '' && !openParen(value);
    if (complete || (fields.ac && fields.hp && headingOf(text, lang))) break;
    fields[current] = joinWrapped(value, text);
  }
  return { top, fields, next: i };
}

const SIZE_LINE =
  /^(?:tiny|small|medium|large|huge|gargantuan|winzige?|kleine?|mittelgroße?|große?|riesige?|gigantische?)[rs]?(?![\p{L}])/iu;

interface Title {
  name: string;
  type: string;
  alignment: string;
  unknown: string[];
}

function readTitle(top: readonly string[]): Title {
  const at = top.findIndex((l, i) => (i > 0 || top.length === 1) && SIZE_LINE.test(l));
  if (at < 0)
    return { name: titleCase(top[0] ?? ''), type: '', alignment: '', unknown: top.slice(1) };
  // Letztes Komma außerhalb von Klammern trennt Art und Gesinnung.
  const wrapped = !/,(?![^(]*\))/.test(top[at]!) && at + 1 < top.length;
  const line = wrapped ? joinWrapped(top[at]!, top[at + 1]!) : top[at]!;
  const comma = [...line.matchAll(/,(?![^(]*\))/g)].at(-1)?.index ?? line.length;
  return {
    name: titleCase(top[at - 1] ?? ''),
    type: line.slice(0, comma).trim(),
    alignment: line.slice(comma + 1).trim(),
    unknown: [...top.slice(0, Math.max(0, at - 1)), ...top.slice(at + (wrapped ? 2 : 1))],
  };
}

const DISTANCE = /(\d+(?:[.,]\d+)?)\s*(ft\.?|feet|foot|fuß|m(?:eter)?)(?![\p{L}])/iu;

function metersIn(text: string): number | null {
  const m = DISTANCE.exec(text);
  if (!m) return null;
  const n = Number(m[1]!.replace(',', '.'));
  return /^m/i.test(m[2]!) ? n : Math.round(n * FT_TO_M * 10) / 10;
}

/** „40 ft., climb 40 ft.“ → 12 m und „climb 40 ft“. */
function readSpeed(text: string): { speed: number | null; speedNote: string } {
  const parts = text
    .split(/[,;](?!\d)\s*/)
    .map((p) => p.trim())
    .filter(Boolean);
  const walk = parts.findIndex((p) => /^(?:walk|gehen|zu fuß)?\s*\d/i.test(p));
  const note = parts
    .filter((_, i) => i !== walk)
    .map((p) => p.replace(/(ft|m)\./g, '$1').replace(/^fliegend?\s+(?:bis\s+)?(?=\d)/i, 'Fliegen '))
    .join(', ');
  const speed = walk >= 0 ? metersIn(parts[walk]!) : null;
  return { speed: speed ?? (note ? 0 : null), speedNote: note };
}

const ABILITY_LABELS = [
  'STR|STÄ|ST|Strength|Stärke',
  'DEX|GES|GE|Dexterity|Geschicklichkeit',
  'CON|KON|KO|Constitution|Konstitution',
  'INT|IN|Intelligence|Intelligenz',
  'WIS|WEI|WE|Wisdom|Weisheit',
  'CHA|CH|Charisma',
] as const;
const SAVE_KEYS = ['saveStr', 'saveDex', 'saveCon', 'saveInt', 'saveWis', 'saveCha'] as const;
type Scores = MonsterStats['abilities'];
const SCORE_MAX = 30;

function readAbilities(text: string): { scores: Scores | null; saves: Record<string, number> } {
  // Wert direkt hinter dem Kürzel; 2024 folgen Modifikator und Rettungswurf ohne Klammern.
  const beside = ABILITY_LABELS.map((l) =>
    new RegExp(
      `(?<!\\p{L})(?:${l})(?!\\p{L})[^\\p{L}\\d]*(\\d{1,2})(?!\\d)(?:\\s+[+-]?\\d{1,2}\\s+([+-]?\\d{1,2})(?!\\d))?`,
      'iu',
    ).exec(text),
  );
  const row = (): number[] => {
    const withMod = [...text.matchAll(/(\d{1,2})\s*\(\s*[+-]?\s*\d+\s*\)/g)];
    const found = withMod.length >= 6 ? withMod : [...text.matchAll(/(?<![\d+-])(\d{1,2})(?!\d)/g)];
    return found.slice(0, 6).map((m) => Number(m[1]));
  };
  const all = beside.every(Boolean);
  const scores = all ? beside.map((m) => Number(m![1])) : row();
  if (scores.length !== 6 || scores.some((s) => s > SCORE_MAX)) return { scores: null, saves: {} };
  const saves = all
    ? beside.flatMap((m, i) => {
        const save = m![2] === undefined ? null : Number(m![2]);
        return save !== null && save !== abilityMod(scores[i]!) ? [[SAVE_KEYS[i]!, save]] : [];
      })
    : [];
  return { scores: scores as Scores, saves: Object.fromEntries(saves) as Record<string, number> };
}

const NONMAGICAL =
  /(?:bludgeoning|piercing|slashing|wucht|hieb|stich)[^;]*(?:nonmagical|non-magical|nichtmagisch)[^;]*/iu;

/** Bedingung an einer Abwehr („while in dim light“, „nur …“): nicht automatisch anwenden. */
const CONDITIONAL =
  /(?<!\p{L})(?:while|when|if|only|from|except|unless|during|against|wenn|solange|während|nur|durch|von|außer|gegen|falls|bei)(?!\p{L})/iu;

/** Schadensarten eines Abwehrfelds; was die Automatik nicht kennt, bleibt als Text. */
function readDefense(text: string | undefined): { types: DamageType[]; note: string } {
  const special = NONMAGICAL.exec(text ?? '')?.[0] ?? '';
  const segments = (text ?? '')
    .replace(special, '')
    .split(';')
    .map((p) => p.trim());
  const limited = segments.filter((p) => CONDITIONAL.test(p));
  const plain = segments.filter((p) => !CONDITIONAL.test(p)).join(', ');
  const others = plain
    .split(/,\s*|\s+(?:and|und)\s+/)
    .map((p) => p.trim())
    .filter((p) => /\p{L}/u.test(p) && parseDamageTypes(p).length === 0)
    .filter((p) => !/^(?:and|und|damage|schaden)$/i.test(p));
  return {
    types: parseDamageTypes(plain),
    note: [others.join(', '), ...limited, special.trim()].filter(Boolean).join('; '),
  };
}

const PORTRAIT_OF: Partial<Record<CreatureKind, Portrait>> = {
  aberration: 'horror',
  beast: 'beast',
  swarm: 'beast',
  dragon: 'dragon',
  humanoid: 'npc',
  ooze: 'ooze',
  undead: 'zombie',
};
function portraitOf(name: string, type: string): Portrait {
  if (/skelet/i.test(name)) return 'skeleton';
  const kind = creatureKind(type);
  return (kind && PORTRAIT_OF[kind]) ?? 'monster';
}

/** Pflichtwerte, die im Text fehlen können (der Editor zeigt dann Standardwerte). */
export type StatblockGap =
  'name' | 'type' | 'ac' | 'hp' | 'speed' | 'abilities' | 'cr' | 'level' | 'actions';

export interface HeaderStats {
  name: string;
  stats: Partial<MonsterStats> & Pick<MonsterStats, 'type' | 'alignment' | 'bonuses' | 'portrait'>;
  /** Zusatz ohne eigenes Feld („RK 17 (natürliche Rüstung)“, Ausrüstung). */
  notes: string[];
  /** Abwehr ohne Automatik (Zustände, nichtmagische Waffen) als Merkmale. */
  traits: MonsterStats['traits'];
  unknown: string[];
  missing: StatblockGap[];
}

const DEFENSE_TRAIT = {
  de: {
    resist: 'Weitere Resistenzen',
    immune: 'Weitere Immunitäten',
    vulnerable: 'Weitere Verwundbarkeiten',
    conditions: 'Immun gegen Zustände',
  },
  en: {
    resist: 'Other Resistances',
    immune: 'Other Immunities',
    vulnerable: 'Other Vulnerabilities',
    conditions: 'Condition Immunities',
  },
} as const;

const firstInt = (s: string | undefined): number | null => {
  const m = /\d+/.exec(s ?? '');
  return m ? Number(m[0]) : null;
};
/** „—“ und „-“ heißen „keine“. */
const orNone = (s: string | undefined): string => (/^[\s–—-]*$/.test(s ?? '') ? '' : s!.trim());

export function headerStats(raw: RawHeader, lang: StatblockLang): HeaderStats {
  const f = raw.fields;
  const title = readTitle(raw.top);
  const acText = f.ac?.replace(/\s*Initiative\b.*$/i, '');
  const ac = firstInt(acText);
  const hp = /(\d+)\s*(?:\(([^)]*)\))?/.exec(f.hp ?? '');
  const { speed, speedNote } = readSpeed(f.speed ?? '');
  const { scores, saves } = readAbilities(f.abilities ?? '');
  const cr = /\d+(?:\/\d+)?/.exec(f.cr ?? '')?.[0] ?? null;
  const senses = orNone(f.senses)
    .replace(/[,;]?\s*passive?\s+\p{L}+(?:\s*\(\p{L}+\))?\s*:?\s*\d+/iu, '')
    .replace(/(sicht|sinn)\s+(?:auf|bis)\s+(?=\d)/gi, '$1 ')
    .replace(/(ft|m)\./g, '$1')
    .trim();

  const listed = parseBonuses([f.saves, f.skills].filter(Boolean).join(', '));
  const init = /([+-]?\d+)/.exec(f.init ?? /Initiative\s*:?\s*(.*)$/i.exec(f.ac ?? '')?.[1] ?? '');
  const initValue = init ? Number(init[1]) : null;
  const dexMod = scores ? abilityMod(scores[ABILITY_KEYS.indexOf('dex')]!) : 0;

  const names = DEFENSE_TRAIT[lang];
  const resist = readDefense(f.resist);
  const immune = readDefense(f.immune);
  const vulnerable = readDefense(f.vulnerable);
  const special: readonly [string, string][] = [
    [names.conditions, orNone(f.conditions)],
    [names.immune, immune.note],
    [names.resist, resist.note],
    [names.vulnerable, vulnerable.note],
  ];

  const acNote = ac !== null && acText && /\p{L}/u.test(acText);
  const missing: [StatblockGap, boolean][] = [
    ['name', !title.name],
    ['type', !title.type],
    ['ac', ac === null],
    ['hp', !hp],
    ['speed', speed === null],
    ['abilities', !scores],
    ['cr', cr === null],
  ];
  return {
    name: title.name,
    stats: {
      type: title.type,
      alignment: title.alignment,
      portrait: portraitOf(title.name, title.type),
      ...(ac !== null ? { ac } : {}),
      ...(hp
        ? { hp: Number(hp[1]), hitDice: /\d[dw]\d/i.test(hp[2] ?? '') ? toDice(hp[2]!) : '' }
        : {}),
      ...(speed !== null ? { speed, speedNote } : {}),
      ...(scores ? { abilities: scores } : {}),
      ...(cr !== null ? { cr } : {}),
      bonuses: {
        ...saves,
        ...listed.bonuses,
        ...(initValue !== null && initValue !== dexMod ? { init: initValue } : {}),
      },
      senses,
      languages: orNone(f.languages),
      ...(resist.types.length ? { resist: resist.types } : {}),
      ...(immune.types.length ? { immune: immune.types } : {}),
      ...(vulnerable.types.length ? { vulnerable: vulnerable.types } : {}),
    },
    notes: [
      acNote ? `${lang === 'de' ? 'RK' : 'AC'} ${acText.trim()}` : '',
      f.gear ? `${lang === 'de' ? 'Ausrüstung' : 'Gear'}: ${f.gear}` : '',
    ].filter(Boolean),
    traits: special.filter(([, text]) => text).map(([name, text]) => ({ name, text })),
    unknown: [...title.unknown, ...(listed.rest ? [listed.rest] : [])],
    missing: missing.filter(([, gone]) => gone).map(([key]) => key),
  };
}
