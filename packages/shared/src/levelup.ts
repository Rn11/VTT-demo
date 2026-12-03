import { z } from 'zod';
import type { Character } from './types';
import { abilityModifier, fieldNumber, getTemplate } from './sheets';
import { CHARACTER_LEVEL_MAX, characterLevel } from './upcast';
import { SPELL_LEVEL_MAX, slotKey, slotMaxKey, spellSlots } from './uses';
import {
  ASI_NAME,
  DND_CLASSES,
  DND_CLASS_KEYS,
  SLOT_TABLE,
  pactSlots,
  type DndClassKey,
  type Name,
} from './levelup-data';

export * from './levelup-data';

/**
 * Geführter Stufenaufstieg. D&D 5e: Klasse wählen (auch Mehrfachklasse), TP per Wurf oder
 * Durchschnitt, Übungsbonus samt geübter Würfe, Zauberplätze, neue Klassenmerkmale.
 * Shadowdark: Stufe + TP. Der Client zeigt die Vorschau, der Server würfelt und speichert.
 */

export const LEVEL_TEMPLATES: ReadonlySet<string> = new Set(['dnd5e', 'shadowdark']);
export const HIT_DICE = [4, 6, 8, 10, 12] as const;
export type HitDie = (typeof HIT_DICE)[number];
export type HpMode = 'roll' | 'average' | 'fixed';
export const HP_FIXED_MAX = 99;

export const levelUpMessages = [
  /** Eigener Bogen (SL: alle) steigt eine Stufe auf. `cls` nur D&D 5e, `die` ohne SRD-Klasse. */
  z.object({
    type: z.literal('character.levelUp'),
    id: z.string().min(1).max(64),
    cls: z.enum(DND_CLASS_KEYS).optional(),
    die: z
      .number()
      .int()
      .refine((d) => (HIT_DICE as readonly number[]).includes(d))
      .optional(),
    hp: z.enum(['roll', 'average', 'fixed']),
    hpFixed: z.number().int().min(0).max(HP_FIXED_MAX).optional(),
    lang: z.enum(['de', 'en']).optional(),
  }),
] as const;

type Values = Character['values'];
type Sheet = Pick<Character, 'templateId' | 'values'>;
type Lang = 'de' | 'en';

export class LevelUpError extends Error {
  constructor(readonly code: 'levelUpMax' | 'levelUpUnsupported') {
    super(code);
  }
}

/** Abschnitt im Feld „Klasse & Stufe“, z. B. „Magier (Hervorrufung) 5“. */
export interface ClassPart {
  label: string;
  key: DndClassKey | null;
  level: number;
}

const tr = (n: Name, lang: Lang) => n[lang === 'en' ? 1 : 0];

/** SRD-Klasse an einem Wort der Bezeichnung erkennen. */
export function classKeyOf(label: string): DndClassKey | null {
  const words = label.toLocaleLowerCase().split(/[\s()\-–]+/);
  return DND_CLASS_KEYS.find((k) => words.some((w) => DND_CLASSES[k].match.test(w))) ?? null;
}

/** „Kämpfer 3 / Magier 2“ → Abschnitte. Ohne Zahl zählt ein einzelner Abschnitt als Stufe 1. */
/** An „/“, „,“, „;“ trennen, aber nicht in Klammern („Kleriker (Leben/Licht) 3“). */
function splitTopLevel(text: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let cur = '';
  for (const ch of text) {
    if (ch === '(') depth++;
    else if (ch === ')') depth = Math.max(0, depth - 1);
    if (depth === 0 && /[/,;]/.test(ch)) {
      out.push(cur);
      cur = '';
    } else cur += ch;
  }
  return [...out, cur];
}

export function parseClasses(text: string): ClassPart[] {
  const parts = splitTopLevel(text)
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s): ClassPart => {
      const m = /^(.*?)\s*(\d+)\s*$/.exec(s);
      const label = (m ? m[1]! : s).trim();
      return { label, key: classKeyOf(label), level: m ? Number(m[2]) : 0 };
    });
  if (parts.length > 0 && parts.every((p) => p.level === 0)) parts[0] = { ...parts[0]!, level: 1 };
  return parts;
}

export function formatClasses(parts: readonly ClassPart[]): string {
  return parts.map((p) => (p.level > 0 ? `${p.label} ${p.level}`.trim() : p.label)).join(' / ');
}

/** Klassenabschnitte nach dem Aufstieg; `cls` = SRD-Klasse, die eine Stufe bekommt. */
export function bumpClasses(
  parts: readonly ClassPart[],
  cls: DndClassKey | undefined,
  oldLevel: number,
  lang: Lang,
): { parts: ClassPart[]; index: number } {
  if (cls) {
    const i = parts.findIndex((p) => p.key === cls);
    if (i >= 0)
      return { parts: parts.map((p, j) => (j === i ? { ...p, level: p.level + 1 } : p)), index: i };
    const name = tr(DND_CLASSES[cls].name, lang);
    // Leeres Feld: wird zur gewählten Klasse; Unbekanntes (Eigenbau) bleibt, neue Klasse kommt dazu.
    if (parts.length === 0)
      return { parts: [{ label: name, key: cls, level: oldLevel + 1 }], index: 0 };
    return { parts: [...parts, { label: name, key: cls, level: 1 }], index: parts.length };
  }
  const i = parts.map((p) => p.level > 0).lastIndexOf(true);
  if (i < 0) return { parts: [{ label: '', key: null, level: oldLevel + 1 }], index: 0 };
  return { parts: parts.map((p, j) => (j === i ? { ...p, level: p.level + 1 } : p)), index: i };
}

/** Übungsbonus D&D 5e. */
export const profBonus = (level: number): number => 2 + Math.floor((Math.max(level, 1) - 1) / 4);

/** Erwartete Zauberplätze (Grad 1–9) nach SRD, inkl. Mehrfachklassen und Paktmagie. */
export function expectedSlots(parts: readonly ClassPart[]): number[] {
  const out = Array.from({ length: SPELL_LEVEL_MAX }, () => 0);
  const casters = parts.filter(
    (p) => p.key && ['full', 'half'].includes(DND_CLASSES[p.key].caster),
  );
  const casterLevel =
    casters.length === 1
      ? DND_CLASSES[casters[0]!.key!].caster === 'full'
        ? casters[0]!.level
        : casters[0]!.level >= 2
          ? Math.ceil(casters[0]!.level / 2)
          : 0
      : casters.reduce(
          (sum, p) =>
            sum + (DND_CLASSES[p.key!].caster === 'full' ? p.level : Math.floor(p.level / 2)),
          0,
        );
  (SLOT_TABLE[Math.min(casterLevel, CHARACTER_LEVEL_MAX)] ?? []).forEach((n, i) => (out[i] = n));
  for (const p of parts) {
    const pact = p.key === 'warlock' ? pactSlots(p.level) : null;
    if (pact) out[pact[1] - 1]! += pact[0];
  }
  return out;
}

export interface SlotChange {
  level: number;
  from: number;
  to: number;
}

/** Neue Klassenmerkmale einer Klassenstufe. */
export function classFeatures(key: DndClassKey, level: number, lang: Lang): string[] {
  const c = DND_CLASSES[key];
  const firstSub = c.features.find(([, f]) => f === 'sub')?.[0];
  return c.features
    .filter(([l]) => l === level)
    .map(([, f]) => {
      if (f === 'asi') return tr(ASI_NAME, lang);
      if (f !== 'sub') return tr(f, lang);
      if (level === firstSub) return lang === 'en' ? `Choose ${c.sub[1]}` : `${c.sub[0]} wählen`;
      return lang === 'en' ? `${c.sub[1]} feature` : `Merkmal: ${c.sub[0]}`;
    });
}

export interface LevelUpPlan {
  /** Gesamtstufe vorher/nachher. */
  from: number;
  to: number;
  /** Klasse, die aufsteigt (null = ohne SRD-Klasse), und deren neue Stufe. */
  cls: DndClassKey | null;
  classLevel: number;
  /** Trefferwürfel und KO-Modifikator (Shadowdark: 0). */
  die: HitDie;
  conMod: number;
  prof: { from: number; to: number } | null;
  slots: SlotChange[];
  features: string[];
  /** Bogenwerte ohne TP. */
  values: Values;
}

const SHADOWDARK_DIE: readonly [RegExp, HitDie][] = [
  [/kämpfer|krieger|fighter/i, 8],
  [/priester|priest/i, 6],
  [/dieb|thief/i, 4],
  [/magier|zauberer|wizard/i, 4],
];

const DEFAULT_DIE: HitDie = 8;

function hitDiceText(parts: readonly ClassPart[], lang: Lang): string | null {
  const numbered = parts.filter((p) => p.level > 0);
  if (numbered.length === 0 || numbered.some((p) => !p.key)) return null;
  const byDie = new Map<number, number>();
  for (const p of numbered) {
    const d = DND_CLASSES[p.key!].die;
    byDie.set(d, (byDie.get(d) ?? 0) + p.level);
  }
  const w = lang === 'en' ? 'd' : 'W';
  return [...byDie]
    .sort((a, b) => b[0] - a[0])
    .map(([d, n]) => `${n}${w}${d}`)
    .join(' + ');
}

/** Geübte Würfe (Wert − Attributsmod = Übungsbonus bzw. doppelt) wachsen mit. */
function bumpProficient(values: Values, oldProf: number, delta: number): Values {
  const out: Values = {};
  for (const f of getTemplate('dnd5e').sections.flatMap((s) => s.fields)) {
    if (!f.base || f.key === 'init') continue;
    const v = fieldNumber(values[f.key]);
    if (v === null) continue;
    const diff = v - abilityModifier(fieldNumber(values[f.base]) ?? 10);
    if (diff === oldProf) out[f.key] = v + delta;
    else if (diff === 2 * oldProf) out[f.key] = v + 2 * delta;
  }
  const dc = fieldNumber(values['spellDc']);
  if (dc !== null) out['spellDc'] = dc + delta;
  return out;
}

function slotValues(before: Values, oldParts: ClassPart[], newParts: ClassPart[]) {
  const now = spellSlots(before);
  const was = expectedSlots(oldParts);
  const next = expectedSlots(newParts);
  const values: Values = {};
  const changes: SlotChange[] = [];
  for (let g = 1; g <= SPELL_LEVEL_MAX; g++) {
    const cur = now.find((s) => s.level === g);
    const from = cur?.max ?? 0;
    // Leerer Bogen: Tabelle übernehmen; sonst nur Unterschied (eigene Änderungen bleiben).
    const to = now.length === 0 ? next[g - 1]! : Math.max(0, from + next[g - 1]! - was[g - 1]!);
    if (to === from) continue;
    changes.push({ level: g, from, to });
    values[slotMaxKey(g)] = to;
    values[slotKey(g)] = Math.min(to, Math.max(0, (cur?.left ?? 0) + to - from));
  }
  return { values, changes };
}

function appendFeatures(text: unknown, head: string, features: string[]): string {
  const prev = typeof text === 'string' ? text.trimEnd() : '';
  const line = `${head}: ${features.join(', ')}`;
  return prev ? `${prev}\n${line}` : line;
}

/** Vorschau und Bogenwerte (ohne TP) für eine Stufe mehr. */
export function planLevelUp(
  c: Sheet,
  choice: { cls?: DndClassKey; die?: number },
  lang: Lang = 'de',
): LevelUpPlan {
  if (!LEVEL_TEMPLATES.has(c.templateId)) throw new LevelUpError('levelUpUnsupported');
  const from = characterLevel(c.values);
  if (from >= CHARACTER_LEVEL_MAX) throw new LevelUpError('levelUpMax');
  const con = abilityModifier(fieldNumber(c.values['con']) ?? 10);
  const pick = (HIT_DICE as readonly number[]).includes(choice.die ?? 0)
    ? (choice.die as HitDie)
    : null;

  if (c.templateId === 'shadowdark') {
    const cls = String(c.values['class'] ?? '');
    const die = pick ?? SHADOWDARK_DIE.find(([re]) => re.test(cls))?.[1] ?? DEFAULT_DIE;
    return {
      ...{ from, to: from + 1, cls: null, classLevel: from + 1, die, conMod: 0 },
      ...{ prof: null, slots: [], features: [], values: { level: from + 1 } },
    };
  }

  const oldParts = parseClasses(String(c.values['class'] ?? ''));
  const { parts, index } = bumpClasses(oldParts, choice.cls, from, lang);
  const to = parts.reduce((s, p) => s + p.level, 0);
  if (to > CHARACTER_LEVEL_MAX) throw new LevelUpError('levelUpMax');
  const part = parts[index]!;
  const key = part.key;
  const die = key ? DND_CLASSES[key].die : (pick ?? DEFAULT_DIE);

  const oldProf = fieldNumber(c.values['prof']) ?? profBonus(from);
  const newProf = profBonus(to);
  const profValues = newProf > oldProf ? bumpProficient(c.values, oldProf, newProf - oldProf) : {};
  const slots = key ? slotValues(c.values, oldParts, parts) : { values: {}, changes: [] };
  const features = key ? classFeatures(key, part.level, lang) : [];
  const hitDice = hitDiceText(parts, lang);
  const head = lang === 'en' ? `Level ${part.level} ${part.label}` : `${part.label} ${part.level}`;

  const values: Values = {
    ...profValues,
    ...slots.values,
    class: formatClasses(parts),
    ...(newProf !== oldProf || c.values['prof'] === undefined ? { prof: newProf } : {}),
    ...(hitDice ? { hitDice } : {}),
    ...(features.length ? { features: appendFeatures(c.values['features'], head, features) } : {}),
  };
  return {
    ...{ from, to, cls: key, classLevel: part.level, die, conMod: con },
    prof: newProf !== oldProf ? { from: oldProf, to: newProf } : null,
    slots: slots.changes,
    features,
    values,
  };
}

/** Durchschnitt nach SRD: halber Würfel + 1. */
export const averageRoll = (die: number): number => die / 2 + 1;

/** TP-Zuwachs: Würfel (oder Durchschnitt/fester Wert) + KO, mindestens 1. */
export function hpGain(base: number, conMod: number): number {
  return Math.max(1, base + conMod);
}

/** TP-Werte nach dem Aufstieg. */
export function withHp(values: Values, gain: number): Values {
  const max = fieldNumber(values['hpMax']) ?? 0;
  const hp = fieldNumber(values['hp']);
  return { hpMax: max + gain, hp: hp === null ? max + gain : hp + gain };
}
