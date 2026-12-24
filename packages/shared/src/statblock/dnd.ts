import { blankMonster } from '../creature-edit';
import { type CompendiumData, type MonsterStats } from '../compendium';
import {
  hasSave,
  isRollable,
  multiattackText,
  normalizeRules,
  shortName,
  toAction,
} from './actions';
import { readBody, type Body, type BodyEntry } from './body';
import { headerStats, readHeader, type StatblockGap } from './header';
import { COUNT_PATTERN, countOf, type StatblockLang, type TextLine } from './text';

/** D&D-5e-Werteblock (2014 und 2024, deutsch oder englisch) → eigener Kompendium-Eintrag. */

export interface StatblockResult {
  entry: CompendiumData;
  /** Nicht gefundene Werte: im Eintrag stehen Vorgaben. */
  missing: StatblockGap[];
  /** Zeilen ohne passendes Feld (stehen auch in der Beschreibung). */
  unknown: string[];
}

const LIST_MAX = 20;
const NAME_MAX = 80;
const LINE_MAX = 120;
const TEXT_MAX = 2000;
const ENTRY_TEXT_MAX = 5000;
const LEGENDARY_DEFAULT = 3;
const AC_MAX = 50;
const HP_MAX = 99_999;
const SPEED_MAX = 1000;
const HIT_DICE_MAX = 40;
const CR_MAX = 8;

type Trait = MonsterStats['traits'][number];
type Action = MonsterStats['actions'][number];

const WORDS = {
  de: {
    reaction: 'Reaktion',
    bonus: 'Bonusaktion',
    legendary: 'Legendäre Aktionen',
    lair: 'Hortaktionen',
  },
  en: {
    reaction: 'Reaction',
    bonus: 'Bonus Action',
    legendary: 'Legendary Actions',
    lair: 'Lair Actions',
  },
} as const;

/** Legendäre Resistenz in der Schreibweise der Automatik („(3/Tag)“); Rest des Zusatzes in den Text. */
function resistanceTrait({ name, text }: Trait): Trait {
  const m = /^(Legendary Resistance|Legendäre Resistenz(?:en)?)\s*\((\d)([^)]*)\)/i.exec(name);
  if (!m) return { name, text };
  const de = /^legendä/i.test(name);
  const more = /,\s*(.+)$/.exec(m[3]!)?.[1];
  return {
    name: `${de ? 'Legendäre Resistenz' : 'Legendary Resistance'} (${m[2]}/${de ? 'Tag' : 'Day'})`,
    text: more ? `(${more}) ${text}` : text,
  };
}

const COST = /\((?:kostet|costs)[^)]*\)/i;
const withoutCost = (name: string) => name.replace(COST, '').trim();

/** „Legendäre Aktionen (3)“: Namen durch „;“ getrennt, danach der Wortlaut. */
function legendaryTrait(
  entries: readonly BodyEntry[],
  intro: string,
  lang: StatblockLang,
): Trait[] {
  if (entries.length === 0) return intro ? [{ name: WORDS[lang].legendary, text: intro }] : [];
  const count = new RegExp(
    `(${COUNT_PATTERN})\\s+(?:legendary actions?|legendäre[nr]? aktion(?:en)?)|(?:uses|einsätze|anwendungen)[^:]{0,30}:\\s*(\\d)`,
    'iu',
  ).exec(intro);
  const n = count ? countOf(count[1] ?? count[2]!) : LEGENDARY_DEFAULT;
  const details = entries.map((e) => `${withoutCost(e.name)}: ${e.text}`).join(' ');
  return [
    {
      name: `${WORDS[lang].legendary} (${n})`,
      text: `${entries.map((e) => e.name).join('; ')}. ${normalizeRules([details, intro].filter(Boolean).join(' '))}`,
    },
  ];
}

const OPTION_MAX = 55;
/** Kurzname einer Hortaktion ohne Überschrift: Satzanfang bis zum ersten Komma. */
function optionName(text: string): string {
  const head = text.split(/[.,;:]/)[0]!.trim();
  return head.length <= OPTION_MAX ? head : head.slice(0, OPTION_MAX).replace(/\s+\S*$/, '');
}

function lairTrait(entries: readonly BodyEntry[], body: Body, lang: StatblockLang): Trait[] {
  const options = [
    ...entries.map((e) => ({ name: e.name, text: `${e.name}: ${e.text}` })),
    ...body.lair.map((text) => ({ name: optionName(text), text })),
  ];
  const intro = body.intro.lair ?? '';
  if (options.length === 0) return intro ? [{ name: WORDS[lang].lair, text: intro }] : [];
  const text = [
    `${options.map((o) => o.name).join('; ')}.`,
    ...options.map((o) => o.text),
    intro,
  ].join(' ');
  return [{ name: WORDS[lang].lair, text: normalizeRules(text) }];
}

const RECHARGE = /\s*\((?:recharge|aufladung)\s*\d[^)]*\)/i;

/** „Odemwaffen (Aufladung 5–6)“ mit mehreren Odems: die Aufladung gilt für jeden davon. */
function shareRecharge(entries: readonly BodyEntry[]): BodyEntry[] {
  let recharge = '';
  return entries.map((e) => {
    const own = RECHARGE.exec(e.name)?.[0];
    if (own) {
      recharge = /one of the following|eine der folgenden|einen der folgenden/i.test(e.text)
        ? own
        : '';
      return e;
    }
    return recharge && /breath|odem/i.test(e.name) ? { ...e, name: `${e.name}${recharge}` } : e;
  });
}

interface Lists {
  traits: Trait[];
  actions: Action[];
}

function bodyLists(body: Body, lang: StatblockLang): Lists {
  const of = (section: BodyEntry['section']) => body.entries.filter((e) => e.section === section);
  const isMulti = (e: BodyEntry) => /^(?:multiattack|mehrfachangriff)/i.test(e.name);
  const label = (e: BodyEntry, word: string): BodyEntry => ({ ...e, name: `${e.name} (${word})` });
  const own = shareRecharge(of('actions').filter((e) => !isMulti(e)));
  const actions = own.map((e) => toAction(e.name, e.text));

  // Bonusaktionen und Reaktionen: mit Wurf als Aktion, sonst als Merkmal.
  const extra = [
    ...of('bonus').map((e) => label(e, WORDS[lang].bonus)),
    ...of('reactions').map((e) => label(e, WORDS[lang].reaction)),
  ];
  const rollable = (e: BodyEntry) => isRollable(toAction(e.name, e.text));
  const legendary = of('legendary');
  const legendaryActions = legendary
    .map((e) => toAction(withoutCost(e.name), e.text))
    .filter((a) => isRollable(a) || hasSave(a))
    .filter((a) => !actions.some((x) => x.name === a.name));

  const plain = (e: BodyEntry): Trait => ({ name: e.name, text: normalizeRules(e.text) });
  const traits = [
    ...body.entries.filter(isMulti).map((e) => ({
      name: lang === 'de' ? 'Mehrfachangriff' : 'Multiattack',
      text: multiattackText(e.text, actions, lang),
    })),
    ...of('traits')
      .filter((e) => !isMulti(e))
      .map((e) => resistanceTrait(plain(e))),
    ...extra.filter((e) => !rollable(e)).map(plain),
    ...legendaryTrait(legendary, body.intro.legendary ?? '', lang),
    ...lairTrait(of('lair'), body, lang),
  ];
  return {
    traits,
    actions: [
      ...actions,
      ...extra.filter(rollable).map((e) => toAction(e.name, e.text)),
      ...legendaryActions,
    ],
  };
}

/** Auf die Grenzen des Schemas kürzen; was wegfällt, landet als Text in `lost`. */
function fit<T extends Trait>(list: readonly T[], lost: string[]): T[] {
  lost.push(...list.slice(LIST_MAX).map((x) => `${x.name}: ${x.text}`));
  return list.slice(0, LIST_MAX).map((x) => {
    if (x.text.length > TEXT_MAX) lost.push(`${x.name}: … ${x.text.slice(TEXT_MAX)}`);
    return { ...x, name: x.name.slice(0, NAME_MAX), text: x.text.slice(0, TEXT_MAX) };
  });
}

const SPELL_DC =
  /(?:spell save DC|Zauberrettungswurf(?:-SG| SG)?|Rettungswurf-SG(?: für Zauber)?|Zauber-SG)\s*:?\s*(\d{1,2})/i;

export function parseDnd(lines: readonly TextLine[], lang: StatblockLang): StatblockResult | null {
  const raw = readHeader(lines, lang);
  if (raw.fields.ac === undefined && raw.fields.hp === undefined) return null;
  const head = headerStats(raw, lang);
  const body = readBody(lines.slice(raw.next), lang);
  const lists = bodyLists(body, lang);
  const lost: string[] = [];
  const line = (text: string): string => {
    if (text.length > LINE_MAX) lost.push(text);
    return text.slice(0, LINE_MAX).trim();
  };
  const spellDc = lists.traits.map((t) => SPELL_DC.exec(t.text)).find(Boolean);
  const s = { ...blankMonster(), ...head.stats };
  const monster: MonsterStats = {
    ...s,
    // Vertippte Werte an den Rand des Erlaubten ziehen, damit sich der Eintrag speichern lässt.
    ac: Math.min(AC_MAX, s.ac),
    hp: Math.min(HP_MAX, Math.max(1, s.hp)),
    speed: Math.min(SPEED_MAX, s.speed),
    hitDice: s.hitDice.slice(0, HIT_DICE_MAX),
    cr: s.cr.slice(0, CR_MAX),
    type: line(s.type),
    alignment: line(s.alignment),
    senses: line(s.senses),
    languages: line(s.languages),
    speedNote: line(s.speedNote),
    bonuses: { ...s.bonuses, ...(spellDc ? { spellDc: Number(spellDc[1]) } : {}) },
    traits: fit([...head.traits, ...lists.traits], lost),
    actions: fit(
      lists.actions.map((a) => ({ ...a, name: shortName(a.name) })),
      lost,
    ),
  };
  const unknown = [...head.unknown, ...body.unknown, ...lost];
  const entry: CompendiumData = {
    ...{ kind: 'monster', name: head.name.slice(0, NAME_MAX), nameEn: '', meta: '' },
    text: [...head.notes, ...unknown].join('\n').slice(0, ENTRY_TEXT_MAX),
    ...{ roll: '', level: null, uses: null, system: 'dnd5e', creature: null, assetId: null },
    monster,
  };
  return {
    entry,
    missing: [...head.missing, ...(monster.actions.length ? [] : (['actions'] as const))],
    unknown,
  };
}
