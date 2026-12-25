import { z } from 'zod';
import { characterLanguages, LANGUAGE_FIELD } from './languages';
import { crValue, monsterQuickRolls, monsterSheetValues, monsterSize } from './compendium';
import type { CompendiumEntry, MonsterStats } from './compendium';
import { rulesOf, type Edition } from './edition';
import { isRuleItem, ownRuleLevel } from './own-rules';
import { exhaustionHpClamp } from './exhaustion';
import { HOUR } from './gametime';
import { parseClasses } from './levelup';
import { flyMeters } from './movement';
import { SENSES } from './lighting';
import { abilityModifier, fieldNumber, getTemplate } from './sheets';
import type { Character, QuickRoll, SheetItem } from './types';
import { characterLevel } from './upcast';

/**
 * Gestalt wechseln (D&D 5e): Tiergestalt und Verwandlung legen die Werte eines Kompendium-Monsters
 * über den Bogen. Der Bogen bleibt derselbe (Name, Klasse, Zauberplätze, Münzen, EP laufen weiter);
 * nur die ersetzten Felder werden gemerkt und kommen beim Zurückverwandeln wieder.
 *
 * - `wild` (Tiergestalt): geistige Attribute, Übungen und Klassenmerkmale bleiben.
 * - `polymorph` (Verwandlung): alles kommt vom Monster.
 *
 * Regelstand 2024: Die eigenen TP bleiben, dazu kommen temporäre.
 */
export const FORM_MODES = ['wild', 'polymorph'] as const;
export type FormMode = (typeof FORM_MODES)[number];

/** Bogenvorlage, die Gestalten kennt. */
export const FORM_TEMPLATE = 'dnd5e';

/** Laufende Gestalt am Bogen. */
export interface CharacterForm {
  mode: FormMode;
  entryId: string;
  name: string;
  /** Eigene Trefferpunkte, die unter der Gestalt warten; null = Bogen ohne TP. */
  hp: number | null;
  hpMax: number | null;
  /** Die eigenen TP gelten auch in der Gestalt (Regelstand 2024). */
  ownHp?: true;
  /** Restdauer in Sekunden Spielzeit; fehlt = ohne Ablauf (von der SL ohne Wirker gesetzt). */
  left?: number;
  /** Ein anderer Wirker hält die Verwandlung: Der Besitzer kann sie nicht selbst beenden. */
  foreign?: boolean;
}

/** Gemerkter Teil des eigenen Bogens; null = Feld war nicht gesetzt. */
export interface SavedSheet {
  values: Record<string, string | number | boolean | null>;
  quickRolls: QuickRoll[];
  items: SheetItem[];
}

type Values = Character['values'];
type Sheet = Pick<Character, 'values' | 'quickRolls' | 'items'>;

const id = z.string().min(1).max(64);

export const formMessages = [
  /** Gestalt annehmen (Besitzer: erlaubte Tiere, SL: jedes D&D-Monster). */
  z.object({
    type: z.literal('form.take'),
    characterId: id,
    entryId: id,
    mode: z.enum(FORM_MODES),
    /**
     * Verwandlung: Bogen oder Figur, deren Konzentration sie hält (nur SL; Spieler wirken selbst).
     * Fehlt = hält ohne Wirker und Dauer.
     */
    caster: id.optional(),
    lang: z.enum(['de', 'en']).optional(),
  }),
  /** Zurückverwandeln (SL; Besitzer, wenn kein fremder Wirker sie hält). */
  z.object({ type: z.literal('form.end'), characterId: id }),
] as const;

const WILD_SHAPE = /^(tiergestalt|wild shape)/i;
const POLYMORPH = /^(verwandlung|wahre verwandlung|gestaltwandel|(true )?polymorph|shapechange)\b/i;

/** Eintrag „Tiergestalt“ mit Nutzungen im Bogen (wird beim Verwandeln verbraucht). */
export const wildShapeItem = (items: readonly SheetItem[]): SheetItem | undefined =>
  items.find((it) => isRuleItem(it, ['wildShape'], WILD_SHAPE) && it.usesMax !== null);

/** Name des Verwandlungszaubers, wie er im Bogen steht. */
export const polymorphSpell = (items: readonly SheetItem[]): string | undefined =>
  items.find((it) => it.kind === 'ability' && POLYMORPH.test(it.name.trim()))?.name;

/** Nur der Zauber „Verwandlung“ selbst endet mit den temporären TP (Regelstand 2024). */
export const endsWithTempHp = (spell: string): boolean =>
  /^(verwandlung|polymorph)\b/i.test(spell.trim());

/** Ist das ein Verwandlungszauber (Name laut Bogen oder Protokoll)? */
export const isPolymorph = (spell: string): boolean => POLYMORPH.test(spell.trim());

/** Druide oder eigenes Material mit Tiergestalt; bei beidem zählt die höhere Stufe. */
function druidOf(values: Values): { label: string; level: number } | undefined {
  const srd =
    typeof values['class'] === 'string'
      ? parseClasses(values['class']).find((p) => p.key === 'druid')
      : undefined;
  const own = ownRuleLevel(values, 'wildShape');
  return own > (srd?.level ?? 0) ? { label: srd?.label ?? '', level: own } : srd;
}

/** Höchster HG der Tiergestalt; Zirkel des Mondes darf früher stärkere Tiere. 0 = keine Tiergestalt. */
export function wildShapeCr(values: Values): number {
  const druid = druidOf(values);
  if (!druid || druid.level < 2) return 0;
  const moon = /\bmond(es)?\b|\bmoon\b/i.test(`${druid.label} ${values['features'] ?? ''}`);
  if (moon) return Math.max(1, Math.floor(druid.level / 3));
  return druid.level >= 8 ? 1 : druid.level >= 4 ? 0.5 : 0.25;
}

/** Womit sich ein Spieler selbst verwandeln darf: Druide ab Stufe 2, Zauber „Verwandlung“ im Bogen. */
export function formModes(c: Pick<Character, 'templateId' | 'values' | 'items'>): FormMode[] {
  if (c.templateId !== FORM_TEMPLATE) return [];
  return FORM_MODES.filter((mode) =>
    mode === 'wild' ? wildShapeCr(c.values) > 0 : polymorphSpell(c.items) !== undefined,
  );
}

/** Dauer einer Verwandlung (Konzentration, bis 1 Stunde). */
export const POLYMORPH_SECONDS = HOUR;

/** Dauer der Tiergestalt: halbe Druidenstufe in Stunden; undefined = kein Druide, ohne Ablauf. */
export function wildShapeSeconds(values: Values): number | undefined {
  const level = druidOf(values)?.level ?? 0;
  return level >= 2 ? Math.floor(level / 2) * HOUR : undefined;
}

const isBeast = (m: MonsterStats): boolean => /\btier\b|\bbeast\b/i.test(m.type);

/** Darf ein Spieler mit diesem Bogen diese Gestalt annehmen? (Die SL darf jedes Monster.) */
export function mayTakeForm(
  edition: Edition,
  c: Pick<Character, 'templateId' | 'values' | 'items'>,
  entry: Pick<CompendiumEntry, 'monster' | 'source'>,
  mode: FormMode,
): boolean {
  const m = entry.monster;
  // Eigene Monster der SL kennt der Spieler nicht.
  if (!m || entry.source === 'custom' || !isBeast(m) || !formModes(c).includes(mode)) return false;
  const cr = crValue(m.cr);
  if (mode === 'polymorph') return cr <= characterLevel(c.values);
  const level = druidOf(c.values)?.level ?? 0;
  if (level < 8 && flyMeters(m.speedNote) > 0) return false;
  if (level < rulesOf(edition).forms.swimLevel && /schwimm|swim/i.test(m.speedNote)) return false;
  return cr <= wildShapeCr(c.values);
}

const PHYSICAL = ['str', 'dex', 'con'] as const;
const MENTAL = ['int', 'wis', 'cha'] as const;

/** Felder, die jede Gestalt ersetzt (dazu Attribute und Boni). */
const FORM_FIELDS = [
  'ac',
  'speed',
  'flySpeed',
  ...SENSES,
  'hp',
  'hpMax',
  'skills',
  'attacks',
  'features',
  'dmgResist',
  'dmgImmune',
  'dmgVuln',
] as const;

const EMPTY_NUMBERS: ReadonlySet<string> = new Set(['flySpeed', ...SENSES]);

/** Rettungswürfe, Fertigkeiten, Initiative: Felder mit Grundattribut. */
const bonusFields = (): { key: string; base: string }[] =>
  getTemplate(FORM_TEMPLATE).sections.flatMap((s) =>
    s.fields.flatMap((f) => (f.base ? [{ key: f.key, base: f.base }] : [])),
  );

/**
 * Tiergestalt: eigene Übung mit dem neuen Attribut, der höhere Bonus zählt. Leeres Feld heißt
 * „folgt dem Attribut“ und bleibt leer, solange das Tier nicht besser ist.
 */
function wildBonus(own: unknown, oldMod: number, newMod: number, monster: unknown): number | '' {
  const typed = fieldNumber(own);
  const mine = typed === null ? newMod : typed - oldMod + newMod;
  const best = Math.max(mine, fieldNumber(monster) ?? -Infinity);
  return typed === null && best === newMod ? '' : best;
}

/** Felder mit den TP der Gestalt; im Regelstand 2024 bleiben die eigenen. */
const HP_FIELDS: ReadonlySet<string> = new Set(['hp', 'hpMax']);

/** Behielt der Bogen beim Verwandeln seine eigenen TP? */
export const keepsOwnHp = (saved: SavedSheet): boolean => !Object.hasOwn(saved.values, 'hp');

/** Temporäre TP der Gestalt: Druidenstufe bzw. TP des Tiers; vorhandene addieren sich nie. */
const formTempHp = (values: Values, monster: MonsterStats, mode: FormMode): number =>
  Math.max(
    fieldNumber(values['hpTemp']) ?? 0,
    mode === 'wild' ? (druidOf(values)?.level ?? 0) : monster.hp,
  );

const modOf = (values: Values, ability: string): number => {
  const n = fieldNumber(values[ability]);
  return n === null ? 0 : abilityModifier(n);
};

/** Behält diese Gestalt den Eintrag? Tiergestalt: Klassenmerkmale ja, Zauber und Ausrüstung nein. */
const keepsItem = (mode: FormMode, it: SheetItem): boolean =>
  mode === 'wild' && it.kind === 'ability' && it.level === undefined;

export interface TakenForm extends Sheet {
  saved: SavedSheet;
  size: number;
}

/** Bogen in Gestalt des Monsters samt gemerktem eigenem Teil. */
export function takeForm(
  edition: Edition,
  c: Sheet,
  monster: MonsterStats,
  mode: FormMode,
  lang: 'de' | 'en' = 'de',
): TakenForm {
  const from = monsterSheetValues(monster, '', lang);
  const abilities = mode === 'wild' ? PHYSICAL : [...PHYSICAL, ...MENTAL];
  const taken: Values = { acAuto: false };
  for (const key of abilities) taken[key] = from[key]!;
  const { ownHp } = rulesOf(edition).forms;
  const fields = FORM_FIELDS.filter((key) => !ownHp || !HP_FIELDS.has(key));
  for (const key of fields) taken[key] = from[key] ?? (EMPTY_NUMBERS.has(key) ? 0 : '');
  if (mode === 'wild' && c.values['features'])
    taken['features'] = [from['features'], c.values['features']].filter(Boolean).join('\n\n');
  // Verstehen bleibt: Ältere Bögen führen die Sprachen in einem Feld, das die Gestalt ersetzt.
  const spoken = characterLanguages({ values: c.values, custom: [] });
  if (spoken.length) taken[LANGUAGE_FIELD] = spoken.join(', ');
  const shaped = { ...c.values, ...taken };
  for (const { key, base } of bonusFields())
    taken[key] =
      mode === 'wild'
        ? wildBonus(c.values[key], modOf(c.values, base), modOf(shaped, base), from[key])
        : (from[key] ?? '');
  const values = {
    ...c.values,
    ...taken,
    ...(ownHp ? { hpTemp: formTempHp(c.values, monster, mode) } : {}),
  };
  return {
    // Erschöpfung ab Stufe 4 halbiert auch das TP-Maximum der Gestalt.
    values: { ...values, ...exhaustionHpClamp(edition, values) },
    quickRolls: monsterQuickRolls(monster),
    items: c.items.filter((it) => keepsItem(mode, it)),
    saved: {
      values: Object.fromEntries(Object.keys(taken).map((k) => [k, c.values[k] ?? null])),
      quickRolls: c.quickRolls,
      items: c.items,
    },
    size: monsterSize(monster.type),
  };
}

/** Einträge zusammenführen: Gemerktes in alter Reihenfolge, Behaltenes mit heutigem Stand, Neues hinten. */
function mergeItems(now: readonly SheetItem[], saved: SavedSheet, mode: FormMode): SheetItem[] {
  const rest = [...now];
  const back = saved.items.flatMap((it) => {
    if (!keepsItem(mode, it)) return [it];
    const i = rest.findIndex((x) => x.kind === it.kind && x.name === it.name);
    // In der Gestalt entfernt: bleibt weg.
    return i < 0 ? [] : rest.splice(i, 1);
  });
  return [...back, ...rest];
}

/** Eigener Bogen nach dem Zurückverwandeln; `excess` = Schaden, der über die Gestalt hinausging. */
export function endForm(
  edition: Edition,
  c: Sheet,
  saved: SavedSheet,
  mode: FormMode,
  excess = 0,
): Sheet {
  const kept = Object.entries(c.values).filter(([k]) => !Object.hasOwn(saved.values, k));
  const own = Object.entries(saved.values).filter(
    (e): e is [string, string | number | boolean] => e[1] !== null,
  );
  const values: Values = Object.fromEntries([...kept, ...own]);
  // Temporäre TP einer Verwandlung vergehen mit ihr, die der Tiergestalt bleiben.
  if (keepsOwnHp(saved) && mode === 'polymorph') values['hpTemp'] = 0;
  const hp = fieldNumber(values['hp']);
  if (hp !== null && excess > 0) values['hp'] = Math.min(hp, Math.max(0, hp - excess));
  return {
    // Erschöpfung kann inzwischen gestiegen sein.
    values: { ...values, ...exhaustionHpClamp(edition, values) },
    quickRolls: saved.quickRolls,
    items: mergeItems(c.items, saved, mode),
  };
}
