import { z } from 'zod';
import type { Character, SheetItem } from './types';
import { abilityModifier, fieldBonus, fieldNumber, getTemplate } from './sheets';

/**
 * Magische Gegenstände (D&D 5e, SRD 5.1): Einstimmung (höchstens drei) und automatische Boni.
 * +X-Waffen (Angriff/Schaden), RK- und Rettungswurf-Boni (Schutzring, Schutzumhang,
 * Armschienen) und Attribut-setzende Gegenstände (Gürtel der Riesenstärke). Magische Rüstung
 * und Schilde („Plattenpanzer +1“, „Schild +2“) laufen über `armor.ts`.
 * Wirksam ist ein Gegenstand mit Anzahl > 0 und – falls verlangt – Einstimmung.
 */

export const MAGIC_ABILITIES = ['str', 'dex', 'con', 'int', 'wis', 'cha'] as const;
export type MagicAbility = (typeof MAGIC_ABILITIES)[number];

export interface MagicProps {
  /** Verlangt Einstimmung. */
  attune?: boolean;
  /** Waffe: +X auf Angriff und Schaden. */
  bonus?: number;
  /** +X auf die Rüstungsklasse. */
  ac?: number;
  /** RK-Bonus nur ohne Rüstung und Schild (Armschienen der Verteidigung). */
  noArmor?: boolean;
  /** +X auf alle Rettungswürfe. */
  saves?: number;
  /** Setzt einen Attributswert (wirkt nur, wenn er höher ist). */
  set?: { ability: MagicAbility; value: number };
}

/** Vorlagen mit Einstimmung, RK-/Rettungs- und Attributboni (Waffen-Boni: alle Waffensysteme). */
export const MAGIC_TEMPLATES: ReadonlySet<string> = new Set(['dnd5e']);
/** Höchstzahl eingestimmter Gegenstände. */
export const ATTUNE_MAX = 3;
export const MAGIC_BONUS_MAX = 3;
export const MAGIC_SCORE_MAX = 30;

const bonusSchema = z.number().int().min(1).max(MAGIC_BONUS_MAX).optional();
export const magicSchema = z.object({
  attune: z.boolean().optional(),
  bonus: bonusSchema,
  ac: bonusSchema,
  noArmor: z.boolean().optional(),
  saves: bonusSchema,
  set: z
    .object({
      ability: z.enum(MAGIC_ABILITIES),
      value: z.number().int().min(1).max(MAGIC_SCORE_MAX),
    })
    .optional(),
});

const NAME_BONUS = /\s\+([1-3])$/;

/** Magie eines Bogen-Gegenstands: eigene Angabe, sonst „+X“ am Namen einer Waffe. */
export function magicOf(it: SheetItem): MagicProps | null {
  if (it.kind !== 'item') return null;
  if (it.magic) return it.magic;
  const m = it.weapon ? NAME_BONUS.exec(it.name) : null;
  return m ? { bonus: Number(m[1]) } : null;
}

/** Wirkt der Gegenstand gerade (vorhanden, ggf. eingestimmt)? */
export function magicActive(it: SheetItem): boolean {
  const m = magicOf(it);
  return !!m && it.qty > 0 && (!m.attune || it.attuned === true);
}

/** Waffenbonus (+X auf Angriff/Schaden) eines wirksamen Gegenstands. */
export const weaponMagicBonus = (it: SheetItem): number =>
  magicActive(it) ? (magicOf(it)?.bonus ?? 0) : 0;

export const attunedCount = (items: readonly SheetItem[]): number =>
  items.filter((it) => it.attuned).length;

/** Einstimmen bzw. lösen; über der Höchstzahl bleibt alles unverändert. */
export function attuneItem(items: readonly SheetItem[], index: number, on: boolean): SheetItem[] {
  if (on && attunedCount(items) >= ATTUNE_MAX) return [...items];
  return items.map((it, i) => {
    if (i !== index) return it;
    if (on) return { ...it, attuned: true };
    const { attuned: _drop, ...rest } = it;
    return rest;
  });
}

export interface MagicSource {
  name: string;
  bonus: number;
}

export interface MagicEffects {
  ac: (MagicSource & { noArmor: boolean })[];
  saves: MagicSource[];
  /** Höchster gesetzter Wert je Attribut. */
  set: Partial<Record<MagicAbility, MagicSource>>;
}

/** Wirksame Boni aller Gegenstände (ohne Rüstung/Schild selbst). */
export function magicEffects(items: readonly SheetItem[]): MagicEffects {
  const fx: MagicEffects = { ac: [], saves: [], set: {} };
  for (const it of items) {
    const m = magicActive(it) ? magicOf(it) : null;
    if (!m) continue;
    if (m.ac) fx.ac.push({ name: it.name, bonus: m.ac, noArmor: !!m.noArmor });
    if (m.saves) fx.saves.push({ name: it.name, bonus: m.saves });
    const prev = m.set ? fx.set[m.set.ability] : undefined;
    if (m.set && (!prev || m.set.value > prev.bonus))
      fx.set[m.set.ability] = { name: it.name, bonus: m.set.value };
  }
  return fx;
}

const SAVE_FIELDS = ['saveStr', 'saveDex', 'saveCon', 'saveInt', 'saveWis', 'saveCha'];
const DEFAULT_SCORE = 10;
type Values = Character['values'];
type MagicSheet = Pick<Character, 'templateId' | 'values'> & {
  items?: readonly SheetItem[];
};

/**
 * Wirksame Bogenwerte mit Magie: gesetzte Attribute (abhängige, selbst eingetragene Boni
 * ziehen mit) und Rettungswurf-Boni. Die gespeicherten Werte bleiben unverändert.
 */
export function magicValues(c: MagicSheet): Values {
  if (!c.items || !MAGIC_TEMPLATES.has(c.templateId)) return c.values;
  const fx = magicEffects(c.items);
  const sets = Object.entries(fx.set) as [MagicAbility, MagicSource][];
  if (!sets.length && !fx.saves.length) return c.values;
  const fields = getTemplate(c.templateId).sections.flatMap((s) => s.fields);
  const out: Values = { ...c.values };
  for (const [ab, src] of sets) {
    const old = fieldNumber(c.values[ab]) ?? DEFAULT_SCORE;
    if (src.bonus <= old) continue;
    out[ab] = src.bonus;
    const delta = abilityModifier(src.bonus) - abilityModifier(old);
    for (const f of fields) {
      const own = f.base === ab && !f.mod ? fieldNumber(c.values[f.key]) : null;
      if (own !== null) out[f.key] = own + delta;
    }
  }
  const saves = fx.saves.reduce((s, x) => s + x.bonus, 0);
  if (saves)
    for (const f of fields)
      if (SAVE_FIELDS.includes(f.key)) out[f.key] = (fieldBonus(f, out[f.key], out) ?? 0) + saves;
  return out;
}

/** Bogen mit wirksamen (magischen) Werten; ohne Magie derselbe Bogen. */
export function withMagic<C extends MagicSheet>(c: C): C {
  const values = magicValues(c);
  return values === c.values ? c : { ...c, values };
}

const ABILITY_WORDS: Record<string, MagicAbility> = {
  stärke: 'str',
  strength: 'str',
  geschicklichkeit: 'dex',
  dexterity: 'dex',
  konstitution: 'con',
  constitution: 'con',
  intelligenz: 'int',
  intelligence: 'int',
  weisheit: 'wis',
  wisdom: 'wis',
  charisma: 'cha',
};

/**
 * Magie aus Kurzinfo und Text eines Kompendium-Gegenstands (auch eigene Einträge):
 * „(Einstimmung)“, „+1 auf Angriffs- und Schadenswürfe“, „+1 auf RK und Rettungswürfe“,
 * „+2 auf RK ohne Rüstung und Schild“, „Stärke wird 21“ (englisch entsprechend).
 */
export function magicFromText(meta: string, text: string): MagicProps | null {
  const m: MagicProps = {};
  if (/einstimmung|attunement/i.test(meta)) m.attune = true;
  const plus = /\+([1-3])\s+(?:auf|to)\s+([^.;]+)/i.exec(text);
  if (plus) {
    const n = Number(plus[1]);
    const what = plus[2]!;
    if (/angriff|attack/i.test(what)) m.bonus = n;
    if (/\b(rk|ac)\b/i.test(what)) m.ac = n;
    if (/rettung|saving/i.test(what)) m.saves = n;
    if (m.ac && /ohne rüstung|no armor|not wearing armor/i.test(what)) m.noArmor = true;
  }
  const set =
    /\b(stärke|geschicklichkeit|konstitution|intelligenz|weisheit|charisma)\s+wird\s+(\d{1,2})\b/i.exec(
      text,
    ) ??
    /\b(strength|dexterity|constitution|intelligence|wisdom|charisma)\s+(?:score\s+)?becomes\s+(\d{1,2})\b/i.exec(
      text,
    );
  const value = set ? Number(set[2]) : 0;
  if (set && value >= 1 && value <= MAGIC_SCORE_MAX)
    m.set = { ability: ABILITY_WORDS[set[1]!.toLowerCase()]!, value };
  return Object.keys(m).length ? m : null;
}
