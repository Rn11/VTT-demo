import { applyPlus, type AbilityChange } from './asi';
import type { ClassOptionKey } from './chargen-2024-data';
import { SAVE_FIELD, SKILL_ABILITY, SKILL_KEYS, SKILL_NAMES, type SkillKey } from './chargen-data';
import type { CompendiumEntry } from './compendium';
import { rulesOf, type Edition } from './edition';
import { untrainedSkills } from './feats-2024';
import { STYLE_KEYS, STYLE_NAMES, takenStyles, type FightingStyle } from './fighting-style-keys';
import { styleSlots } from './fighting-styles';
import { lentItem } from './lent-spells';
import { LevelUpError } from './levelup';
import type { DndClassKey, Name } from './levelup-data';
import { levelUpSpellOptions, spellItem, spellKeyOf, type SpellSwap } from './levelup-spells';
import type { BookClass } from './rulebook';
import { abilityModifier, fieldNumber } from './sheets';
import { ASI_ABILITIES, type AsiAbility } from './subclasses';
import type { Character, SheetItem } from './types';

/**
 * Was eine Klassenstufe neben TP, Zauberplätzen und Attributswerterhöhung bringt (D&D 5e, SRD 5.1 und
 * 5.2.1): Expertise, weitere Fertigkeiten, Kampfstil, Ordnung bzw. Anrufung, Magische Entdeckungen
 * zur Wahl; geübte Rettungswürfe und die Attribute der Stufe 20 von selbst. Gerechnet wird mit Werten
 * ohne den Bonus der Ordnungen (order-bonus.ts).
 */

type Values = Character['values'];
type Lang = 'de' | 'en';
type PerEdition<T> = Readonly<Record<Edition, T>>;
type PerClass<T> = Partial<Record<DndClassKey, T>>;
/** Klassenstufe → Anzahl. */
type Counts = Readonly<Record<number, number>>;

const EXPERTISE: PerEdition<PerClass<Counts>> = {
  // Schurke Stufe 1 und eigene Klassen: `create.expertise`.
  '2014': { bard: { 3: 2, 10: 2 }, rogue: { 6: 2 } },
  '2024': { bard: { 2: 2, 9: 2 }, ranger: { 2: 1, 9: 2 }, rogue: { 6: 2 }, wizard: { 2: 1 } },
};
/** Gelehrter (Magier 2024): Expertise nur in diesen Fertigkeiten. */
const SCHOLAR: readonly SkillKey[] = [
  'arcana',
  'history',
  'investigation',
  'medicine',
  'nature',
  'religion',
];

/** Urwissen des Barbaren: eine weitere Fertigkeit aus der Klassenliste. */
const PRIMAL_KNOWLEDGE: PerEdition<number | null> = { '2014': null, '2024': 3 };
/** Barde des Wissens: drei beliebige Fertigkeiten, später zwei fremde Zauber. */
const LORE_SKILLS = { level: 3, count: 3 };
const DISCOVERY = { level: 6, count: 2 };
const ANY_CLASS: readonly DndClassKey[] = [
  ...(['bard', 'cleric', 'druid', 'paladin', 'ranger', 'sorcerer', 'warlock', 'wizard'] as const),
];
/** Magische Entdeckungen: Zauberlisten; `lent` = immer vorbereitet und je Bardenstufe tauschbar. */
const DISCOVERY_LISTS: PerEdition<{ lists: readonly DndClassKey[]; lent: boolean }> = {
  '2014': { lists: ANY_CLASS, lent: false },
  '2024': { lists: ['cleric', 'druid', 'wizard'], lent: true },
};

/** Gesegneter bzw. Druidischer Krieger: statt eines Kampfstils zwei Zaubertricks dieser Liste. */
const STYLE_CANTRIPS: PerEdition<PerClass<DndClassKey>> = {
  '2014': {},
  '2024': { paladin: 'cleric', ranger: 'druid' },
};
export const STYLE_CANTRIP_COUNT = 2;

/** Rettungswürfe, die mit der Stufe geübt sind. */
const SAVES: PerEdition<PerClass<readonly [number, readonly AsiAbility[]]>> = {
  '2014': { monk: [14, ASI_ABILITIES], rogue: [15, ['wis']] },
  '2024': { monk: [14, ASI_ABILITIES], rogue: [15, ['wis', 'cha']] },
};

const CAPSTONE_LEVEL = 20;
const CAPSTONE_PLUS = 4;
/** Stufe 20: zwei Attribute +4 bis zum Höchstwert. */
const CAPSTONES: PerEdition<PerClass<{ abilities: readonly AsiAbility[]; cap: number }>> = {
  '2014': { barbarian: { abilities: ['str', 'con'], cap: 24 } },
  '2024': {
    barbarian: { abilities: ['str', 'con'], cap: 25 },
    monk: { abilities: ['dex', 'wis'], cap: 25 },
  },
};

export interface SkillOffer {
  count: number;
  options: readonly SkillKey[];
}
export interface SpellOffer {
  count: number;
  options: readonly CompendiumEntry[];
}
/** Was auf dieser Stufe zu wählen ist; null = nichts. */
export interface GainOffer {
  skills: SkillOffer | null;
  expertise: SkillOffer | null;
  /** Kampfstile und, statt eines Stils, Zaubertricks (Paladin, Waldläufer 2024). */
  style: { styles: readonly FightingStyle[]; cantrips: readonly CompendiumEntry[] } | null;
  /** Ordnung (Kleriker, Druide) oder Anrufung (Hexenmeister) auf der ersten Klassenstufe. */
  option: { label: Name; keys: readonly ClassOptionKey[] } | null;
  discovery: SpellOffer | null;
  /** Eine Entdeckung tauschen: Namen im Bogen und neue Zauber. */
  discoverySwap: { known: readonly string[]; options: readonly CompendiumEntry[] } | null;
}
export const NO_OFFER: GainOffer = {
  ...{ skills: null, expertise: null, style: null },
  ...{ option: null, discovery: null, discoverySwap: null },
};

export interface GainChoice {
  skills?: SkillKey[];
  expertise?: SkillKey[];
  style?: FightingStyle;
  styleCantrips?: string[];
  option?: ClassOptionKey;
  discoveries?: string[];
  discoverySwap?: SpellSwap;
}

export interface GainAt {
  edition: Edition;
  cls: BookClass;
  /** Klassenstufe nach dem Aufstieg, Gesamtstufe davor. */
  level: number;
  oldLevel: number;
  prof: number;
  /** SRD-Unterklasse; `chosen` = gerade erst (Früheres zählt mit). */
  srdSub: boolean;
  chosen: boolean;
  /** Höchster Platzgrad dieser Klasse. */
  maxSlot: number;
  /** Bogenwerte mit der Klassenstufe vorher und nachher. */
  sheets: readonly [before: Values, after: Values];
  /** Eigene Einträge des Abenteuers. */
  custom: readonly CompendiumEntry[];
}

export interface GainResult {
  offer: GainOffer;
  values: Values;
  abilities: AbilityChange[];
  hpRetro: number;
  items: SheetItem[];
  /** Zeilen für „Merkmale“. */
  lines: string[];
  /** Name der zurückgegebenen Entdeckung und ihr Ersatz. */
  swapped: { out: string; in: string } | null;
}

interface GainSheet {
  templateId: string;
  values: Values;
  items: readonly SheetItem[];
}

const tr = (n: Name, lang: Lang) => n[lang === 'en' ? 1 : 0];
const need = (ok: boolean) => {
  if (!ok) throw new LevelUpError('levelUpChoice');
};
const offered = (offer: SkillOffer): SkillOffer | null =>
  offer.count > 0 && offer.options.length ? offer : null;

const plainSkill = (values: Values, s: SkillKey): number =>
  abilityModifier(fieldNumber(values[SKILL_ABILITY[s]]) ?? 10);

/** Geübte Fertigkeiten ohne Expertise. */
function expertiseOptions(values: Values, prof: number): SkillKey[] {
  const open = untrainedSkills(values, prof);
  return SKILL_KEYS.filter(
    (s) => !open.includes(s) && fieldNumber(values[s])! < plainSkill(values, s) + 2 * prof,
  );
}

function skillOffers(sheet: GainSheet, at: GainAt): Pick<GainOffer, 'skills' | 'expertise'> {
  const { edition, cls, level, prof } = at;
  const open = untrainedSkills(sheet.values, prof);
  const lore = cls.srd === 'bard' && at.srdSub;
  const loreNow = lore && (level === LORE_SKILLS.level || (at.chosen && level > LORE_SKILLS.level));
  const primal = cls.srd === 'barbarian' && level === PRIMAL_KNOWLEDGE[edition];
  const list = primal ? (cls.create2024.skills ?? SKILL_KEYS) : SKILL_KEYS;
  const first = level === 1 ? (cls.create.expertise ?? 0) : 0;
  const count = first + ((cls.srd && EXPERTISE[edition][cls.srd]?.[level]) || 0);
  const trained = expertiseOptions(sheet.values, prof);
  return {
    skills: offered({
      count: loreNow ? LORE_SKILLS.count : primal ? 1 : 0,
      options: open.filter((s) => list.includes(s)),
    }),
    expertise: offered({
      count,
      options: cls.srd === 'wizard' ? trained.filter((s) => SCHOLAR.includes(s)) : trained,
    }),
  };
}

/** Erster freier Platz für einen Kampfstil, wenn die Stufe einen bringt. */
function styleOffer(sheet: GainSheet, at: GainAt): GainOffer['style'] {
  const slotsAt = (values: Values) => styleSlots({ templateId: 'dnd5e', values });
  const [before, after] = [slotsAt(at.sheets[0]), slotsAt(at.sheets[1])];
  if (after.length <= before.length) return null;
  const free = STYLE_KEYS.findIndex((k) => !sheet.values[k]);
  const taken = takenStyles(sheet.values);
  const styles = (after[free] ?? []).filter((s) => !taken.includes(s));
  const list = at.cls.srd && STYLE_CANTRIPS[at.edition][at.cls.srd];
  const cantrips = list ? levelUpSpellOptions(at.edition, list, 0, sheet.items, 1, at.custom) : [];
  return styles.length ? { styles, cantrips } : null;
}

function discoveryOffers(
  sheet: GainSheet,
  at: GainAt,
): Pick<GainOffer, 'discovery' | 'discoverySwap'> {
  const { level } = at;
  if (at.cls.srd !== 'bard' || !at.srdSub || level < DISCOVERY.level)
    return { discovery: null, discoverySwap: null };
  const all = DISCOVERY_LISTS[at.edition].lists.flatMap((k) =>
    levelUpSpellOptions(at.edition, k, at.maxSlot, sheet.items, 1, at.custom),
  );
  const options = [...new Map(all.map((e) => [e.id, e])).values()].sort(
    (a, b) => a.level! - b.level! || a.name.localeCompare(b.name),
  );
  const known = sheet.items.filter((it) => it.lent?.by === 'discovery').map((it) => it.name);
  return {
    discovery: level === DISCOVERY.level || at.chosen ? { count: DISCOVERY.count, options } : null,
    discoverySwap: known.length ? { known, options } : null,
  };
}

function offerOf(sheet: GainSheet, at: GainAt): GainOffer {
  const options = rulesOf(at.edition).creation === 'background' && at.level === 1;
  return {
    ...skillOffers(sheet, at),
    style: styleOffer(sheet, at),
    option: (options && at.cls.create2024.options) || null,
    ...discoveryOffers(sheet, at),
  };
}

/** Auch die gerade gewählten Fertigkeiten können Expertise bekommen (Barde des Wissens 2014). */
export function withPickedSkills(offer: GainOffer, picked: readonly SkillKey[] = []): GainOffer {
  const { expertise, skills } = offer;
  const fresh = picked.filter((s) => skills?.options.includes(s));
  if (!expertise || !fresh.length) return offer;
  const options = SKILL_KEYS.filter((s) => expertise.options.includes(s) || fresh.includes(s));
  return { ...offer, expertise: { ...expertise, options } };
}

function pickSkills(offer: SkillOffer | null, picked: readonly SkillKey[] = []): SkillKey[] {
  if (!picked.length) return [];
  need(
    offer !== null &&
      picked.length <= offer.count &&
      new Set(picked).size === picked.length &&
      picked.every((s) => offer.options.includes(s)),
  );
  return [...picked];
}

function pickSpells(
  options: readonly CompendiumEntry[],
  max: number,
  keys: readonly string[] = [],
): CompendiumEntry[] {
  const found = options.filter((e) => keys.includes(spellKeyOf(e)));
  need(found.length === keys.length && keys.length <= max);
  return found;
}

function styleGain(offer: GainOffer['style'], sheet: GainSheet, c: GainChoice, lang: Lang) {
  const cantrips = pickSpells(offer?.cantrips ?? [], STYLE_CANTRIP_COUNT, c.styleCantrips);
  need(!cantrips.length || (cantrips.length === STYLE_CANTRIP_COUNT && !c.style));
  need(!c.style || Boolean(offer?.styles.includes(c.style)));
  const key = STYLE_KEYS.find((k) => !sheet.values[k]);
  return {
    values: c.style && key ? { [key]: c.style } : {},
    items: cantrips.map((e) => spellItem(e, lang)),
    names: c.style ? [tr(STYLE_NAMES[c.style], lang)] : [],
  };
}

function discoveryGain(offer: GainOffer, at: GainAt, c: GainChoice, lang: Lang) {
  const { lent } = DISCOVERY_LISTS[at.edition];
  const make = (e: CompendiumEntry) => (lent ? lentItem(e, 'discovery', lang) : spellItem(e, lang));
  const fresh = pickSpells(offer.discovery?.options ?? [], DISCOVERY.count, c.discoveries);
  if (!c.discoverySwap) return { items: fresh.map(make), swapped: null };
  const { out, in: key } = c.discoverySwap;
  const [next] = pickSpells(offer.discoverySwap?.options ?? [], 1, [key]);
  need(Boolean(offer.discoverySwap?.known.includes(out)) && !fresh.includes(next!));
  const item = make(next!);
  return { items: [...fresh.map(make), item], swapped: { out, in: item.name } };
}

/** Attribute der Stufe 20 und neu geübte Rettungswürfe. */
function automatic(values: Values, at: GainAt, lang: Lang) {
  const key = at.cls.srd;
  const top = key && at.level === CAPSTONE_LEVEL ? CAPSTONES[at.edition][key] : undefined;
  const plus = (top?.abilities ?? []).flatMap((a) => {
    const room = top!.cap - (fieldNumber(values[a]) ?? 10);
    return Array.from({ length: Math.min(CAPSTONE_PLUS, Math.max(0, room)) }, () => a);
  });
  const raised = plus.length
    ? applyPlus(values, plus, at.oldLevel, at.prof, lang, top!.cap)
    : { values: {}, abilities: [], hpRetro: 0, text: '' };
  const now = { ...values, ...raised.values };
  const [saveLevel, saves] = (key && SAVES[at.edition][key]) || [0, []];
  const trained = (saveLevel === at.level ? saves : []).flatMap((a) => {
    const bonus = abilityModifier(fieldNumber(now[a]) ?? 10) + at.prof;
    const have = fieldNumber(now[SAVE_FIELD[a]]);
    return have === null || have < bonus ? [[SAVE_FIELD[a], bonus] as const] : [];
  });
  return { ...raised, values: { ...raised.values, ...Object.fromEntries(trained) } };
}

const EXPERTISE_NAME: Name = ['Expertise', 'Expertise'];
const SKILLS_NAME: Name = ['Fertigkeiten', 'Skills'];
const STYLE_NAME: Name = ['Kampfstil', 'Fighting Style'];
const DISCOVERY_NAME: Name = ['Entdeckte Zauber', 'Discovered spells'];

/** Feld „Übungen“: neue Fertigkeiten an die Zeile hängen, Expertise vermerken. */
function skillText(
  text: unknown,
  skills: readonly SkillKey[],
  expert: readonly SkillKey[],
): Values {
  const head = /^(Fertigkeiten|Skills): /;
  const lines = String(text ?? '').split('\n');
  if (!lines.some((l) => head.test(l))) return {};
  const mark = (line: string) => {
    const lang: Lang = line.startsWith(SKILLS_NAME[1]) ? 'en' : 'de';
    const names = [
      ...line.replace(head, '').split(', '),
      ...skills.map((s) => tr(SKILL_NAMES[s], lang)),
    ];
    const experts = expert.flatMap((s) => [...SKILL_NAMES[s]]);
    const shown = names.filter(Boolean).map((n) => (experts.includes(n) ? `${n} (Expertise)` : n));
    return `${tr(SKILLS_NAME, lang)}: ${[...new Set(shown)].join(', ')}`;
  };
  return { skills: lines.map((l) => (head.test(l) ? mark(l) : l)).join('\n') };
}

/** Angebot der Stufe und, was die Wahl daraus macht. `sheet.values` ohne Bonus der Ordnungen. */
export function applyGains(
  sheet: GainSheet,
  at: GainAt,
  choice: GainChoice,
  lang: Lang,
): GainResult {
  const auto = automatic(sheet.values, at, lang);
  const now = { ...sheet, values: { ...sheet.values, ...auto.values } };
  const offer = withPickedSkills(offerOf(now, at), choice.skills);
  const skills = pickSkills(offer.skills, choice.skills);
  const expert = pickSkills(offer.expertise, choice.expertise);
  need(!choice.option || Boolean(offer.option?.keys.includes(choice.option)));
  const style = styleGain(offer.style, now, choice, lang);
  const found = discoveryGain(offer, at, choice, lang);
  const line = (head: Name, names: readonly string[]) =>
    names.length ? [`${tr(head, lang)}: ${names.join(', ')}`] : [];
  const named = (list: readonly SkillKey[]) => list.map((s) => tr(SKILL_NAMES[s], lang));
  return {
    offer,
    values: {
      ...auto.values,
      ...Object.fromEntries(skills.map((s) => [s, plainSkill(now.values, s) + at.prof])),
      ...Object.fromEntries(expert.map((s) => [s, plainSkill(now.values, s) + 2 * at.prof])),
      ...(skills.length || expert.length ? skillText(now.values['skills'], skills, expert) : {}),
      ...style.values,
    },
    abilities: auto.abilities,
    hpRetro: auto.hpRetro,
    items: [...style.items, ...found.items],
    lines: [
      ...line(SKILLS_NAME, named(skills)),
      ...line(EXPERTISE_NAME, named(expert)),
      ...line(STYLE_NAME, [...style.names, ...style.items.map((it) => it.name)]),
      ...line(
        DISCOVERY_NAME,
        found.items.map((it) => it.name),
      ),
    ],
    swapped: found.swapped,
  };
}
