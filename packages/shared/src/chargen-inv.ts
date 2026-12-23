import { z } from 'zod';
import { ABILITY_ROLL_EXPRESSION } from './chargen';
import { rollDice, type Rng } from './dice';
import type { Name } from './levelup-data';
import type { Character, SheetItem } from './types';
import {
  COC_KIT,
  COC_OCCUPATIONS,
  COC_OCCUPATION_KEYS,
  COC_SKILLS,
  COC_SKILL_KEYS,
  COC_STAT_KEYS,
  DG_CUSTOM_PICKS,
  DG_CUSTOM_PLUS,
  DG_KIT,
  DG_PROFESSIONS,
  DG_PROFESSION_KEYS,
  DG_SKILLS,
  DG_SKILL_KEYS,
  DG_STAT_KEYS,
  type CocOccupationKey,
  type CocSkill,
  type CocStat,
  type DgSkill,
  type DgStat,
  type InvGear,
  type InvSkill,
} from './chargen-inv-data';

export * from './chargen-inv-data';

/**
 * Geführte Erstellung für Call of Cthulhu und Delta Green: Werte würfeln oder verteilen, Beruf,
 * Fertigkeiten, Ausrüstung. Gewürfelt wird nur auf dem Server; `buildInvestigator` ist rein.
 */

type Lang = 'de' | 'en';
export type InvSystem = 'coc7' | 'deltagreen';
export type InvMethod = 'roll' | 'standard' | 'points';
export type CocScores = Record<CocStat, number>;
export type DgScores = Record<DgStat, number>;
/** Punkte je Fertigkeit. */
export type SkillPoints<K extends string> = Partial<Record<K, number>>;

const PERCENT_STEP = 5;
const LARGE_STAT_PLUS = 6;
const LARGE_STATS: ReadonlySet<CocStat> = new Set(['siz', 'int', 'edu']);

/** Wie die Werte eines Systems entstehen; Server und Assistent rechnen damit. */
export interface StatRules<K extends string> {
  keys: readonly K[];
  /** Feste Wertesätze zum Verteilen. */
  arrays: readonly (readonly number[])[];
  budget: number;
  step: number;
  min: (k: K) => number;
  max: number;
  rollExpression: string;
  /** Wurf gilt in fester Reihenfolge der Werte (sonst frei verteilbar). */
  ordered: boolean;
  /** Würfelsummen in Werte umrechnen. */
  fromRoll: (sums: readonly number[]) => number[];
}

export const COC_STATS: StatRules<CocStat> = {
  keys: COC_STAT_KEYS,
  arrays: [[80, 70, 60, 60, 50, 50, 50, 40]],
  budget: 460,
  step: PERCENT_STEP,
  min: (k) => (LARGE_STATS.has(k) ? 40 : 15),
  max: 90,
  rollExpression: COC_STAT_KEYS.map((k) => (LARGE_STATS.has(k) ? '2d6' : '3d6')).join('+'),
  ordered: true,
  fromRoll: (sums) =>
    sums.map((n, i) => {
      const large = LARGE_STATS.has(COC_STAT_KEYS[i]!);
      return (large ? n + LARGE_STAT_PLUS : n) * PERCENT_STEP;
    }),
};

export const DG_STATS: StatRules<DgStat> = {
  keys: DG_STAT_KEYS,
  arrays: [
    [13, 13, 12, 12, 11, 11],
    [15, 14, 12, 11, 10, 10],
    [17, 14, 13, 10, 10, 8],
  ],
  budget: 72,
  step: 1,
  min: () => 3,
  max: 18,
  rollExpression: ABILITY_ROLL_EXPRESSION,
  ordered: false,
  fromRoll: (sums) => [...sums],
};

const sorted = (xs: readonly number[]) => [...xs].sort((a, b) => a - b).join();

/** Passen die Werte zur Methode? Beim Würfeln vergleicht der Server zusätzlich mit dem Wurf. */
export function statsValid<K extends string>(
  rules: StatRules<K>,
  method: InvMethod,
  scores: Readonly<Record<K, number>>,
): boolean {
  const list = rules.keys.map((k) => scores[k]);
  if (method === 'standard') return rules.arrays.some((a) => sorted(a) === sorted(list));
  const inRange = rules.keys.every(
    (k) => scores[k] >= rules.min(k) && scores[k] <= rules.max && scores[k] % rules.step === 0,
  );
  if (method === 'roll') return true;
  return inRange && list.reduce((s, n) => s + n, 0) === rules.budget;
}

// ---------------------------------------------------------------------------------------------
// Nachricht

const NAME_MAX = 60;
const BONDS_MAX = 4;
const POINTS_MAX = 400;
/** Höchster Wert bei der Erstellung. */
export const COC_SKILL_CAP = 75;
export const DG_SKILL_CAP = 80;
export const DG_BONUS_PICKS = 8;
export const DG_BONUS_PLUS = 20;
export const COC_AGE = { min: 15, max: 89, start: 30 } as const;
export const DG_AGE = { min: 18, max: 89, start: 35 } as const;

const oneLine = z
  .string()
  .trim()
  .max(NAME_MAX)
  .regex(/^[^\n\r]*$/);
const method = z.enum(['roll', 'standard', 'points']);
const percent = z.number().int().min(PERCENT_STEP).max(99);
const stat = z.number().int().min(3).max(18);
const cocPoints = z.partialRecord(z.enum(COC_SKILL_KEYS), z.number().int().min(0).max(POINTS_MAX));

const cocChoiceSchema = z.object({
  system: z.literal('coc7'),
  method,
  scores: z.object({
    str: percent,
    con: percent,
    dex: percent,
    app: percent,
    pow: percent,
    siz: percent,
    int: percent,
    edu: percent,
  }),
  age: z.number().int().min(COC_AGE.min).max(COC_AGE.max),
  occupation: z.enum(COC_OCCUPATION_KEYS),
  occupationName: oneLine.optional(),
  residence: oneLine.optional(),
  /** Berufspunkte (mit Finanzkraft) und Punkte für eigene Interessen. */
  work: cocPoints,
  hobby: cocPoints,
});
export type CocChoice = z.infer<typeof cocChoiceSchema>;

const dgChoiceSchema = z.object({
  system: z.literal('deltagreen'),
  method,
  scores: z.object({ str: stat, con: stat, dex: stat, int: stat, pow: stat, cha: stat }),
  age: z.number().int().min(DG_AGE.min).max(DG_AGE.max),
  profession: z.enum(DG_PROFESSION_KEYS),
  professionName: oneLine.optional(),
  employer: oneLine.optional(),
  /** Nur eigener Beruf: gewählte Fertigkeiten. */
  picks: z.array(z.enum(DG_SKILL_KEYS)).max(DG_CUSTOM_PICKS),
  /** Je Eintrag +20; dieselbe Fertigkeit darf mehrfach vorkommen. */
  bonus: z.array(z.enum(DG_SKILL_KEYS)).max(DG_BONUS_PICKS),
  bonds: z.array(oneLine).max(BONDS_MAX),
});
export type DgChoice = z.infer<typeof dgChoiceSchema>;

export const invChoiceSchema = z.discriminatedUnion('system', [cocChoiceSchema, dgChoiceSchema]);
export type InvChoice = z.infer<typeof invChoiceSchema>;

export const invChargenMessages = [
  /** Fertigen Bogen für Call of Cthulhu oder Delta Green anlegen; Spieler nur für sich selbst. */
  z.object({
    type: z.literal('character.buildInvestigator'),
    name: z.string().trim().min(1).max(120),
    ownerPlayerId: z.string().min(1).max(64).nullable(),
    choice: invChoiceSchema,
    lang: z.enum(['de', 'en']).optional(),
  }),
] as const;

export class InvChargenError extends Error {
  constructor(public readonly code: 'chargenScores' | 'chargenPoints') {
    super(code);
  }
}

// ---------------------------------------------------------------------------------------------
// Fertigkeiten

const tr = (n: Name, lang: Lang) => n[lang === 'en' ? 1 : 0];
export const sumPoints = (p: Readonly<Record<string, number | undefined>>): number =>
  Object.values(p).reduce<number>((s, n) => s + (n ?? 0), 0);

export function cocSkillBase(k: CocSkill, scores: CocScores): number {
  const { base } = COC_SKILLS[k];
  if (base === 'dex2') return Math.floor(scores.dex / 2);
  return base === 'edu' ? scores.edu : base;
}

/** Berufspunkte aus Bildung und ggf. dem besten passenden Wert. */
export function cocWorkPoints(key: CocOccupationKey, scores: CocScores): number {
  const { best } = COC_OCCUPATIONS[key];
  return best ? scores.edu * 2 + Math.max(...best.map((k) => scores[k])) * 2 : scores.edu * 4;
}

export const cocHobbyPoints = (scores: CocScores): number => scores.int * 2;

export const cocSkillValue = (
  k: CocSkill,
  c: Pick<CocChoice, 'scores' | 'work' | 'hobby'>,
): number => cocSkillBase(k, c.scores) + (c.work[k] ?? 0) + (c.hobby[k] ?? 0);

/** Gewählte Berufsfertigkeiten außerhalb der festen Liste. */
export function cocFreePicks(c: Pick<CocChoice, 'occupation' | 'work'>): CocSkill[] {
  const fixed: readonly CocSkill[] = COC_OCCUPATIONS[c.occupation].skills;
  return COC_SKILL_KEYS.filter((k) => k !== 'credit' && c.work[k] && !fixed.includes(k));
}

/** Darf man so viele Punkte vergeben? Übrige Punkte verfallen. */
export function cocWorkValid(c: Pick<CocChoice, 'occupation' | 'scores' | 'work'>): boolean {
  const occ = COC_OCCUPATIONS[c.occupation];
  const credit = c.work.credit ?? 0;
  return (
    credit >= occ.credit[0] &&
    credit <= occ.credit[1] &&
    cocFreePicks(c).length <= occ.free &&
    sumPoints(c.work) <= cocWorkPoints(c.occupation, c.scores) &&
    underCap({ ...c, hobby: {} })
  );
}

export const cocHobbyValid = (c: Pick<CocChoice, 'scores' | 'work' | 'hobby'>): boolean =>
  !c.hobby.credit && sumPoints(c.hobby) <= cocHobbyPoints(c.scores) && underCap(c);

/** Punkte heben keine Fertigkeit über die Obergrenze. */
const underCap = (c: Pick<CocChoice, 'scores' | 'work' | 'hobby'>): boolean =>
  COC_SKILL_KEYS.every(
    (k) => !((c.work[k] ?? 0) + (c.hobby[k] ?? 0)) || cocSkillValue(k, c) <= COC_SKILL_CAP,
  );

/** Punkte gleichmäßig in Fünferschritten auf Fertigkeiten verteilen (bis zur Obergrenze). */
export function spreadPoints(
  budget: number,
  keys: readonly CocSkill[],
  value: (k: CocSkill) => number,
): SkillPoints<CocSkill> {
  const out: SkillPoints<CocSkill> = {};
  let left = budget;
  let open = [...keys];
  while (open.length && left >= PERCENT_STEP) {
    open = open.filter((k) => value(k) + (out[k] ?? 0) + PERCENT_STEP <= COC_SKILL_CAP);
    for (const k of open) {
      if (left < PERCENT_STEP) break;
      out[k] = (out[k] ?? 0) + PERCENT_STEP;
      left -= PERCENT_STEP;
    }
  }
  return out;
}

/** Fertigkeitswert in Delta Green: Beruf, dann +20 je Bonus (höchstens 80). */
export function dgSkillValue(
  k: DgSkill,
  c: Pick<DgChoice, 'profession' | 'picks' | 'bonus'>,
): number {
  const base: number = DG_SKILLS[k].base;
  const start =
    c.profession === 'custom'
      ? base + (c.picks.includes(k) ? DG_CUSTOM_PLUS : 0)
      : (DG_PROFESSIONS[c.profession].skills[k] ?? base);
  const plus = c.bonus.filter((b) => b === k).length * DG_BONUS_PLUS;
  return plus ? Math.min(Math.max(start, DG_SKILL_CAP), start + plus) : start;
}

export function dgPicksValid(c: Pick<DgChoice, 'profession' | 'picks'>): boolean {
  const n = c.profession === 'custom' ? DG_CUSTOM_PICKS : 0;
  return c.picks.length === n && new Set(c.picks).size === n;
}

/** Wirft InvChargenError, wenn Werte oder Punkte nicht passen. */
export function validateInvestigator(c: InvChoice): void {
  const scoresOk =
    c.system === 'coc7'
      ? statsValid(COC_STATS, c.method, c.scores)
      : statsValid(DG_STATS, c.method, c.scores);
  if (!scoresOk) throw new InvChargenError('chargenScores');
  const pointsOk =
    c.system === 'coc7'
      ? cocWorkValid(c) && cocHobbyValid(c)
      : dgPicksValid(c) &&
        c.bonus.length === DG_BONUS_PICKS &&
        c.bonds.length <= DG_PROFESSIONS[c.profession].bonds;
  if (!pointsOk) throw new InvChargenError('chargenPoints');
}

// ---------------------------------------------------------------------------------------------
// Abgeleitete Werte

/** Schadensbonus nach Stärke + Größe, als Anhang für Würfelausdrücke ('' = keiner). */
export function cocDamageBonus(s: Pick<CocScores, 'str' | 'siz'>): string {
  const sum = s.str + s.siz;
  if (sum <= 64) return '-2';
  if (sum <= 84) return '-1';
  if (sum <= 124) return '';
  return sum <= 164 ? '+1d4' : '+1d6';
}

/** Bewegungsweite: 7–9 nach ST/GE gegen GR, ab 40 Jahren −1 je Jahrzehnt. */
export function cocMove(s: Pick<CocScores, 'str' | 'dex' | 'siz'>, age: number): number {
  const slow = s.str < s.siz && s.dex < s.siz;
  const fast = s.str > s.siz && s.dex > s.siz;
  const base = slow ? 7 : fast ? 9 : 8;
  return base - Math.max(0, Math.floor(age / 10) - 3);
}

export const cocDerived = (s: CocScores, age: number) => ({
  hpMax: Math.floor((s.con + s.siz) / 10),
  hp: Math.floor((s.con + s.siz) / 10),
  mp: Math.floor(s.pow / 5),
  san: s.pow,
  mov: cocMove(s, age),
});

export function dgDamageBonus(str: number): string {
  if (str <= 4) return '-2';
  if (str <= 8) return '-1';
  if (str <= 12) return '';
  return str <= 16 ? '+1' : '+2';
}

export const dgDerived = (s: DgScores) => ({
  hpMax: Math.ceil((s.str + s.con) / 2),
  hp: Math.ceil((s.str + s.con) / 2),
  wp: s.pow,
  san: s.pow * 5,
  bp: s.pow * 4,
});

// ---------------------------------------------------------------------------------------------
// Bogen

const COC_LUCK_EXPRESSION = '3d6';

/** Glück (3W6 × 5) würfelt der Server beim Anlegen; Delta Green kennt keins. */
export const rollInvLuck = (system: InvSystem, rng: Rng): number | null =>
  system === 'coc7' ? rollDice(COC_LUCK_EXPRESSION, rng).total * PERCENT_STEP : null;

/** „6 Schuss“ in der Notiz = Magazin. */
const MAGAZINE = /(\d+) Schuss/;

function gearItem(g: InvGear, damageBonus: string, lang: Lang): SheetItem {
  const rounds = Number(MAGAZINE.exec(g.note?.[0] ?? '')?.[1] ?? 0) || null;
  return {
    kind: 'item',
    name: tr(g.name, lang),
    qty: 1,
    note: g.note ? tr(g.note, lang) : '',
    roll: g.roll ? `${g.roll}${g.melee ? damageBonus : ''}` : '',
    uses: rounds,
    usesMax: rounds,
  };
}

/** Bogenfelder und die Zeilen für „Weitere Fertigkeiten“ (nur gesteigerte). */
function skillValues<K extends string>(
  skills: Readonly<Record<K, InvSkill>>,
  value: (k: K) => number,
  raised: (k: K) => boolean,
  lang: Lang,
): Character['values'] {
  const keys = Object.keys(skills) as K[];
  const fields = keys.filter((k) => skills[k].field).map((k) => [k, value(k)] as const);
  const lines = keys
    .filter((k) => !skills[k].field && raised(k))
    .map((k) => skillLine(tr(skills[k].name, lang), value(k)));
  return { ...Object.fromEntries(fields), otherSkills: lines.join('\n') };
}

export interface InvBuilt {
  values: Character['values'];
  items: SheetItem[];
}

function buildCoc(c: CocChoice, luck: number, lang: Lang): InvBuilt {
  const occ = COC_OCCUPATIONS[c.occupation];
  const bonus = cocDamageBonus(c.scores);
  return {
    values: {
      occupation: c.occupationName || tr(occ.name, lang),
      age: c.age,
      ...(c.residence ? { residence: c.residence } : {}),
      ...c.scores,
      ...cocDerived(c.scores, c.age),
      luck,
      ...skillValues(
        COC_SKILLS,
        (k) => cocSkillValue(k, c),
        (k) => k === 'ownLanguage' || cocSkillValue(k, c) > cocSkillBase(k, c.scores),
        lang,
      ),
    },
    items: [...occ.gear, ...COC_KIT].map((g) => gearItem(g, bonus, lang)),
  };
}

function buildDg(c: DgChoice, lang: Lang): InvBuilt {
  const job = DG_PROFESSIONS[c.profession];
  const bonus = dgDamageBonus(c.scores.str);
  const bonds = c.bonds.filter(Boolean).map((b) => `${b}: ${c.scores.cha}`);
  return {
    values: {
      profession: c.professionName || tr(job.name, lang),
      ...(c.employer ? { employer: c.employer } : {}),
      age: c.age,
      ...c.scores,
      ...dgDerived(c.scores),
      ...skillValues(
        DG_SKILLS,
        (k) => dgSkillValue(k, c),
        (k) => dgSkillValue(k, c) > DG_SKILLS[k].base,
        lang,
      ),
      ...(bonds.length ? { bonds: bonds.join('\n') } : {}),
    },
    items: [...job.gear, ...DG_KIT].map((g) => gearItem(g, bonus, lang)),
  };
}

/** Fertiger Bogen aus Wahl und (Call of Cthulhu) gewürfeltem Glück; prüft vorher. */
export function buildInvestigator(c: InvChoice, luck: number | null, lang: Lang = 'de'): InvBuilt {
  validateInvestigator(c);
  return c.system === 'coc7' ? buildCoc(c, luck ?? 0, lang) : buildDg(c, lang);
}

// ---------------------------------------------------------------------------------------------
// „Weitere Fertigkeiten“ als Text

const skillLine = (name: string, value: number) => `${name} ${value} %`;
const SKILL_LINE = /^(\S.{0,58}?)[\s:]+(\d{1,3})\s?%$/;
const SKILL_LINES_MAX = 60;

/** Zeilen „Name 40 %“ aus dem Freitext, zum Würfeln am Bogen; andere Zeilen zählen nicht. */
export function parseSkillLines(text: unknown): { name: string; value: number }[] {
  if (typeof text !== 'string') return [];
  return text
    .split('\n')
    .flatMap((line) => {
      const m = SKILL_LINE.exec(line.trim());
      return m ? [{ name: m[1]!, value: Number(m[2]) }] : [];
    })
    .slice(0, SKILL_LINES_MAX);
}
