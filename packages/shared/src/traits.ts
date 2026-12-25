import { classLevel, ruleLevel } from './class-features';
import { parseDamageTypes, type DamageType } from './damage';
import { rulesOf, type Edition } from './edition';
import type { SaveAbility } from './save';
import type { Character, Condition, SheetItem } from './types';

/**
 * Merkmale, die von selbst zählen (D&D 5e, SRD 5.1 und 5.2.1): erkannt am Namen im Feld „Merkmale“
 * (Monster „Name: Text“, Charaktere als Liste) oder an einem Eintrag gleichen Namens im Bogen. Was
 * nur an der Klassenstufe hängt (Gefahrengespür, Entrinnen), zählt auch ohne Text. Wann ein Merkmal
 * greift, steht hier; gewürfelt und gebucht wird auf dem Server (server/traits.ts, server/lastStand.ts,
 * server/regeneration.ts).
 */

export const TRAITS = [
  'magicResistance',
  'packTactics',
  'dangerSense',
  'evasion',
  'feyAncestry',
  'dwarvenResilience',
  'gnomeCunning',
  'brave',
  'darkDevotion',
  'duergarResilience',
  'twoHeaded',
  'sureFooted',
  'halflingLuck',
  'relentless',
  'undeadFortitude',
  'regeneration',
  'sunlight',
] as const;
export type TraitKey = (typeof TRAITS)[number];

/** Grund am Wurf; `secret` = Merkmal eines Gegners, nur für die SL. */
export interface RollTrait {
  key: TraitKey;
  secret?: true;
}

type Values = Character['values'];
type Sheet = Pick<Character, 'templateId' | 'values'> & { items?: readonly SheetItem[] };

/** Schreibweisen des Kompendiums, der geführten Erstellung und der Bücher. */
const NAMES: Readonly<Record<TraitKey, string>> = {
  magicResistance:
    'Magieresistenz|Magic Resistance|Begrenzte Magieimmunität|Limited Magic Immunity',
  packTactics: 'Rudeltaktik|Pack Tactics',
  dangerSense: 'Gefahrensinn|Gefahrengespür|Danger Sense',
  evasion: 'Entrinnen|Evasion',
  feyAncestry: 'Feenblut|Feenabstammung|Fey Ancestry',
  dwarvenResilience: 'Zwergische Unverwüstlichkeit|Dwarven Resilience',
  gnomeCunning: 'Gnomische Gerissenheit|Gnomenlist|Gnom(?:e|ish) Cunning',
  brave: 'Tapfer|Tapferkeit|Brave',
  darkDevotion: 'Finstere Hingabe|Dark Devotion',
  duergarResilience: 'Widerstandskraft der Duergar|Duergar Resilience',
  twoHeaded: 'Zweiköpfig|(?:Zwei|Mehrere) Köpfe|Two-Headed|(?:Two|Multiple) Heads',
  sureFooted: 'Trittsicher|Sure-Footed',
  halflingLuck: 'Halblingsglück|Glückspilz|Glück|Halfling Luck|Lucky|Luck',
  relentless:
    'Unerbittliche Ausdauer|Durchhaltevermögen|Relentless Endurance|Unerbittlich|Relentless',
  undeadFortitude: 'Untote Zähigkeit|Untote Ausdauer|Undead Fortitude',
  regeneration: 'Regeneration',
  sunlight:
    'Empfindlich(?:keit)? gegen(?:über)? Sonnenlicht|Sonnenlichtschwäche|Schwach im Sonnenlicht|' +
    'Lichtempfindlich(?:keit)?|Vampirschwächen|(?:Sunlight|Light) Sensitivity|Sunlight Weakness|' +
    'Vampire Weakness(?:es)?',
};

/**
 * Ein Name zählt am Zeilenanfang oder als Glied einer Aufzählung, nie mitten im Satz; „Unerbittlicher
 * Kampfrausch“ und „Mächtige Magieresistenz“ sind andere Merkmale.
 */
const patternOf = (names: string, flags: string): RegExp =>
  new RegExp(`(?:^|\\n|[:,;]\\s)[\\s*_•-]*(${names})(?=\\s*(?:$|[\\n:.,;(*_]))`, flags);
const PATTERNS = Object.fromEntries(
  TRAITS.map((key) => [key, patternOf(NAMES[key], 'iu')]),
) as Record<TraitKey, RegExp>;

const featuresOf = (values: Values): string => String(values['features'] ?? '');

export interface FoundTrait {
  /** Name, wie er im Bogen steht. */
  name: string;
  /** Regeltext bis zum Zeilenende; leer bei bloßer Aufzählung. */
  text: string;
}

/** Glückspunkte (Talent) sind nicht das Glück der Halblinge. */
const LUCK_POINTS = /glückspunkt|luck point/i;

function inText(values: Values, key: TraitKey): FoundTrait | null {
  const all = featuresOf(values);
  const m = PATTERNS[key].exec(all);
  if (!m) return null;
  const rest = all.slice(m.index + m[0].length);
  const text = (/^[^\n]*/.exec(rest)?.[0] ?? '').replace(/^[\s:.*_]+/, '');
  if (key === 'halflingLuck' && LUCK_POINTS.test(text)) return null;
  return { name: m[1]!, text };
}

/** „Lucky“ heißt auch ein Talent: Nennt der Bogen ein anderes Volk, ist das gemeint. */
const isHalfling = ({ species }: Values): boolean =>
  !String(species ?? '').trim() || /halbling|halfling/i.test(String(species));
const OWN_LUCK = /^(?:Halblingsglück|Halfling Luck)/i;

const isEntry = (it: SheetItem, key: TraitKey): boolean =>
  it.kind === 'ability' &&
  it.level === undefined &&
  new RegExp(`^(?:${NAMES[key]})\\s*(?:$|\\()`, 'iu').test(it.name);

/** Merkmal im Bogen: aus dem Text, sonst aus einem Eintrag gleichen Namens; null = fehlt. */
export function findTrait(c: Sheet | null | undefined, key: TraitKey): FoundTrait | null {
  if (c?.templateId !== 'dnd5e') return null;
  const found = lookup(c, key);
  if (key !== 'halflingLuck' || !found || OWN_LUCK.test(found.name)) return found;
  return isHalfling(c.values) ? found : null;
}

function lookup(c: Sheet, key: TraitKey): FoundTrait | null {
  const found = inText(c.values, key);
  if (found) return found;
  const it = c.items?.find((x) => isEntry(x, key));
  if (!it || (key === 'halflingLuck' && LUCK_POINTS.test(it.note))) return null;
  return { name: it.name, text: it.note };
}

const DANGER_SENSE_LEVEL = 2;
const EVASION_LEVEL = 7;

export function hasTrait(c: Sheet | null | undefined, key: TraitKey): boolean {
  if (!c) return false;
  if (key === 'dangerSense' && ruleLevel(c, 'dangerSense') >= DANGER_SENSE_LEVEL) return true;
  if (
    key === 'evasion' &&
    Math.max(classLevel(c, 'monk'), ruleLevel(c, 'evasion')) >= EVASION_LEVEL
  )
    return true;
  return findTrait(c, key) !== null;
}

/** Kampfunfähig ist Teil dieser Zustände. */
const INCAPACITATED: readonly Condition[] = ['paralyzed', 'stunned', 'unconscious', 'dead'];
const incapacitated = (conditions: readonly Condition[]): boolean =>
  conditions.some((c) => INCAPACITATED.includes(c));

/** Wogegen der Rettungswurf geht. */
export interface SaveThreat {
  ability: SaveAbility;
  /** Zauber oder andere magische Wirkung. */
  magic?: boolean | undefined;
  /** Zustand bei Misserfolg. */
  condition?: Condition | undefined;
  damageType?: DamageType | undefined;
}

const MENTAL: readonly SaveAbility[] = ['int', 'wis', 'cha'];
const HEADS: readonly Condition[] = ['blinded', 'charmed', 'frightened', 'stunned', 'unconscious'];

type SaveRule = (threat: SaveThreat, edition: Edition, conditions: readonly Condition[]) => boolean;
const against =
  (...list: readonly Condition[]): SaveRule =>
  ({ condition }) =>
    condition !== undefined && list.includes(condition);
const poison = ({ condition, damageType }: SaveThreat): boolean =>
  condition === 'poisoned' || damageType === 'poison';

/** Wann ein Merkmal Vorteil auf den Rettungswurf gibt. */
const SAVE_RULES: Partial<Record<TraitKey, SaveRule>> = {
  magicResistance: ({ magic }) => !!magic,
  dangerSense: ({ ability }, edition, conditions) =>
    ability === 'dex' &&
    !incapacitated(conditions) &&
    !(rulesOf(edition).traits.dangerSenseSees && conditions.includes('blinded')),
  feyAncestry: against('charmed'),
  dwarvenResilience: (threat, edition) =>
    rulesOf(edition).traits.dwarfPoisonDamage ? poison(threat) : threat.condition === 'poisoned',
  gnomeCunning: ({ ability, magic }, edition) =>
    MENTAL.includes(ability) && (!!magic || !rulesOf(edition).traits.gnomeMagicOnly),
  brave: against('frightened'),
  darkDevotion: against('charmed', 'frightened'),
  duergarResilience: (threat) =>
    !!threat.magic || poison(threat) || against('charmed', 'paralyzed')(threat, '2014', []),
  twoHeaded: against(...HEADS),
  sureFooted: ({ ability, condition }) =>
    condition === 'prone' && (ability === 'str' || ability === 'dex'),
};

/** Merkmale, die bei diesem Rettungswurf Vorteil geben. */
export function saveTraits(
  edition: Edition,
  c: Sheet | null | undefined,
  threat: SaveThreat,
  conditions: readonly Condition[],
): TraitKey[] {
  if (c?.templateId !== 'dnd5e') return [];
  return (Object.entries(SAVE_RULES) as [TraitKey, SaveRule][])
    .filter(([key, rule]) => rule(threat, edition, conditions) && hasTrait(c, key))
    .map(([key]) => key);
}

/** Entrinnen: GE-Rettungswurf für halben Schaden kostet bei Erfolg nichts, sonst die Hälfte. */
export const evades = (
  edition: Edition,
  c: Sheet | null | undefined,
  conditions: readonly Condition[],
): boolean =>
  !(rulesOf(edition).traits.evasionAware && incapacitated(conditions)) && hasTrait(c, 'evasion');

// ---- Halblingsglück ----

const D20 = /(^|[+\-*(\s])(\d*)([dw]20)(?![\dr%])/i;

/** Halblingsglück: Eine 1 auf dem W20 wird neu gewürfelt. */
export const luckyExpression = (expression: string): string =>
  expression.replace(D20, (_m, pre: string, n: string, die: string) => `${pre}${n}${die}r1`);

// ---- Sonnenlicht ----

export type SunlitRoll = 'attack' | 'check' | 'save';

const SUN_SENTENCE = /[^.\n]*(?:sonne|sunlight|hellem licht|bright light)[^.\n]*/giu;
const ATTACKS = /angriff|attack/i;
const D20_TESTS = /w20-(?:prüfung|wurf|würfe|proben)|d20 test/i;
const CHECKS = /attribut|ability check/i;
const SAVES = /rettung|saving throw/i;
const PERCEPTION = /wahrnehmung|perception/i;

/** Nachteil im Sonnenlicht laut Merkmalstext; ohne Text wie Sunlight Sensitivity im SRD 5.1. */
export function sunlightHampers(
  c: Sheet | null | undefined,
  roll: SunlitRoll,
  field?: string,
): boolean {
  const found = findTrait(c, 'sunlight');
  if (!found) return false;
  const sight = field === 'perception';
  const text = (found.text.match(SUN_SENTENCE) ?? []).join(' ');
  if (!text) return roll === 'attack' || (roll === 'check' && sight);
  if (D20_TESTS.test(text)) return true;
  if (roll === 'attack') return ATTACKS.test(text);
  if (roll === 'save') return SAVES.test(text);
  return CHECKS.test(text) && !PERCEPTION.test(text) ? true : sight && PERCEPTION.test(text);
}

// ---- Trefferpunkte ----

/** Untote Zähigkeit: SG des KO-Rettungswurfs. */
export const fortitudeDc = (damage: number): number => 5 + damage;

const THRESHOLD =
  /(?:höchstens|bis zu)\s*(\d+)\s*(?:\p{L}*schaden|schadenspunkte)|(\d+)\s*(?:\p{L}*schaden oder weniger|oder weniger \p{L}*schaden|damage or less|or less damage)/iu;

/** Bis zu wie viel Schaden das Merkmal trägt (Eber: 7); null = ohne Grenze. */
export function relentlessLimit(found: FoundTrait): number | null {
  const m = THRESHOLD.exec(found.text);
  return m ? Number(m[1] ?? m[2]) : null;
}

const entryAt = (items: readonly SheetItem[]): number => {
  const counted = items.findIndex((it) => isEntry(it, 'relentless') && it.usesMax !== null);
  return counted >= 0 ? counted : items.findIndex((it) => isEntry(it, 'relentless'));
};

const SHORT_REST = /kurze[nr]?\b|short (?:or long )?rest|je rast|once per rest/i;

/**
 * Durchhaltevermögen bzw. Unerbittlich: Einträge nach dem Einsatz; null = hat der Bogen nicht, schon
 * verbraucht oder zu viel Schaden. Fehlt der Zähler, entsteht er; die Rast füllt ihn wieder auf.
 */
export function spendRelentless(
  c: Pick<Character, 'templateId' | 'values' | 'items'>,
  { damage, excess, hpMax }: { damage: number; excess: number; hpMax: number | null },
): SheetItem[] | null {
  const found = findTrait(c, 'relentless');
  if (!found) return null;
  const limit = relentlessLimit(found);
  if (limit !== null ? damage > limit : hpMax !== null && excess >= hpMax) return null;
  const at = entryAt(c.items);
  const it = c.items[at];
  if (it) {
    const left = it.usesMax === null ? 1 : (it.uses ?? 0);
    if (left <= 0) return null;
    const next = { ...it, uses: left - 1, usesMax: it.usesMax ?? 1 };
    return c.items.map((x, i) => (i === at ? next : x));
  }
  const spent: SheetItem = {
    kind: 'ability',
    name: found.name,
    qty: 1,
    note: '',
    roll: '',
    uses: 0,
    usesMax: 1,
    refresh: SHORT_REST.test(found.text) ? 'short' : 'long',
  };
  return [...c.items, spent];
}

export interface Regeneration {
  amount: number;
  /** Wirkt auch bei 0 TP; wer dann nicht regeneriert, stirbt (Troll). */
  fromZero: boolean;
  /** Schadensarten, nach denen sie einen Zug aussetzt. */
  stops: DamageType[];
  /** Setzt im Sonnenlicht aus (Vampir). */
  sunlight: boolean;
}

const REGAINS = /(\d+)\s*(?:TP|HP|Trefferpunkte|Hit Points)/i;
const AT_LEAST_ONE = /(?:mindestens|at least)\s*(?:1|einen|one)\b/i;

/** Regeneration eines Bogens; null = keine oder ohne lesbare Zahl. */
export function regenerationOf(c: Sheet | null | undefined): Regeneration | null {
  const text = findTrait(c, 'regeneration')?.text ?? '';
  const amount = Number(REGAINS.exec(text)?.[1] ?? 0);
  if (amount <= 0) return null;
  return {
    amount,
    fromZero: !AT_LEAST_ONE.test(text),
    stops: parseDamageTypes(text),
    sunlight: /sonnenlicht|sunlight/i.test(text),
  };
}
