import type { DndClassKey, Name } from './levelup-data';

/**
 * Merkmale aus eigenem Material, die der Tisch wie die eingebauten rechnet (#253, D&D 5e). Welche Regel
 * gilt, steht am Merkmal (`rule`) oder folgt aus dem Namen. Der Bogen merkt sich davon nur
 * „Regel:Stufe“ (`OWN_RULES_KEY`, berechnet in own-rules-of.ts), damit die Regeln ohne Kompendium
 * auskommen. Ohne Laufzeit-Importe, sonst Importkreis.
 */

export const OWN_RULES = [
  'rage',
  'reckless',
  'dangerSense',
  'brutal',
  'persistentRage',
  'unarmoredCon',
  'fightingStyle',
  'secondStyle',
  'secondWind',
  'actionSurge',
  'tacticalMaster',
  'masteryFighter',
  'masteryBarbarian',
  'masteryTwo',
  'sneak',
  'cunningStrike',
  'uncannyDodge',
  'evasion',
  'layOnHands',
  'smite',
  'improvedSmite',
  'channelPaladin',
  'abjureFoes',
  'sacredWeapon',
  'turnUnholy',
  'channelCleric',
  'destroyUndead',
  'lifeDisciple',
  'preserveLife',
  'martialArts',
  'unarmoredWis',
  'ki',
  'deflect',
  'stun',
  'bardicInspiration',
  'cuttingWords',
  'fontOfInspiration',
  'wildShape',
  'naturalRecovery',
  'sorceryPoints',
  'metamagic',
  'draconicArmor',
  'arcaneRecovery',
] as const;
export type OwnRule = (typeof OWN_RULES)[number];

interface RuleInfo {
  /** Klasse, deren Merkmal das ist. */
  cls: DndClassKey;
  /** Stufe, ab der jene Klasse es hat: Wer das Merkmal früher bekommt, zählt mindestens so viel. */
  level: number;
  name: Name;
  /** Namen im SRD beider Regelstände, ohne den Zusatz in Klammern. */
  match: RegExp;
}

const STYLE = /^(kampfstil|fighting style)$/i;
const MASTERY = /^(waffenbeherrschung|weapon mastery)$/i;
const MASTERY_NAME: Name = ['Waffenbeherrschung', 'Weapon Mastery'];
const UNARMORED = /^(ungerüstete verteidigung|unarmored defense)$/i;
const UNARMORED_NAME: Name = ['Ungerüstete Verteidigung', 'Unarmored Defense'];
const CHANNEL = /^(göttliche macht( fokussieren)?|channel divinity)$/i;
const CHANNEL_NAME: Name = ['Göttliche Macht fokussieren', 'Channel Divinity'];

export const RULE_INFO: Readonly<Record<OwnRule, RuleInfo>> = {
  rage: {
    ...{ cls: 'barbarian', level: 1, name: ['Kampfrausch', 'Rage'] },
    match: /^(kampfrausch|rage)$/i,
  },
  reckless: {
    ...{ cls: 'barbarian', level: 2, name: ['Tollkühner Angriff', 'Reckless Attack'] },
    match: /^(tollkühner angriff|rücksichtsloser angriff|reckless attack)$/i,
  },
  dangerSense: {
    ...{ cls: 'barbarian', level: 2, name: ['Gefahrensinn', 'Danger Sense'] },
    match: /^(gefahrensinn|gefahrengespür|danger sense)$/i,
  },
  brutal: {
    ...{ cls: 'barbarian', level: 9 },
    name: ['Brutaler kritischer Treffer / Brutaler Hieb', 'Brutal Critical / Brutal Strike'],
    match: /^(brutaler kritischer treffer|brutaler hieb|brutal critical|brutal strike)$/i,
  },
  persistentRage: {
    ...{ cls: 'barbarian', level: 15, name: ['Anhaltender Kampfrausch', 'Persistent Rage'] },
    match: /^(anhaltender kampfrausch|persistent rage)$/i,
  },
  unarmoredCon: { cls: 'barbarian', level: 1, name: UNARMORED_NAME, match: UNARMORED },
  fightingStyle: {
    ...{ cls: 'fighter', level: 1, name: ['Kampfstil', 'Fighting Style'], match: STYLE },
  },
  secondStyle: {
    ...{ cls: 'fighter', level: 7, name: ['Zusätzlicher Kampfstil', 'Additional Fighting Style'] },
    match: /^(zusätzlicher kampfstil|weiterer kampfstil|additional fighting style)$/i,
  },
  secondWind: {
    ...{ cls: 'fighter', level: 1, name: ['Durchatmen', 'Second Wind'] },
    match: /^(durchatmen|durchschnaufen|zweiter wind|second wind)$/i,
  },
  actionSurge: {
    ...{ cls: 'fighter', level: 2, name: ['Tatendrang', 'Action Surge'] },
    match: /^(tatendrang|action surge)$/i,
  },
  tacticalMaster: {
    ...{ cls: 'fighter', level: 9, name: ['Taktischer Meister', 'Tactical Master'] },
    match: /^(taktischer meister|tactical master)$/i,
  },
  masteryFighter: { cls: 'fighter', level: 1, name: MASTERY_NAME, match: MASTERY },
  masteryBarbarian: { cls: 'barbarian', level: 1, name: MASTERY_NAME, match: MASTERY },
  masteryTwo: { cls: 'rogue', level: 1, name: MASTERY_NAME, match: MASTERY },
  sneak: {
    ...{ cls: 'rogue', level: 1, name: ['Hinterhältiger Angriff', 'Sneak Attack'] },
    match: /^(hinterhältiger angriff|sneak attack)$/i,
  },
  cunningStrike: {
    ...{ cls: 'rogue', level: 5, name: ['Raffinierter Schlag', 'Cunning Strike'] },
    match: /^(raffinierter schlag|cunning strike)$/i,
  },
  uncannyDodge: {
    ...{ cls: 'rogue', level: 5, name: ['Unglaubliches Ausweichen', 'Uncanny Dodge'] },
    match: /^(unglaubliches ausweichen|uncanny dodge)$/i,
  },
  evasion: {
    ...{ cls: 'rogue', level: 7, name: ['Entrinnen', 'Evasion'] },
    match: /^(entrinnen|evasion)$/i,
  },
  layOnHands: {
    ...{ cls: 'paladin', level: 1, name: ['Handauflegen', 'Lay on Hands'] },
    match: /^(handauflegen|lay on hands)$/i,
  },
  smite: {
    ...{ cls: 'paladin', level: 2, name: ['Göttliches Niederstrecken', 'Divine Smite'] },
    match: /^(göttliches niederstrecken|paladin-niederstrecken|divine smite|paladin['’]s smite)$/i,
  },
  improvedSmite: {
    ...{ cls: 'paladin', level: 11 },
    name: ['Verbessertes göttliches Niederstrecken', 'Improved Divine Smite'],
    match:
      /^(verbessertes göttliches niederstrecken|gleißende schläge|improved divine smite|radiant strikes)$/i,
  },
  channelPaladin: { cls: 'paladin', level: 3, name: CHANNEL_NAME, match: CHANNEL },
  abjureFoes: {
    ...{ cls: 'paladin', level: 9, name: ['Gegner verdammen', 'Abjure Foes'] },
    match: /^(gegner verdammen|feinde einschüchtern|abjure foes)$/i,
  },
  sacredWeapon: {
    ...{ cls: 'paladin', level: 3, name: ['Geheiligte Waffe', 'Sacred Weapon'] },
    match:
      /^((göttliche macht: )?geheiligte waffe|heilige waffe|(channel divinity: )?sacred weapon)$/i,
  },
  turnUnholy: {
    ...{ cls: 'paladin', level: 3, name: ['Unheiliges vertreiben', 'Turn the Unholy'] },
    match:
      /^((göttliche macht: )?unheiliges? vertreiben|(channel divinity: )?turn (the )?unholy)$/i,
  },
  channelCleric: { cls: 'cleric', level: 2, name: CHANNEL_NAME, match: CHANNEL },
  destroyUndead: {
    ...{ cls: 'cleric', level: 5, name: ['Untote zerstören / versengen', 'Destroy / Sear Undead'] },
    match: /^(untote zerstören|untote versengen|destroy undead|sear undead)$/i,
  },
  lifeDisciple: {
    ...{ cls: 'cleric', level: 1, name: ['Jünger des Lebens', 'Disciple of Life'] },
    match: /^(jünger des lebens|disciple of life)$/i,
  },
  preserveLife: {
    ...{ cls: 'cleric', level: 2, name: ['Leben bewahren', 'Preserve Life'] },
    match:
      /^((göttliche macht: )?leben bewahren|leben erhalten|(channel divinity: )?preserve life)$/i,
  },
  martialArts: {
    ...{ cls: 'monk', level: 1, name: ['Kampfkunst', 'Martial Arts'] },
    match: /^(kampfkunst|kampfkünste|martial arts)$/i,
  },
  unarmoredWis: { cls: 'monk', level: 1, name: UNARMORED_NAME, match: UNARMORED },
  ki: {
    ...{ cls: 'monk', level: 2, name: ['Ki / Fokuspunkte', 'Ki / Focus Points'] },
    match: /^(ki|ki-punkte|ki points|mönchsfokus|monk['’]s focus|fokuspunkte|focus points)$/i,
  },
  deflect: {
    ...{ cls: 'monk', level: 3 },
    name: ['Geschosse abwehren / Angriffe umleiten', 'Deflect Missiles / Attacks'],
    match: /^(geschosse abwehren|angriffe umleiten|deflect missiles|deflect attacks)$/i,
  },
  stun: {
    ...{ cls: 'monk', level: 5, name: ['Betäubender Schlag', 'Stunning Strike'] },
    match: /^(betäubender schlag|stunning strike)$/i,
  },
  bardicInspiration: {
    ...{ cls: 'bard', level: 1, name: ['Bardische Inspiration', 'Bardic Inspiration'] },
    match: /^(bardische inspiration|bardic inspiration)$/i,
  },
  cuttingWords: {
    ...{ cls: 'bard', level: 3, name: ['Schneidende Worte', 'Cutting Words'] },
    match: /^(schneidende worte|cutting words)$/i,
  },
  fontOfInspiration: {
    ...{ cls: 'bard', level: 5, name: ['Quelle der Inspiration', 'Font of Inspiration'] },
    match: /^(quelle der inspiration|font of inspiration)$/i,
  },
  wildShape: {
    ...{ cls: 'druid', level: 2, name: ['Tiergestalt', 'Wild Shape'] },
    match: /^(tiergestalt|wild shape)$/i,
  },
  naturalRecovery: {
    ...{ cls: 'druid', level: 2, name: ['Natürliche Erholung', 'Natural Recovery'] },
    match: /^(natürliche erholung|natural recovery)$/i,
  },
  sorceryPoints: {
    ...{ cls: 'sorcerer', level: 2, name: ['Zauberpunkte', 'Sorcery Points'] },
    match: /^(zauberpunkte|quelle der magie|sorcery points|font of magic)$/i,
  },
  metamagic: {
    ...{ cls: 'sorcerer', level: 3, name: ['Metamagie', 'Metamagic'] },
    match: /^(metamagie|metamagic)$/i,
  },
  draconicArmor: {
    ...{ cls: 'sorcerer', level: 1, name: ['Drakonische Widerstandskraft', 'Draconic Resilience'] },
    match: /^(drakonische widerstandskraft|draconic resilience)$/i,
  },
  arcaneRecovery: {
    ...{ cls: 'wizard', level: 1, name: ['Arkane Erholung', 'Arcane Recovery'] },
    match: /^(arkane erholung|arcane recovery)$/i,
  },
};

/** „Kampfrausch (Bonusaktion …)“ und „Kampfrausch“ sind dasselbe Merkmal. */
export const ruleBaseName = (s: string): string =>
  s
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/**
 * Regel zu einem Namen des SRD. Heißt das Merkmal bei mehreren Klassen gleich, entscheidet `like`;
 * passt keine davon, zählt die Waffenbeherrschung wie beim Schurken und sonst nichts.
 */
export function ruleByName(name: string, like: DndClassKey | null): OwnRule | null {
  const plain = ruleBaseName(name);
  const found = OWN_RULES.filter((r) => RULE_INFO[r].match.test(plain));
  if (found.length < 2) return found[0] ?? null;
  return (
    found.find((r) => RULE_INFO[r].cls === like) ??
    (found.includes('masteryTwo') ? 'masteryTwo' : null)
  );
}

/** Geltende Regel eines Merkmals: gewählte vor erkannter; `null` am Merkmal = ausdrücklich keine. */
export const ruleOf = (
  f: { name: string; rule?: OwnRule | null | undefined },
  like: DndClassKey | null,
): OwnRule | null => (f.rule === undefined ? ruleByName(f.name, like) : f.rule);

/** Bogenwert „rage:5 sneak:3“; schreibt nur der Server (own-rules-of.ts). */
export const OWN_RULES_KEY = 'ownRules';

type Values = Readonly<Record<string, unknown>>;

export const formatRules = (levels: ReadonlyMap<OwnRule, number>): string =>
  OWN_RULES.flatMap((r) => (levels.has(r) ? [`${r}:${levels.get(r)}`] : [])).join(' ');

/** Stufe, mit der eine Regel aus eigenem Material zählt; 0 = der Bogen hat sie nicht daher. */
export function ownRuleLevel(values: Values, rule: OwnRule): number {
  const text = values[OWN_RULES_KEY];
  if (typeof text !== 'string' || !text) return 0;
  const entry = text.split(' ').find((x) => x.startsWith(`${rule}:`));
  const level = entry ? Number(entry.slice(rule.length + 1)) : 0;
  return level > 0 ? Math.max(level, RULE_INFO[rule].level) : 0;
}

export const hasOwnRule = (values: Values, rule: OwnRule): boolean =>
  ownRuleLevel(values, rule) > 0;

/** Gehört dieser Bogeneintrag zu einer der Regeln? Die Marke geht vor, sonst zählt der Name. */
export const isRuleItem = (
  it: { name: string; rule?: OwnRule | undefined },
  rules: readonly OwnRule[],
  name: RegExp,
): boolean => (it.rule ? rules.includes(it.rule) : name.test(it.name));

/** Bogenwerte ohne die eigenen Regeln: nur, was die Klassen des SRD bringen. */
export function withoutOwnRules<T extends Values>(values: T): T {
  const { [OWN_RULES_KEY]: _own, ...rest } = values;
  return rest as T;
}
