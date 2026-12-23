import { z } from 'zod';
import { cocDamageBonus, dgDamageBonus } from './chargen-inv';
import { COC_SKILLS, DG_SKILLS, type InvSkill } from './chargen-inv-data';
import { parseDice } from './dice';
import { FIRE_MODES, FIRE_RATES, fireModeSchema, fireModes, fireRateOf } from './percentFire';
import { fieldNumber } from './sheets';
import { OTHER_SKILLS, parseSkillLines, type SkillLine } from './skill-lines';
import type { Character, QuickRoll, SheetItem } from './types';
import { canUse, itemUse } from './uses';

/**
 * Waffen in Call of Cthulhu und Delta Green: Angegriffen wird mit einem W100 gegen die Fertigkeit
 * der Waffe. Welche das ist, steht am Gegenstand (`percent`) oder ergibt sich aus der Kurzinfo.
 */

export type PercentSystem = 'coc7' | 'deltagreen';
export const percentSystem = (templateId: string): PercentSystem | null =>
  templateId === 'coc7' || templateId === 'deltagreen' ? templateId : null;

const SKILLS: Record<PercentSystem, Readonly<Record<string, InvSkill>>> = {
  coc7: COC_SKILLS,
  deltagreen: DG_SKILLS,
};

/** Waffenfertigkeiten je System (Reihenfolge der Auswahl am Bogen). */
export const WEAPON_SKILLS = {
  coc7: ['brawl', 'handgun', 'rifle', 'throw'],
  deltagreen: ['unarmed', 'melee', 'firearms', 'athletics'],
} as const satisfies Record<PercentSystem, readonly string[]>;
export const NO_WEAPON = 'none';
export type WeaponSkill = (typeof WEAPON_SKILLS)[PercentSystem][number];

const MELEE_SKILLS: ReadonlySet<string> = new Set(['brawl', 'unarmed', 'melee']);
export const isMeleeSkill = (skill: string): boolean => MELEE_SKILLS.has(skill);

const LETHALITY_MAX = 99;
const lethality = z.number().int().min(1).max(LETHALITY_MAX);

/** Angaben am Gegenstand; fehlt = aus der Kurzinfo gelesen. */
export const percentWeaponSchema = z.object({
  skill: z.enum([...WEAPON_SKILLS.coc7, ...WEAPON_SKILLS.deltagreen, NO_WEAPON]),
  /** Schadensbonus aus Stärke (und Größe) zählt dazu. */
  bonus: z.boolean().optional(),
  /** Stich- oder Schusswaffe: Extremerfolg würfelt zusätzlich (Call of Cthulhu). */
  impale: z.boolean().optional(),
  /** Tödlichkeitswert in Prozent (Delta Green). */
  lethality: lethality.optional(),
  /** Schüsse je Runde bzw. Feuerstöße; fehlt = aus der Notiz gelesen. */
  fire: z.enum(FIRE_RATES).optional(),
});
export type PercentWeapon = z.infer<typeof percentWeaponSchema>;

/** Prozentangriff eines Schnellwurfs; der Schaden steht im „⚔“-Eintrag dahinter. */
export const percentAttackSchema = z.object({
  /** Wert der Fertigkeit. */
  value: z.number().int().min(0).max(999),
  melee: z.boolean(),
  /** Bogenfeld bzw. Fertigkeit; fehlt bei Kreaturen. */
  skill: z.string().max(40).optional(),
  impale: z.boolean().optional(),
  lethality: lethality.optional(),
  /** Wählbare Feuerarten außer dem Einzelschuss. */
  fire: z.array(fireModeSchema).max(FIRE_MODES.length).optional(),
  /** Reichweiten in Metern (normal, schwierig, extrem) bzw. nur die Grundreichweite. */
  range: z.array(z.number().min(0).max(10_000)).min(1).max(3).optional(),
  /** Waffenwürfel ohne Schadensbonus. */
  dice: z
    .string()
    .max(200)
    .refine((x) => termsOf(x).length > 0)
    .optional(),
});
export type PercentAttack = z.infer<typeof percentAttackSchema>;

type Sheet = Pick<Character, 'templateId' | 'values'>;

/** Zeile unter „Weitere Fertigkeiten“ zu einer Fertigkeit ohne eigenes Bogenfeld. */
export function percentSkillLine(c: Sheet, key: string): SkillLine | undefined {
  const system = percentSystem(c.templateId);
  const skill = system && SKILLS[system][key];
  if (!skill || skill.field) return undefined;
  const names = skill.name.map((n) => n.toLowerCase());
  return parseSkillLines(c.values[OTHER_SKILLS]).find((x) => names.includes(x.name.toLowerCase()));
}

/** Wert einer Fertigkeit: Bogenfeld bzw. Zeile unter „Weitere Fertigkeiten“, sonst Grundwert. */
export function percentSkill(c: Sheet, key: string): number {
  const system = percentSystem(c.templateId);
  const skill = system && SKILLS[system][key];
  if (!skill) return 0;
  const own = skill.field ? fieldNumber(c.values[key]) : (percentSkillLine(c, key)?.value ?? null);
  if (own !== null) return Math.max(0, own);
  if (typeof skill.base === 'number') return skill.base;
  return Math.floor((fieldNumber(c.values['dex']) ?? 0) / 2);
}

/** Name einer Fertigkeit (deutsch, englisch). */
export const percentSkillName = (system: PercentSystem, key: string) => SKILLS[system][key]?.name;

/** Schadensbonus als Anhang („+1d4“), leer ohne Werte. */
export function damageBonus(c: Sheet): string {
  const str = fieldNumber(c.values['str']);
  if (str === null) return '';
  if (c.templateId === 'deltagreen') return dgDamageBonus(str);
  const siz = fieldNumber(c.values['siz']);
  return siz === null ? '' : cocDamageBonus({ str, siz });
}

type SkillWords = readonly (readonly [RegExp, WeaponSkill])[];
const WORDS: Record<PercentSystem, SkillWords> = {
  coc7: [
    [/faustfeuerwaffe|handgun|pistole?\b|revolver/i, 'handgun'],
    [/gewehr|flinte|rifle|shotgun/i, 'rifle'],
    [/nahkampf|handgemenge|melee|brawl/i, 'brawl'],
    [/\bwurf|thrown/i, 'throw'],
  ],
  deltagreen: [
    [/schusswaffe|firearm|faustfeuerwaffe|handgun/i, 'firearms'],
    [/waffenlos|unarmed/i, 'unarmed'],
    [/nahkampf|melee/i, 'melee'],
    [/\bwurf|thrown/i, 'athletics'],
  ],
};
/** Explosionen treffen eine Fläche, keinen Einzelnen. */
const AREA = /radius/i;
const SHARP =
  /messer|dolch|klinge|schwert|säbel|speer|harpune|knife|dagger|blade|sword|spear|harpoon/i;
const FIREARM_SKILLS: ReadonlySet<string> = new Set(['handgun', 'rifle', 'firearms']);
export const isFirearmSkill = (skill: string): boolean => FIREARM_SKILLS.has(skill);

/** Kurzinfo vor dem „ – “ (danach folgt Regeltext). */
const metaOf = (note: string): string => note.split(' – ')[0] ?? '';

const RANGE = /(\d+)(?:\s*\/\s*(\d+))?(?:\s*\/\s*(\d+))?\s*(?:m|yd)\b/i;
/** Reichweiten aus der Kurzinfo („15 m“, „10/20/50 m“); Yard zählen wie Meter. */
export function percentRange(note: string): number[] | undefined {
  const m = RANGE.exec(metaOf(note));
  return m ? m.slice(1).filter(Boolean).map(Number) : undefined;
}

const termsOf = (expression: string) => {
  try {
    return parseDice(expression);
  } catch {
    // Freitext statt Würfeln: keine Waffe.
    return [];
  }
};

/** Waffenangaben eines Gegenstands: eigene, sonst aus Kurzinfo und Name gelesen; null = keine Waffe. */
export function percentWeaponOf(templateId: string, it: SheetItem): PercentWeapon | null {
  const system = percentSystem(templateId);
  if (!system || it.kind !== 'item') return null;
  if (it.percent) return it.percent.skill === NO_WEAPON ? null : it.percent;
  const terms = termsOf(it.roll);
  const meta = metaOf(it.note);
  if (!terms.some((x) => x.type === 'dice') || AREA.test(meta)) return null;
  const skill = WORDS[system].find(([re]) => re.test(meta))?.[1];
  if (!skill) return null;
  const impale = FIREARM_SKILLS.has(skill) || SHARP.test(it.name);
  return {
    skill,
    // Steht hinter dem Waffenwürfel schon etwas, ist der Bonus eingerechnet.
    ...(isMeleeSkill(skill) && terms.length === 1 ? { bonus: true } : {}),
    ...(impale ? { impale: true } : {}),
  };
}

/** Angriff und Schaden einer Waffe auf diesem Bogen; null = keine Waffe. */
export function percentWeaponAttack(
  c: Sheet,
  it: SheetItem,
): { attack: PercentAttack; damage: string } | null {
  const w = percentWeaponOf(c.templateId, it);
  if (!w || (!w.lethality && !termsOf(it.roll).length)) return null;
  const dice = termsOf(it.roll).length ? it.roll : '';
  const melee = isMeleeSkill(w.skill);
  const range = melee ? undefined : percentRange(it.note);
  const system = percentSystem(c.templateId);
  const fire =
    system && isFirearmSkill(w.skill)
      ? [...fireModes(system, w.fire ?? fireRateOf(w.skill, it.note))]
      : [];
  return {
    attack: {
      value: percentSkill(c, w.skill),
      melee,
      skill: w.skill,
      ...(dice ? { dice } : {}),
      ...(w.impale ? { impale: true } : {}),
      ...(w.lethality ? { lethality: w.lethality } : {}),
      ...(range ? { range } : {}),
      ...(fire.length ? { fire } : {}),
    },
    damage: dice ? `${dice}${w.bonus ? damageBonus(c) : ''}` : '',
  };
}

/** Angriffspaare („Revolver“, „Revolver ⚔“) aller Waffen im Inventar. */
export function percentWeaponRolls(
  c: Pick<Character, 'templateId' | 'values' | 'items'>,
): QuickRoll[] {
  return c.items.flatMap((it): QuickRoll[] => {
    const a = it.qty > 0 ? percentWeaponAttack(c, it) : null;
    if (!a) return [];
    const use = itemUse(c, it);
    return [
      {
        label: it.name,
        expression: 'd100',
        cost: 'attack',
        percent: a.attack,
        ...(use ? { use, usable: canUse(c, it) } : {}),
      },
      ...(a.damage ? [{ label: `${it.name} ⚔`, expression: a.damage }] : []),
    ];
  });
}

export const RANGED_WORDS =
  /fernkampf|ranged|pistole?\b|revolver|gewehr|flinte|rifle|shotgun|\bgun\b|schusswaffe|firearm|\bwurf/i;

/** Prozentangriff einer Kreatur aus Name und Beschreibung. */
export function creaturePercentAttack(name: string, text: string, value: number): PercentAttack {
  const melee = !RANGED_WORDS.test(`${name} ${text}`);
  return {
    value: Math.max(0, value),
    melee,
    ...(!melee || SHARP.test(name) ? { impale: true } : {}),
  };
}

const CREATURE_LABEL = /^(.*) \((\d{1,3}) ?%\)$/;

/** Eigene Schnellwürfe „Biss (40 %)“ älterer Kreaturbögen sind ebenfalls Angriffe. */
export function withPercentAttacks(templateId: string, rolls: readonly QuickRoll[]): QuickRoll[] {
  if (!percentSystem(templateId)) return [...rolls];
  return rolls.map((q) => {
    const m = q.percent || q.expression !== 'd100' ? null : CREATURE_LABEL.exec(q.label);
    return m ? { ...q, percent: creaturePercentAttack(m[1]!, '', Number(m[2])) } : q;
  });
}

/** Schadenswurf zum Prozentangriff `i` (der „⚔“-Eintrag dahinter). */
export function percentDamage(rolls: readonly QuickRoll[], i: number): string | undefined {
  const next = rolls[i + 1];
  return next?.label.endsWith('⚔') ? next.expression : undefined;
}
