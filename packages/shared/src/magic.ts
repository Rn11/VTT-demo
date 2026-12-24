import { z } from 'zod';
import type { Character, SheetItem } from './types';
import { abilityModifier, fieldBonus, fieldNumber, getTemplate } from './sheets';

/**
 * Magische Gegenstände (D&D 5e, SRD 5.1): Einstimmung (höchstens drei) und automatische Boni.
 * +X-Waffen (Angriff/Schaden), RK- und Rettungswurf-Boni (Schutzring, Schutzumhang,
 * Armschienen), Zauberangriff und Zauber-SG (Kriegsmagierstab, Robe des Erzmagiers), Attribute
 * setzen (Gürtel der Riesenstärke) oder steigern (Ionensteine). Magische Rüstung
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
  /** Steigert einen Attributswert um `value`, höchstens bis 20 (Ionenstein, Zwergengürtel). */
  add?: { ability: MagicAbility; value: number };
  /** +X auf Zauberangriffe. */
  spell?: number;
  /** +X auf den Zauber-SG. */
  spellDc?: number;
}

/** Vorlagen mit Einstimmung, RK-/Rettungs- und Attributboni (Waffen-Boni: alle Waffensysteme). */
export const MAGIC_TEMPLATES: ReadonlySet<string> = new Set(['dnd5e']);
/** Höchstzahl eingestimmter Gegenstände. */
export const ATTUNE_MAX = 3;
export const MAGIC_BONUS_MAX = 3;
export const MAGIC_SCORE_MAX = 30;
/** Gesteigerte Attribute (`add`) enden hier. */
export const MAGIC_ADD_CAP = 20;
export const MAGIC_ADD_MAX = 4;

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
  add: z
    .object({
      ability: z.enum(MAGIC_ABILITIES),
      value: z.number().int().min(1).max(MAGIC_ADD_MAX),
    })
    .optional(),
  spell: bonusSchema,
  spellDc: bonusSchema,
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
  add: (MagicSource & { ability: MagicAbility })[];
  spell: MagicSource[];
  spellDc: MagicSource[];
}

/** Wirksame Boni aller Gegenstände (ohne Rüstung/Schild selbst). */
export function magicEffects(items: readonly SheetItem[]): MagicEffects {
  const fx: MagicEffects = { ac: [], saves: [], set: {}, add: [], spell: [], spellDc: [] };
  for (const it of items) {
    const m = magicActive(it) ? magicOf(it) : null;
    if (!m) continue;
    if (m.ac) fx.ac.push({ name: it.name, bonus: m.ac, noArmor: !!m.noArmor });
    if (m.saves) fx.saves.push({ name: it.name, bonus: m.saves });
    if (m.spell) fx.spell.push({ name: it.name, bonus: m.spell });
    if (m.spellDc) fx.spellDc.push({ name: it.name, bonus: m.spellDc });
    if (m.add) fx.add.push({ name: it.name, bonus: m.add.value, ability: m.add.ability });
    const prev = m.set ? fx.set[m.set.ability] : undefined;
    if (m.set && (!prev || m.set.value > prev.bonus))
      fx.set[m.set.ability] = { name: it.name, bonus: m.set.value };
  }
  return fx;
}

const SAVE_FIELDS = ['saveStr', 'saveDex', 'saveCon', 'saveInt', 'saveWis', 'saveCha'];
const DEFAULT_SCORE = 10;
type Values = Character['values'];
const sum = (list: readonly MagicSource[]) => list.reduce((s, x) => s + x.bonus, 0);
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
  const changed = MAGIC_ABILITIES.filter(
    (ab) => fx.set[ab] || fx.add.some((x) => x.ability === ab),
  );
  if (!changed.length && !fx.saves.length) return c.values;
  const fields = getTemplate(c.templateId).sections.flatMap((s) => s.fields);
  const out: Values = { ...c.values };
  for (const ab of changed) {
    const old = fieldNumber(c.values[ab]) ?? DEFAULT_SCORE;
    const base = Math.max(old, fx.set[ab]?.bonus ?? 0);
    const plus = sum(fx.add.filter((x) => x.ability === ab));
    const score = Math.max(base, Math.min(MAGIC_ADD_CAP, base + plus));
    if (score <= old) continue;
    out[ab] = score;
    const delta = abilityModifier(score) - abilityModifier(old);
    for (const f of fields) {
      const own = f.base === ab && !f.mod ? fieldNumber(c.values[f.key]) : null;
      if (own !== null) out[f.key] = own + delta;
    }
  }
  const saves = sum(fx.saves);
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

/** Magischer Zuschlag auf Zauberangriff und Zauber-SG. */
export function spellMagic(c: { templateId?: string; items?: readonly SheetItem[] }): {
  attack: number;
  dc: number;
} {
  if (!c.items || !c.templateId || !MAGIC_TEMPLATES.has(c.templateId)) return { attack: 0, dc: 0 };
  const fx = magicEffects(c.items);
  return { attack: sum(fx.spell), dc: sum(fx.spellDc) };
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

const SPELL_ATTACK = /zauberangriff\w*|spell attack( rolls?)?/gi;
const SPELL_DC = /zauber-sg|spell save dc/i;

/**
 * Magie aus Kurzinfo und Text eines Kompendium-Gegenstands (auch eigene Einträge):
 * „(Einstimmung)“, „+1 auf Angriffs- und Schadenswürfe“, „+1 auf RK und Rettungswürfe“,
 * „+2 auf RK ohne Rüstung und Schild“, „+2 auf Zauber-SG und Zauberangriffe“, „Stärke wird 21“,
 * „Stärke steigt um 2“ (englisch entsprechend).
 */
export function magicFromText(meta: string, text: string): MagicProps | null {
  const m: MagicProps = {};
  if (/einstimmung|attunement/i.test(meta)) m.attune = true;
  for (const plus of text.matchAll(/\+([1-3])\s+(?:bonus\s+)?(?:auf|to)\s+([^.;]+)/gi)) {
    const n = Number(plus[1]);
    const what = plus[2]!.replace(SPELL_ATTACK, '');
    if (what !== plus[2]) m.spell = n;
    if (SPELL_DC.test(what)) m.spellDc = n;
    if (/angriff|attack/i.test(what)) m.bonus = n;
    if (/\b(rk|ac)\b/i.test(what)) m.ac = n;
    if (/rettung|saving/i.test(what)) m.saves = n;
    if (m.ac && /ohne rüstung|no armor|not wearing armor/i.test(what)) m.noArmor = true;
  }
  const set =
    /\b(stärke|geschicklichkeit|konstitution|intelligenz|weisheit|charisma)(?:wert)?\s+(?:wird|beträgt|ist)\s+(\d{1,2})\b(?!\s+oder)/i.exec(
      text,
    ) ??
    /\b(strength|dexterity|constitution|intelligence|wisdom|charisma)\s+(?:score\s+)?(?:becomes|is|changes to)\s+(\d{1,2})\b(?!\s+or)/i.exec(
      text,
    );
  const add =
    /\b(stärke|geschicklichkeit|konstitution|intelligenz|weisheit|charisma)\s+steigt\s+um\s+([1-4])\b/i.exec(
      text,
    ) ??
    /\b(strength|dexterity|constitution|intelligence|wisdom|charisma)\s+(?:score\s+)?increases\s+by\s+([1-4])\b/i.exec(
      text,
    );
  if (add) m.add = { ability: ABILITY_WORDS[add[1]!.toLowerCase()]!, value: Number(add[2]) };
  const value = set ? Number(set[2]) : 0;
  if (set && value >= 1 && value <= MAGIC_SCORE_MAX)
    m.set = { ability: ABILITY_WORDS[set[1]!.toLowerCase()]!, value };
  return Object.keys(m).length ? m : null;
}
