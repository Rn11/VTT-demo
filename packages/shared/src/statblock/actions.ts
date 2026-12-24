import { parseRider, type AttackRider } from '../attack';
import { fold, type MonsterAction } from '../compendium';
import { parseAttackRange } from '../range';
import { parseSave } from '../save';
import { COUNT_PATTERN, countOf, toDice, type StatblockLang } from './text';

/** Aktionen eines Werteblocks: Angriffsbonus, Schaden, Zusatzwirkung und Mehrfachangriff. */

const ABILITY_DE: readonly [string, string][] = [
  ['ST', 'Stärke|STR|STÄ|ST'],
  ['GE', 'Geschicklichkeit|GES|GE'],
  ['KO', 'Konstitution|KON|KO'],
  ['IN', 'Intelligenz|INT|IN'],
  ['WE', 'Weisheit|WEI|WE'],
  ['CH', 'Charisma|CHA|CH'],
];
const SAVE_WORD = 'Rettungsw(?:urfs?|ürfen?)';
const SAVE_DE = ABILITY_DE.flatMap(([short, long]) => [
  // „SG-21-Geschicklichkeitsrettungswurf“, „Geschicklichkeits-Rettungswurf gegen SG 21“
  [
    new RegExp(`(?:SG[- ](\\d{1,2})[- ])?(?<!\\p{L})(?:${long})s?[- ]?${SAVE_WORD}`, 'giu'),
    short,
  ] as const,
  [
    new RegExp(`(?:SG[- ](\\d{1,2})[- ])?${SAVE_WORD} (?:auf|für) (?:${long})(?!\\p{L})`, 'giu'),
    short,
  ] as const,
]);

/** Deutsche Regelsätze auf die Schreibweise der Automatik bringen („GE-Rettungswurf SG 21“). */
export function normalizeRules(text: string): string {
  return SAVE_DE.reduce(
    (t, [re, short]) =>
      t.replace(re, (_all, dc?: string) => `${short}-Rettungswurf${dc ? ` SG ${dc}` : ''}`),
    text.replace(/\bNah- (?=(?:oder|und|bzw\.) Fernkampf)/g, 'Nahkampf- '),
  );
}

const HIT = [
  /([+-]\d{1,2})\s*(?:to hit|auf Treffer|zum Treffen|auf (?:den )?Angriffsw)/i,
  /(?:attack(?: roll)?|angriff(?:swurf)?)\s*:\s*([+-]\s?\d{1,2})(?!\d)/i,
] as const;

function hitBonus(text: string): number | null {
  for (const re of HIT) {
    const m = re.exec(text);
    if (m) return Number(m[1]!.replace(/\s/g, ''));
  }
  return null;
}

const DICE = '\\d{1,2}\\s*[dwDW]\\s*\\d{1,3}(?:\\s*[+-]\\s*\\d{1,3}(?!\\s*[dwDW]))?';
const FIRST_DICE = new RegExp(`(${DICE})\\)?`);
const PLUS_DICE = new RegExp(
  `^[^.,;()]{0,40}?(?<!\\p{L})(?:plus|and|und|sowie|zuzüglich)\\s+(?:\\d+\\s*)?\\(?(${DICE})\\)?`,
  'iu',
);
const CONDITIONAL = /^[^.,;]{0,40}(?<!\p{L})(?:if|when|wenn|falls)(?!\p{L})/iu;
const FLAT = /^\s*(\d{1,3})\s+\p{L}+(?:er|en)?\s*(?:damage|schaden)/iu;
const FLAT_DE = /^\s*(\d{1,3})\s+\p{L}*schaden/iu;

/** Schaden nach „Treffer:“ samt „plus 7 (2W6) Feuer“. */
function hitDamage(text: string): string {
  const at = /(?<!\p{L})(?:Hit|Treffer)\s*:/iu.exec(text);
  if (!at) return '';
  // Nur bis zu einer Rettung: deren Schaden gehört zur Zusatzwirkung.
  const after = text.slice(at.index + at[0].length).split(/Rettungswurf|saving throw/i)[0]!;
  const first = FIRST_DICE.exec(after);
  if (!first || FLAT.test(after) || FLAT_DE.test(after))
    return (FLAT.exec(after) ?? FLAT_DE.exec(after))?.[1] ?? '';
  const parts = [toDice(first[1]!)];
  let rest = after.slice(first.index + first[0].length);
  for (let m = PLUS_DICE.exec(rest); m; m = PLUS_DICE.exec(rest)) {
    rest = rest.slice(m[0].length);
    if (CONDITIONAL.test(rest)) break;
    parts.push(toDice(m[1]!));
  }
  return parts.join('+');
}

const DAMAGE_DICE = new RegExp(`(${DICE})\\)?[^.;]{0,40}?(?:damage|schaden)`, 'i');

/** Schaden ohne Angriffswurf (Odem): zuerst nach der Rettung suchen. */
function areaDamage(text: string): string {
  const save = Math.max(0, text.search(/Rettungswurf|saving throw/i));
  const m = DAMAGE_DICE.exec(text.slice(save)) ?? DAMAGE_DICE.exec(text);
  return m ? toDice(m[1]!) : '';
}

const ZERO_HP = /(?<!\d)0\s+(?:hit points|hp|trefferpunkte?n?|tp)(?!\p{L})/iu;
const ESCAPE_DC = /\([^()]*(?:escape|entkomm|befrei)[^()]*\)/gi;

/** Zusatzwirkung bei Treffer; Folgen bei 0 TP und der SG zum Befreien zählen nicht. */
function riderOf(text: string): AttackRider | null {
  const relevant = text
    .replace(ESCAPE_DC, '')
    .split(/(?<=[.!?])\s+(?=\p{Lu})/u)
    .filter((s) => !ZERO_HP.test(s))
    .join(' ');
  return parseRider(relevant);
}

/** Längster Name, der mit „⚔“ in einen Schnellwurf passt. */
const NAME_MAX = 38;

/** Zu lange Namen kürzen, der Zusatz in Klammern (Aufladung) bleibt. */
export function shortName(name: string): string {
  const clean = name.replace(/\((recharge|aufladung)\s+(\d)\s*[-–—]\s*(\d)\)/i, '($1 $2–$3)');
  if (clean.length <= NAME_MAX) return clean;
  const suffix = /\s*\((?:recharge|aufladung)[^)]*\)$/i.exec(clean)?.[0] ?? '';
  return `${clean.slice(0, NAME_MAX - suffix.length).trim()}${suffix}`;
}

export function toAction(name: string, rawText: string): MonsterAction {
  const text = normalizeRules(rawText);
  const hit = hitBonus(text);
  const onHit = hit === null ? null : riderOf(text);
  return {
    name: shortName(name),
    text,
    hit,
    damage: hit === null ? areaDamage(text) : hitDamage(text),
    ...(onHit ? { onHit } : {}),
  };
}

/** Lässt sich mit der Aktion etwas würfeln? */
export const isRollable = (a: MonsterAction): boolean => a.hit !== null || a.damage !== '';

/** Hat die Aktion einen Rettungswurf mit SG? */
export const hasSave = (a: MonsterAction): boolean => !!parseSave(a.text)?.dc;

const stem = (word: string): string => fold(word).replace(/(?:en|n|s|e)$/, '');
const STEM_MIN = 3;

/** Angriff, dessen Name im Textstück am frühesten vorkommt (ganzer Name vor Wortstamm). */
function attackIn(part: string, attacks: readonly MonsterAction[]): MonsterAction | null {
  const hay = fold(part);
  const base = (a: MonsterAction) => fold(a.name.replace(/\([^)]*\)/g, '').trim());
  const find = (needles: (a: MonsterAction) => string[]) =>
    attacks
      .map((a) => ({
        a,
        at: Math.min(
          ...needles(a)
            .map((n) => hay.indexOf(n))
            .filter((i) => i >= 0),
        ),
      }))
      .filter((x) => Number.isFinite(x.at))
      .sort((x, y) => x.at - y.at)[0]?.a ?? null;
  return (
    find((a) => [base(a)]) ??
    find((a) =>
      base(a)
        .split(/[\s-]+/)
        .map(stem)
        .filter((w) => w.length >= STEM_MIN),
    )
  );
}

const COUNTS = new RegExp(COUNT_PATTERN, 'giu');

function planOfSentence(
  sentence: string,
  attacks: readonly MonsterAction[],
): [number, MonsterAction][] {
  const marks = [...sentence.matchAll(COUNTS)];
  const parts = marks.map((m, i) => ({
    n: countOf(m[0]),
    before: sentence.slice(i ? marks[i - 1]!.index : 0, m.index),
    text: sentence.slice(m.index + m[0].length, marks[i + 1]?.index),
  }));
  const plan: [number, MonsterAction][] = [];
  for (const p of parts) {
    // „… oder zwei Angriffe mit …“: nur die erste Variante.
    if (plan.length > 0 && /(?<!\p{L})(?:or|oder)\s*$/iu.test(p.before)) break;
    const attack = attackIn(p.text, attacks);
    if (attack) plan.push([p.n, attack]);
  }
  if (plan.length > 0) return plan;
  // „makes two melee attacks“: erster passender Angriff.
  const generic = parts.find((p) => /attack|angriff/i.test(p.text));
  if (!generic) return [];
  const ranged = /ranged|fernkampf/i.test(generic.text);
  const kind = (a: MonsterAction) => parseAttackRange(a.text);
  const attack = ranged
    ? attacks.find((a) => kind(a)?.normal !== undefined)
    : (attacks.find((a) => kind(a)?.melee !== undefined) ?? attacks[0]);
  return attack ? [[generic.n, attack]] : [];
}

/** Angriffsfolge voranstellen („1× Biss, 2× Klaue.“), die `multiattackPlan` liest. */
export function multiattackText(
  text: string,
  actions: readonly MonsterAction[],
  lang: StatblockLang,
): string {
  const attacks = actions.filter((a) => a.hit !== null);
  for (const sentence of text.split(/(?<=[.!?])\s+/)) {
    const plan = planOfSentence(sentence, attacks);
    if (plan.length === 0) continue;
    const short = plan.map(([n, a]) => `${n}× ${a.name.replace(/\s*\([^)]*\)/g, '')}`).join(', ');
    return `${short}. ${lang === 'de' ? 'Im Wortlaut' : 'In full'}: ${text}`;
  }
  return text;
}
