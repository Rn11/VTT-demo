import { z } from 'zod';
import type { Character, SheetItem } from './types';
import { abilityModifier, signed } from './sheets';
import { rollDice, type Rng } from './dice';
import { CAST_BONUS_KEY } from './sd-magic';
import { SYSTEM_ENTRIES } from './compendium-systems';
import { entryToSheetItem, type CompendiumEntry } from './compendium';
import { localizeEntry } from './compendium-i18n';
import { ASI_ABILITIES } from './subclasses';
import type { Name } from './levelup-data';
import type { Scores } from './chargen';
import {
  SD_ALIGNMENTS,
  SD_ALIGNMENT_KEYS,
  SD_ANCESTRIES,
  SD_ANCESTRY_KEYS,
  SD_BACKGROUNDS,
  SD_BACKGROUND_KEYS,
  SD_CLASSES,
  SD_CLASS_KEYS,
  SD_GEAR,
  SD_KIT,
  type SdClassKey,
  type SdGearKey,
  type SdTalent,
} from './chargen-sd-data';

export * from './chargen-sd-data';

/**
 * Geführte Charaktererstellung Shadowdark (Stufe 1): 3W6 der Reihe nach, Abstammung, Klasse,
 * Talentwurf (2W6), Startausrüstung. Würfe (Attribute, TP, Talente, Gold) macht nur der Server;
 * `buildShadowdark` ist rein und bekommt die Ergebnisse.
 */

type Lang = 'de' | 'en';
type Values = Character['values'];

/** 3W6 je Attribut, in der Reihenfolge ST, GE, KO, IN, WE, CH. */
export const SD_ABILITY_ROLL_EXPRESSION = Array.from({ length: 6 }, () => '3d6').join('+');
export const SD_TALENT_EXPRESSION = '2d6';
export const SD_GOLD_EXPRESSION = '2d6';
export const SD_LEVEL = 1;
const SD_SCORE_MIN = 3;
const SD_SCORE_MAX = 18;
const STAT_TALENT_PLUS = 2;
const BASE_AC = 10;
const LABEL_MAX = 40;
const SPELL_KEY_MAX = 40;

const oneLine = z
  .string()
  .trim()
  .max(LABEL_MAX)
  .regex(/^[^\n\r]*$/);
const score = z.number().int().min(SD_SCORE_MIN).max(SD_SCORE_MAX);

export const sdChoiceSchema = z.object({
  ancestry: z.enum(SD_ANCESTRY_KEYS),
  cls: z.enum(SD_CLASS_KEYS),
  alignment: z.enum(SD_ALIGNMENT_KEYS),
  background: z.enum(SD_BACKGROUND_KEYS),
  backgroundName: oneLine.optional(),
  deity: oneLine.optional(),
  /** Gewürfelte Werte in Reihenfolge (keine Umverteilung). */
  scores: z.object({ str: score, dex: score, con: score, int: score, wis: score, cha: score }),
  spells: z.array(z.string().min(1).max(SPELL_KEY_MAX)).max(4),
});
export type SdChoice = z.infer<typeof sdChoiceSchema>;

export const sdChargenMessages = [
  /** Fertigen Shadowdark-Bogen Stufe 1 anlegen; Spieler nur für sich selbst. */
  z.object({
    type: z.literal('character.buildShadowdark'),
    name: z.string().trim().min(1).max(120),
    ownerPlayerId: z.string().min(1).max(64).nullable(),
    choice: sdChoiceSchema,
    lang: z.enum(['de', 'en']).optional(),
  }),
] as const;

export class SdChargenError extends Error {
  constructor(public readonly code: 'chargenChoice' | 'chargenSpells') {
    super(code);
  }
}

const tr = (n: Name, lang: Lang) => n[lang === 'en' ? 1 : 0];
const sdSpell = (key: string): CompendiumEntry | undefined =>
  SYSTEM_ENTRIES.find((e) => e.id === `sd-s-${key}`);

/** Zauber Stufe 1, aus denen die Klasse wählt (leer = kein Zauberwirker). */
export function sdSpellOptions(cls: SdClassKey): CompendiumEntry[] {
  return (SD_CLASSES[cls].spells?.list ?? [])
    .map(sdSpell)
    .filter((e): e is CompendiumEntry => Boolean(e));
}

export const sdSpellCount = (cls: SdClassKey): number => SD_CLASSES[cls].spells?.count ?? 0;

/** Wirft SdChargenError, wenn die Wahl nicht passt. */
export function validateSdChoice(c: SdChoice): void {
  if (c.background !== 'custom' && c.backgroundName) throw new SdChargenError('chargenChoice');
  const options = sdSpellOptions(c.cls).map((e) => e.id.replace(/^sd-s-/, ''));
  const ok =
    c.spells.length === sdSpellCount(c.cls) &&
    new Set(c.spells).size === c.spells.length &&
    c.spells.every((k) => options.includes(k));
  if (!ok) throw new SdChargenError('chargenSpells');
}

/** Ausdruck für den TP-Wurf (Zwerg: Vorteil). */
export function sdHpExpression(c: Pick<SdChoice, 'ancestry' | 'cls'>): string {
  const die = SD_CLASSES[c.cls].die;
  return SD_ANCESTRIES[c.ancestry].hpAdvantage ? `2d${die}kh1` : `1d${die}`;
}

export const sdTalentRolls = (c: Pick<SdChoice, 'ancestry'>): number =>
  SD_ANCESTRIES[c.ancestry].extraTalent ? 2 : 1;

/** Talent aus der 2W6-Tabelle: 2 | 3–6 | 7–9 | 10–11 | 12. */
export function sdTalentFor(cls: SdClassKey, roll: number): SdTalent {
  const t = SD_CLASSES[cls].talents;
  if (roll <= 2) return t[0];
  if (roll <= 6) return t[1];
  if (roll <= 9) return t[2];
  if (roll <= 11) return t[3];
  return t[4];
}

export interface SdRolls {
  hp: number;
  talents: number[];
  gold: number;
}

/** Alle Würfe für den Bau (nur Server). */
export function rollShadowdark(
  c: Pick<SdChoice, 'ancestry' | 'cls'>,
  rng: Rng,
): SdRolls & { hpExpression: string } {
  const hpExpression = sdHpExpression(c);
  return {
    hpExpression,
    hp: rollDice(hpExpression, rng).total,
    talents: Array.from(
      { length: sdTalentRolls(c) },
      () => rollDice(SD_TALENT_EXPRESSION, rng).total,
    ),
    gold: rollDice(SD_GOLD_EXPRESSION, rng).total,
  };
}

function gearItem(key: SdGearKey, qty: number, lang: Lang): SheetItem {
  const g = SD_GEAR[key];
  return {
    kind: 'item',
    name: tr(g.name, lang),
    qty,
    note: tr(g.note, lang),
    roll: g.roll ?? '',
    uses: null,
    usesMax: null,
    ...(g.weapon ? { weapon: g.weapon } : {}),
    // Startrüstung und Schild sind angelegt (RK-Automatik rechnet damit).
    ...(g.armor || g.shield ? { equipped: true } : {}),
  };
}

/** RK: Rüstung (oder 10) + GE-Modifikator, Schild, Talente. */
export function sdArmorClass(cls: SdClassKey, dexMod: number, talentAc: number): number {
  const keys = SD_CLASSES[cls].gear.map(([k]) => SD_GEAR[k]);
  const body = keys.find((g) => g.armor)?.armor ?? BASE_AC;
  const shield = keys.find((g) => g.shield)?.shield ?? 0;
  return body + dexMod + shield + talentAc;
}

function spellItems(c: SdChoice, scores: Scores, lang: Lang): SheetItem[] {
  const sp = SD_CLASSES[c.cls].spells;
  if (!sp) return [];
  const check: SheetItem = {
    kind: 'ability',
    name: lang === 'en' ? 'Spellcasting check' : 'Zauberprobe',
    qty: 1,
    note: tr(SD_CLASSES[c.cls].features[0]!, lang),
    roll: `1d20${signed(abilityModifier(scores[sp.ability]))}`,
    uses: null,
    usesMax: null,
  };
  const spells = c.spells
    .map(sdSpell)
    .filter((e): e is CompendiumEntry => Boolean(e))
    .map((e) => {
      const local = localizeEntry(e, lang);
      return entryToSheetItem({ ...local, name: lang === 'en' ? e.nameEn || e.name : e.name });
    });
  return [check, ...spells];
}

function dailyItem(c: SdChoice, lang: Lang): SheetItem[] {
  const a = SD_ANCESTRIES[c.ancestry];
  if (!a.daily) return [];
  return [
    {
      kind: 'ability',
      name: tr(a.daily, lang),
      qty: 1,
      note: tr(a.trait, lang),
      roll: '',
      uses: 1,
      usesMax: 1,
    },
  ];
}

export interface SdBuilt {
  values: Values;
  items: SheetItem[];
  /** Gewürfelte Talente (Text) fürs Protokoll. */
  talents: string[];
}

function talentLines(talents: readonly SdTalent[], rolls: readonly number[], lang: Lang) {
  return talents.map((t, i) => `${tr(t.text, lang)} (2${lang === 'en' ? 'd' : 'W'}6: ${rolls[i]})`);
}

function backgroundLabel(c: SdChoice, lang: Lang): string {
  if (c.background === 'custom') return c.backgroundName ?? '';
  return tr(SD_BACKGROUNDS[c.background], lang);
}

/** Fertiger Shadowdark-Bogen Stufe 1 aus Wahl und Server-Würfen; prüft vorher. */
export function buildShadowdark(c: SdChoice, rolls: SdRolls, lang: Lang = 'de'): SdBuilt {
  validateSdChoice(c);
  const anc = SD_ANCESTRIES[c.ancestry];
  const cls = SD_CLASSES[c.cls];
  const talents = rolls.talents.map((r) => sdTalentFor(c.cls, r));
  const scores = talents.reduce<Scores>(
    (acc, t) =>
      t.stat ? { ...acc, [t.stat]: Math.min(SD_SCORE_MAX, acc[t.stat] + STAT_TALENT_PLUS) } : acc,
    { ...c.scores },
  );
  const mod = (k: (typeof ASI_ABILITIES)[number]) => abilityModifier(scores[k]);
  const talentHp = talents.reduce((s, t) => s + (t.hp ?? 0), 0);
  const talentAc = talents.reduce((s, t) => s + (t.ac ?? 0), 0);
  const hp = Math.max(1, rolls.hp + mod('con')) + (anc.hpBonus ?? 0) + talentHp;
  const castBonus = talents.reduce((s, t) => s + (t.cast ?? 0), 0);
  const lines = talentLines(talents, rolls.talents, lang);
  const bg = backgroundLabel(c, lang);

  const values: Values = {
    ancestry: tr(anc.name, lang),
    class: tr(cls.name, lang),
    level: SD_LEVEL,
    xp: 0,
    alignment: tr(SD_ALIGNMENTS[c.alignment], lang),
    ...(bg ? { background: bg } : {}),
    ...(c.deity ? { deity: c.deity } : {}),
    ...scores,
    ac: sdArmorClass(c.cls, mod('dex'), talentAc),
    acAuto: true,
    ...(talentAc ? { acBonus: talentAc } : {}),
    ...(castBonus ? { [CAST_BONUS_KEY]: castBonus } : {}),
    hpMax: hp,
    hp,
    languages: tr(anc.languages, lang),
    luck: false,
    gold: rolls.gold,
    talents: [tr(anc.trait, lang), ...cls.features.map((f) => tr(f, lang)), ...lines].join('\n'),
  };
  const gear = [...cls.gear, ...SD_KIT].map(([k, n]) => gearItem(k, n, lang));
  return {
    values,
    items: [...gear, ...dailyItem(c, lang), ...spellItems(c, scores, lang)],
    talents: talents.map((t) => tr(t.text, lang)),
  };
}

/** Werte in Wurfreihenfolge aus einem Wurf mit SD_ABILITY_ROLL_EXPRESSION. */
export function sdScoresFromValues(values: readonly number[]): Scores | null {
  if (values.length !== ASI_ABILITIES.length) return null;
  return Object.fromEntries(ASI_ABILITIES.map((k, i) => [k, values[i]!])) as Scores;
}
