import { z } from 'zod';
import { handShape } from './hand-schema';
import { expressionAdvantage, withAdvantage } from './advantage';
import type { AttackRider } from './attack';
import type { DamageType, Defense } from './damage';
import type { RollResult } from './dice';
import { creatureKind } from './creature-kind';
import { parseClasses } from './levelup';
import type { DndClassKey } from './levelup-data';
import { isRuleItem, ownRuleLevel, RULE_INFO, type OwnRule } from './own-rules';
import { CUNNING_STRIKES, type CunningStrike } from './cunning-keys';
import { HUNTERS_MARK_USES } from './domain-spells';
import { rulesOf, sheetEdition, stepValue, type Edition, type Steps } from './edition';
import { RAGE_FED_KEY, rageMode, ragingValues } from './rage';
import type { Character, SheetItem } from './types';
import type { HitEffect, Mastery } from './weapon-mastery';

/**
 * Klassenmerkmale im Kampf (D&D 5e, SRD 5.1): Kampfrausch, Hinterhältiger Angriff, Göttliches
 * Niederstrecken, Handauflegen, Durchatmen, Tatendrang. Wer was kann, steht in „Klasse & Stufe“;
 * Nutzungen zählt der passende Eintrag im Bogen (fehlt er, zählt der Tisch selbst).
 * Ausführung: server/classFeatures.ts; Kampfstile: fighting-styles.ts.
 */

export const TURN_FEATURES = [
  'rage',
  'rageEnd',
  'rageHold',
  'reckless',
  'brutalForceful',
  'brutalHamstring',
  'brutalStaggering',
  'brutalSundering',
  'secondWind',
  'actionSurge',
  'layOnHands',
  'cure',
] as const;
export type TurnFeature = (typeof TURN_FEATURES)[number];

/** Merkmale, die einen Treffer verstärken. */
export const STRIKE_FEATURES = ['sneak', 'smite'] as const;
export type StrikeFeature = (typeof STRIKE_FEATURES)[number];
/** Merkmale, die der Server von selbst an den Treffer hängt. */
export type AutoStrike = 'brutal' | 'radiant' | 'brutalStrike';

type Sheet = Pick<Character, 'templateId' | 'values'>;

/** Stufe in einer Klasse laut Bogen, 0 = keine. */
export const classLevel = (c: Sheet, key: DndClassKey): number =>
  c.templateId === 'dnd5e'
    ? parseClasses(String(c.values['class'] ?? '')).reduce(
        (n, p) => (p.key === key ? n + p.level : n),
        0,
      )
    : 0;

/**
 * Stufe, mit der ein Merkmal zählt: die der SRD-Klasse oder die aus eigenem Material (own-rules.ts).
 * Beides zusammen stapelt nicht, die höhere gilt.
 */
export const ruleLevel = (c: Sheet, rule: OwnRule): number =>
  c.templateId === 'dnd5e'
    ? Math.max(classLevel(c, RULE_INFO[rule].cls), ownRuleLevel(c.values, rule))
    : 0;

// ---- Nutzungen im Bogen ----

type Counted = 'rage' | 'secondWind' | 'actionSurge' | 'layOnHands';

const NAMES: Record<Counted | 'sneak', RegExp> = {
  rage: /^(kampfrausch|rage)\b/i,
  secondWind: /^(durchatmen|durchschnaufen|zweiter wind|second wind)\b/i,
  actionSurge: /^(tatendrang|action surge)\b/i,
  layOnHands: /^(handauflegen|lay on hands)\b/i,
  sneak: /^(hinterhältiger angriff|sneak attack)\b/i,
};

const isCounted = (it: SheetItem, f: Counted): boolean =>
  isRuleItem(it, [f], NAMES[f]) && it.usesMax !== null;

/** Durchatmen eines Kämpfers: heilt über den eigenen Knopf (`feature.use`), nicht als loser Wurf. */
export const isSecondWind = (c: Sheet, it: Pick<SheetItem, 'name' | 'rule'>): boolean =>
  isRuleItem(it, ['secondWind'], NAMES.secondWind) && ruleLevel(c, 'secondWind') > 0;

/** Übrige Nutzungen (Handauflegen: Vorrat); null = Bogen zählt keine. */
export function featureUses(c: Pick<Character, 'items'>, f: Counted): number | null {
  const it = c.items.find((x) => isCounted(x, f));
  return it ? (it.uses ?? 0) : null;
}

export function spendFeature(items: readonly SheetItem[], f: Counted, n = 1): SheetItem[] {
  const at = items.findIndex((x) => isCounted(x, f));
  return items.map((it, i) => (i === at ? { ...it, uses: Math.max(0, (it.uses ?? 0) - n) } : it));
}

// ---- Kampfrausch ----

/** Ab dieser Stufe endet der Kampfrausch nicht mehr von selbst vor der Zeit. */
const PERSISTENT_RAGE_LEVEL = 15;

export const raging = (c: Sheet | null | undefined): boolean =>
  c?.templateId === 'dnd5e' && ragingValues(c.values);

export const rageDamage = (level: number): number => (level >= 16 ? 4 : level >= 9 ? 3 : 2);

const RAGE_USES: readonly (readonly [level: number, uses: number])[] = [
  [17, 6],
  [12, 5],
  [6, 4],
  [3, 3],
  [1, 2],
];

/** Endet der Kampfrausch am Zugende: nicht genährt (weder Angriff noch Schaden) oder außer Gefecht? */
export function rageEnds(edition: Edition, c: Sheet & Pick<Character, 'conditions'>): boolean {
  if (c.conditions.includes('unconscious')) return true;
  if (ruleLevel(c, 'persistentRage') >= PERSISTENT_RAGE_LEVEL) return false;
  const { endsOn } = rulesOf(edition).rage;
  return c.values[RAGE_FED_KEY] !== true || c.conditions.some((x) => endsOn.includes(x));
}

/** Vorteil des Kampfrauschs in einen fertigen Ausdruck einbauen. */
export function ragedExpression(
  expression: string,
  values: Readonly<Record<string, unknown>> | undefined,
  field: string | undefined,
): string {
  const mode = expressionAdvantage(expression);
  const next = rageMode(mode, values, field);
  return next === mode ? expression : withAdvantage(expression, next);
}

// ---- Waffen am Angriff ----

/** Zusatz am Namen des Angriffs mit der zweiten Waffe (Bonusaktion, bonus action). */
export const OFFHAND_SUFFIX = ' (BA)';

/** Waffe im Inventar zum Namen eines Angriffs oder Schadenswurfs. */
export function weaponByLabel(
  items: readonly SheetItem[],
  label: string | undefined,
): SheetItem | null {
  if (!label) return null;
  const plain = label.trim().replace(/ ⚔$/, '');
  const name = plain.endsWith(OFFHAND_SUFFIX) ? plain.slice(0, -OFFHAND_SUFFIX.length) : plain;
  return (
    items.find((it) => it.kind === 'item' && !!it.weapon && it.name === plain) ??
    items.find((it) => it.kind === 'item' && !!it.weapon && it.name === name) ??
    null
  );
}

// ---- Hinterhältiger Angriff, Göttliches Niederstrecken ----

export const sneakDice = (level: number): number => Math.ceil(level / 2);
export const canSneakWith = (it: SheetItem | null): boolean =>
  it?.weapon === 'finesse' || it?.weapon === 'dex';

export const SMITE_LEVEL = 2;
/** Bogenwert (2024): kostenloses Niederstrecken seit der letzten langen Rast verbraucht. */
export const SMITE_FREE_KEY = 'smiteUsed';

/** Niederstrecken ohne Zauberplatz noch übrig? */
export const freeSmite = (edition: Edition, c: Sheet): boolean =>
  rulesOf(edition).smite.free &&
  ruleLevel(c, 'smite') >= SMITE_LEVEL &&
  c.values[SMITE_FREE_KEY] !== true;

/** Würfel des Niederstreckens (W8): Grad + 1, 2014 höchstens 5; gegen Untote und Unholde einer mehr. */
export const smiteDice = (edition: Edition, slot: number, unholy: boolean): number =>
  Math.min(rulesOf(edition).smite.diceMax, slot + 1) + (unholy ? 1 : 0);

const kindOf = (c: Pick<Character, 'values'> | null | undefined) =>
  creatureKind(String(c?.values['species'] ?? ''));
export const isUnholy = (c: Pick<Character, 'values'> | null | undefined): boolean =>
  ['undead', 'fiend'].includes(kindOf(c) ?? '');

/** Schaden und Folgen eines Zauberangriffs, der erst mit dem neuen Wurf trifft. */
export interface SeekNote {
  damage?: string;
  autoCrit?: boolean;
  onHit?: AttackRider;
}

/** Was der Angreifer an diesem Angriff noch einsetzen kann (nur für ihn und die SL). */
export interface AttackFeatures {
  /** Bogen des Angreifers. */
  as: string;
  owner: string | null;
  /** Würfel des Hinterhältigen Angriffs; fehlt = Bedingung nicht erfüllt. */
  sneak?: number;
  /** Hinterhältiger Angriff auch ohne Vorteil möglich: ein Gegner des Ziels steht daneben. */
  flanked?: boolean;
  smite?: boolean;
  /** Brutaler kritischer Treffer: Zusatzwürfel, falls der Angriff kritisch trifft. */
  brutal?: string;
  /** Brutaler Hieb (2024): Vorteil ist geopfert, der Treffer bringt diese Würfel. */
  brutalStrike?: string;
  /** Beherrschung der Waffe; Auslaugen, Plagen, Verlangsamen und Streifen wirken von selbst. */
  mastery?: Mastery;
  /** Schenkelhieb: wirkt von selbst. */
  hamstring?: boolean;
  /** Taumelhieb, Trümmerhieb: wirken von selbst. */
  staggering?: boolean;
  sundering?: boolean;
  /** Folgen, die der Angreifer noch auslösen kann. */
  effects?: HitEffect[];
  /** SG der Rettungswürfe gegen Umstoßen. */
  dc?: number;
  /** Streifen: Schaden bei Fehlschlag. */
  graze?: number;
  /** Waffe im Bogen (Spalten greift mit ihr noch einmal an). */
  weapon?: string;
  /** Raffinierter Schlag: wählbare Wirkungen. */
  cunning?: CunningStrike[];
  /** Verbessertes göttliches Niederstrecken: jeder Treffer. */
  radiant?: boolean;
  /** Betäubender Schlag (Mönch) noch möglich. */
  stun?: boolean;
  /** Verstärkter Zauber (Metamagie) noch möglich. */
  empower?: boolean;
  /** Zielsuchzauber (Metamagie 2024) am Fehlschlag noch möglich. */
  seek?: boolean;
  /** Womit der neue Wurf bewertet wird (nur Server). */
  seekNote?: SeekNote;
  /** Wilder Angreifer (Talent) noch möglich. */
  savage?: boolean;
  /** Kampfrunde und Zug des Angriffs (Zug nur für die SL); fehlt = außerhalb des Kampfs. */
  round?: number;
  turn?: string;
  /** Im eigenen Zug angegriffen: Die Knöpfe verschwinden mit ihm. */
  ownTurn?: boolean;
}

/** Eingesetztes Merkmal mit eigenem Schadenswurf. */
export interface AttackExtra {
  feature: StrikeFeature | AutoStrike;
  /** Würfel ohne Verdopplung (für den Wiederwurf). */
  dice: string;
  roll: RollResult;
  damageType?: DamageType;
  /** Verbrauchter Zauberplatz. */
  slot?: number;
  /** Abwehr des Ziels gegen diese Art (nur SL-Ansicht). */
  defense?: Defense;
}

export interface DamagePart {
  amount: number;
  damageType?: DamageType;
}

/** Schaden eines Angriffs je Art, Gleiches zusammengefasst; der erste Teil ist nie 0. */
export function damageParts(
  base: DamagePart,
  extras: readonly AttackExtra[] | undefined,
): DamagePart[] {
  const all = [
    base,
    ...(extras ?? []).map(({ roll, damageType }) => ({ amount: roll.total, damageType })),
  ];
  const parts = all.reduce<DamagePart[]>((out, { amount, damageType }) => {
    const n = Math.max(0, amount);
    const at = out.findIndex((x) => x.damageType === damageType);
    if (at >= 0) return out.map((x, i) => (i === at ? { ...x, amount: x.amount + n } : x));
    return [...out, { amount: n, ...(damageType ? { damageType } : {}) }];
  }, []);
  return parts.filter((x) => x.amount > 0);
}

// ---- Handauflegen, Durchatmen, Tatendrang ----

export const LAY_PER_LEVEL = 5;
/** Gift oder Krankheit heilen kostet so viel aus dem Vorrat. */
export const CURE_COST = 5;
export const SURGE_LEVEL = 2;
const SECOND_SURGE_LEVEL = 17;

/** Wirkt Handauflegen? Nicht an Untoten und Konstrukten. */
export const canLayOn = (c: Pick<Character, 'values'> | null | undefined): boolean =>
  !['undead', 'construct'].includes(kindOf(c) ?? '');

/** Vorrat für Handauflegen: Eintrag im Bogen, sonst 5 je Stufe. */
export const layPool = (c: Pick<Character, 'templateId' | 'values' | 'items'>): number =>
  featureUses(c, 'layOnHands') ?? ruleLevel(c, 'layOnHands') * LAY_PER_LEVEL;

/** Eintrag an die neue Stufe anpassen: Höchstzahl, Würfel und Zahlen im Namen. */
function scaled(it: SheetItem, before: Sheet, after: Sheet): SheetItem {
  const grow = (max: number, was: number): SheetItem => {
    const gain = max - was;
    // Von Hand geänderte Höchstzahlen bleiben.
    if (gain <= 0 || it.usesMax !== was) return it;
    return { ...it, usesMax: max, uses: (it.uses ?? 0) + gain };
  };
  const level = (key: DndClassKey): [number, number] => [
    classLevel(after, key),
    classLevel(before, key),
  ];
  if (NAMES.rage.test(it.name)) {
    const [now, was] = level('barbarian');
    const uses = (n: number) => RAGE_USES.find(([from]) => n >= from)?.[1] ?? 0;
    const next = grow(uses(now), uses(was));
    return now > was && was > 0
      ? { ...next, name: next.name.replace(`+${rageDamage(was)}`, `+${rageDamage(now)}`) }
      : next;
  }
  if (NAMES.layOnHands.test(it.name)) {
    const [now, was] = level('paladin');
    const next = grow(now * LAY_PER_LEVEL, was * LAY_PER_LEVEL);
    return next === it
      ? it
      : { ...next, name: it.name.replace(/(vorrat|pool) \d+/i, `$1 ${now * LAY_PER_LEVEL}`) };
  }
  if (NAMES.actionSurge.test(it.name)) {
    const [now, was] = level('fighter');
    const uses = (n: number) => (n >= SECOND_SURGE_LEVEL ? 2 : n >= SURGE_LEVEL ? 1 : 0);
    return grow(uses(now), uses(was));
  }
  if (NAMES.secondWind.test(it.name)) {
    const [now, was] = level('fighter');
    const { secondWind } = rulesOf(sheetEdition(after)).uses;
    const next = grow(stepValue(secondWind, now), stepValue(secondWind, was));
    return it.roll === `1d10+${was}` ? { ...next, roll: `1d10+${now}` } : next;
  }
  if (NAMES.sneak.test(it.name)) {
    const [now, was] = level('rogue');
    if (it.roll !== `${sneakDice(was)}d6`) return it;
    const name = it.name.replace(/\d+([wd])6/i, `${sneakDice(now)}$16`);
    return { ...it, name, roll: `${sneakDice(now)}d6` };
  }
  const row = COUNTED_MORE[sheetEdition(after)].find((f) => f.match.test(it.name));
  if (!row) return it;
  const [now, was] = level(row.key);
  return grow(stepValue(row.uses, now), stepValue(row.uses, was));
}

export interface CountedFeature {
  key: DndClassKey;
  match: RegExp;
  name: readonly [string, string];
  uses: Steps;
}
const HUNTERS_MARK = /^(zeichen des jägers|hunter.s mark)$/i;

/**
 * Weitere gezählte Merkmale (SRD 5.2.1). Ohne Namen kommt der Eintrag anderswoher (Zauber) und
 * wächst hier nur mit.
 */
export const COUNTED_MORE: Readonly<Record<Edition, readonly CountedFeature[]>> = {
  '2014': [],
  '2024': [
    {
      key: 'druid',
      match: /^(tiergestalt|wild shape)\b/i,
      name: ['Tiergestalt', 'Wild Shape'],
      uses: [
        [17, 4],
        [6, 3],
        [2, 2],
      ],
    },
    {
      key: 'sorcerer',
      match: /^(intuitive zauberei|innate sorcery)\b/i,
      name: [
        'Intuitive Zauberei (Bonusaktion, 1 Minute)',
        'Innate Sorcery (Bonus Action, 1 minute)',
      ],
      uses: [[1, 2]],
    },
    {
      key: 'warlock',
      match: /^(magische raffinesse|magical cunning)\b/i,
      name: [
        'Magische Raffinesse (1 Minute: halbe Paktplätze zurück)',
        'Magical Cunning (1 minute: regain half your Pact slots)',
      ],
      uses: [[2, 1]],
    },
    {
      key: 'monk',
      match: /^(unglaublicher stoffwechsel|uncanny metabolism)\b/i,
      name: [
        'Unglaublicher Stoffwechsel (bei Initiative: alle Fokuspunkte und TP zurück)',
        'Uncanny Metabolism (on Initiative: regain all Focus Points and HP)',
      ],
      uses: [[2, 1]],
    },
    {
      key: 'fighter',
      match: /^(unbeugsamkeit|indomitable)\b/i,
      name: [
        'Unbeugsamkeit (Rettungswurf neu, + Kämpferstufe)',
        'Indomitable (reroll a save, + Fighter level)',
      ],
      uses: [
        [17, 3],
        [13, 2],
        [9, 1],
      ],
    },
    {
      key: 'ranger',
      match: HUNTERS_MARK,
      name: ['', ''],
      uses: HUNTERS_MARK_USES,
    },
  ],
};

/** Zählbare Merkmale, die mit einer Stufe neu dazukommen. */
const NEW_FEATURES: readonly {
  key: DndClassKey;
  level: number;
  feature: Counted;
  name: readonly [string, string];
  uses: (level: number, edition: Edition) => number;
}[] = [
  {
    key: 'barbarian',
    level: 1,
    feature: 'rage',
    name: ['Kampfrausch (Bonusaktion, +2 Schaden, Resistenz)', 'Rage'],
    uses: () => 2,
  },
  {
    key: 'fighter',
    level: 1,
    feature: 'secondWind',
    name: ['Durchatmen (Bonusaktion)', 'Second Wind'],
    uses: (level, edition) => stepValue(rulesOf(edition).uses.secondWind, level),
  },
  {
    key: 'fighter',
    level: SURGE_LEVEL,
    feature: 'actionSurge',
    name: ['Tatendrang', 'Action Surge'],
    uses: () => 1,
  },
  {
    key: 'paladin',
    level: 1,
    feature: 'layOnHands',
    name: ['Handauflegen (Heilungsvorrat 5)', 'Lay on Hands (pool 5)'],
    uses: () => LAY_PER_LEVEL,
  },
];

export const countedItem = (
  name: readonly [string, string],
  uses: number,
  lang: 'de' | 'en',
  roll = '',
): SheetItem => ({
  kind: 'ability',
  name: name[lang === 'en' ? 1 : 0],
  qty: 1,
  note: '',
  roll,
  uses,
  usesMax: uses,
});

/** Bogeneinträge der Klassenmerkmale nach einem Stufenaufstieg (Regelstand der Bögen). */
export function levelFeatureItems(
  items: readonly SheetItem[],
  before: Sheet,
  after: Sheet,
  lang: 'de' | 'en',
): SheetItem[] {
  const edition = sheetEdition(after);
  const kept = items.map((it) => (it.kind === 'ability' ? scaled(it, before, after) : it));
  const added = NEW_FEATURES.filter(
    (f) =>
      classLevel(before, f.key) < f.level &&
      classLevel(after, f.key) >= f.level &&
      !items.some((it) => NAMES[f.feature].test(it.name)),
  ).map((f): SheetItem => {
    const uses = f.uses(classLevel(after, f.key), edition);
    return countedItem(f.name, uses, lang, f.feature === 'secondWind' ? '1d10+1' : '');
  });
  const more = COUNTED_MORE[edition]
    .filter(
      (f) =>
        f.name[0] &&
        !stepValue(f.uses, classLevel(before, f.key)) &&
        stepValue(f.uses, classLevel(after, f.key)) > 0 &&
        !items.some((it) => f.match.test(it.name)),
    )
    .map((f) => countedItem(f.name, stepValue(f.uses, classLevel(after, f.key)), lang));
  return [...kept, ...added, ...more];
}

const id = z.string().min(1).max(64);

export const classFeatureMessages = [
  /** Klassenmerkmal einsetzen (Bogen `as`, Spieler nur eigene). `targetId`: Figur beim Handauflegen. */
  z.object({
    type: z.literal('feature.use'),
    as: id,
    feature: z.enum(TURN_FEATURES),
    targetId: id.optional(),
    amount: z.number().int().min(1).max(999).optional(),
    ...handShape,
  }),
  /** Treffer im Protokoll verstärken. `slot`: Zauberplatz fürs Niederstrecken. */
  z.object({
    type: z.literal('feature.strike'),
    messageId: id,
    feature: z.enum(STRIKE_FEATURES),
    slot: z.number().int().min(1).max(9).optional(),
    /** Niederstrecken ohne Zauberplatz (2024, einmal je langer Rast). */
    free: z.boolean().optional(),
    /** Raffinierter Schlag: Wirkungen für Würfel des Hinterhältigen Angriffs. */
    cunning: z.array(z.enum(CUNNING_STRIKES)).max(2).optional(),
    lang: z.enum(['de', 'en']).optional(),
    ...handShape,
  }),
] as const;
