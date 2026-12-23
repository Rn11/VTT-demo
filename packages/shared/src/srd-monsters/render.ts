import type { CompendiumEntry, MonsterAction, MonsterStats, MonsterTrait } from '../compendium';
import type { EntryEn } from '../compendium-i18n';
import type { CreatureKind } from '../creature-kind';
import { DAMAGE_TYPE_NAMES } from '../damage';
import { FT_TO_M } from '../range';
import { ATTACK_NAMES } from './attack-names';
import { TRAITS, type TraitKey } from './traits';
import type {
  ActionTextRow,
  AlignmentKey,
  AttackRow,
  ConditionKey,
  MonsterSizeKey,
  SrdMonsterRow,
  Text2,
  TraitRef,
  TraitRow,
} from './types';

/** Baut aus einer Zeile den deutschen Eintrag und seine englische Fassung. */

type Lang = 'de' | 'en';
const pick = (t: Text2, lang: Lang): string => t[lang === 'de' ? 0 : 1];

const feetToMeters = (ft: number): number => Math.round(ft * FT_TO_M * 10) / 10;
const metersDe = (ft: number): string => String(feetToMeters(ft)).replace('.', ',');
const distance = (ft: number, lang: Lang): string =>
  lang === 'de' ? `${metersDe(ft)} m` : `${ft} ft`;
/** Würfel in deutscher Schreibweise („2d6+3“ → „2W6+3“). */
const dice = (s: string, lang: Lang): string =>
  lang === 'de' ? s.replace(/(\d)d(\d)/g, '$1W$2') : s;

type Gender = 'm' | 'f' | 'n';
const KIND_DE: Record<CreatureKind, readonly [Gender, string]> = {
  aberration: ['f', 'Aberration'],
  beast: ['n', 'Tier'],
  celestial: ['n', 'celestisches Wesen'],
  construct: ['n', 'Konstrukt'],
  dragon: ['m', 'Drache'],
  elemental: ['m', 'Elementar'],
  fey: ['n', 'Feenwesen'],
  fiend: ['m', 'Unhold'],
  giant: ['m', 'Riese'],
  humanoid: ['m', 'Humanoide'],
  monstrosity: ['f', 'Monstrosität'],
  ooze: ['m', 'Schlick'],
  plant: ['f', 'Pflanze'],
  swarm: ['m', 'Schwarm winziger Tiere'],
  undead: ['m', 'Untoter'],
};
const ENDING: Record<Gender, string> = { m: 'er', f: 'e', n: 'es' };
const SIZE_DE: Record<MonsterSizeKey, string> = {
  tiny: 'Winzig',
  small: 'Klein',
  medium: 'Mittelgroß',
  large: 'Groß',
  huge: 'Riesig',
  gargantuan: 'Gigantisch',
};
const SUBKIND: Record<'demon' | 'devil', Text2> = {
  demon: ['Dämon', 'demon'],
  devil: ['Teufel', 'devil'],
};
const ALIGNMENT_DE: Record<AlignmentKey, string> = {
  unaligned: 'gesinnungslos',
  'any alignment': 'beliebig',
  'any chaotic alignment': 'beliebig chaotisch',
  'any evil alignment': 'beliebig böse',
  'any non-good alignment': 'beliebig, nicht gut',
  'neutral good (50%) or neutral evil (50%)': 'neutral gut (50 %) oder neutral böse (50 %)',
  'lawful good': 'rechtschaffen gut',
  'neutral good': 'neutral gut',
  'chaotic good': 'chaotisch gut',
  'lawful neutral': 'rechtschaffen neutral',
  neutral: 'neutral',
  'chaotic neutral': 'chaotisch neutral',
  'lawful evil': 'rechtschaffen böse',
  'neutral evil': 'neutral böse',
  'chaotic evil': 'chaotisch böse',
};
const CONDITION_DE: Record<ConditionKey, string> = {
  blinded: 'blind',
  charmed: 'bezaubert',
  deafened: 'taub',
  exhaustion: 'erschöpft',
  frightened: 'verängstigt',
  grappled: 'gepackt',
  paralyzed: 'gelähmt',
  petrified: 'versteinert',
  poisoned: 'vergiftet',
  prone: 'liegend',
  restrained: 'festgesetzt',
  stunned: 'betäubt',
  unconscious: 'bewusstlos',
};
const MOVES = [
  ['climb', 'Klettern'],
  ['fly', 'Fliegen'],
  ['swim', 'Schwimmen'],
  ['burrow', 'Graben'],
] as const;
const SENSES_DE = [
  ['blindsight', 'Blindsicht'],
  ['darkvision', 'Dunkelsicht'],
  ['tremorsense', 'Erschütterungssinn'],
  ['truesight', 'Wahre Sicht'],
] as const;

function typeText(r: SrdMonsterRow, lang: Lang): string {
  const sub = r.subkind ? ` (${pick(SUBKIND[r.subkind], lang)})` : '';
  if (lang === 'en') {
    const kind = r.kind === 'swarm' ? 'swarm of Tiny beasts' : r.kind;
    return `${r.size[0]!.toUpperCase()}${r.size.slice(1)} ${kind}${sub}`;
  }
  const [gender, noun] = KIND_DE[r.kind];
  return `${SIZE_DE[r.size]}${ENDING[gender]} ${noun}${sub}`;
}

function speedNote(r: SrdMonsterRow, lang: Lang): string {
  const hover = r.move?.hover ? (lang === 'de' ? ' (schwebt)' : ' (hover)') : '';
  return MOVES.flatMap(([key, de]) => {
    const ft = r.move?.[key];
    if (!ft) return [];
    return [`${lang === 'de' ? de : key} ${distance(ft, lang)}${key === 'fly' ? hover : ''}`];
  }).join(', ');
}

function sensesText(r: SrdMonsterRow, lang: Lang): string {
  const only = lang === 'de' ? ' (darüber hinaus blind)' : ' (blind beyond)';
  return SENSES_DE.flatMap(([key, de]) => {
    const ft = r.senses?.[key];
    if (!ft) return [];
    const note = key === 'blindsight' && r.senses?.only ? only : '';
    return [`${lang === 'de' ? de : key} ${distance(ft, lang)}${note}`];
  }).join(', ');
}

/** Merkmal aus der Sammlung mit eingesetzten Werten. */
function traitFromLibrary(key: TraitKey, args: readonly string[], lang: Lang): MonsterTrait {
  const [nameDe, nameEn, textDe, textEn] = TRAITS[key];
  const text = (lang === 'de' ? textDe : textEn).replace(
    /\{(\d)(m?)\}/g,
    (_, i: string, inMeters: string) => {
      const value = args[Number(i)] ?? '';
      return inMeters ? distance(Number(value), 'de') : dice(value, lang);
    },
  );
  return { name: lang === 'de' ? nameDe : nameEn, text };
}

function traitOf(t: TraitKey | TraitRef | TraitRow, lang: Lang): MonsterTrait {
  if (typeof t === 'string') return traitFromLibrary(t, [], lang);
  if ('ref' in t) return traitFromLibrary(t.ref, t.args, lang);
  return { name: pick(t.name, lang), text: pick(t.text, lang) };
}

function traitsOf(r: SrdMonsterRow, lang: Lang): MonsterTrait[] {
  const list = (r.traits ?? []).map((t) => traitOf(t, lang));
  if (!r.conditions?.length) return list;
  const names = r.conditions.map((c) => (lang === 'de' ? CONDITION_DE[c] : c));
  const immune: MonsterTrait = {
    name: lang === 'de' ? 'Immun gegen Zustände' : 'Condition Immunities',
    text: `${names.join(', ')}.`,
  };
  return [immune, ...list];
}

/** Mittelwert eines Schadenswurfs („2d6+3“ → 10, abgerundet), mindestens 1. */
function averageDamage(expression: string): number {
  const m = /^(\d+)d(\d+)([+-]\d+)?$/.exec(expression);
  if (!m) return Number(expression);
  return Math.max(1, Math.floor((Number(m[1]) * (Number(m[2]) + 1)) / 2) + Number(m[3] ?? 0));
}

function damageText([expression, type]: NonNullable<AttackRow['damage']>, lang: Lang): string {
  const average = averageDamage(expression);
  const roll = expression.includes('d') ? ` (${dice(expression, lang)})` : '';
  return `${average}${roll} ${DAMAGE_TYPE_NAMES[lang][type]}`;
}

/** „Nahkampf, 1,5 m“, „Fernkampf, 24/96 m“, „Nahkampf oder Wurf, 1,5 m bzw. 6/18 m“. */
function reachText(a: AttackRow, lang: Lang): string {
  const de = lang === 'de';
  const unit = de ? 'm' : 'ft';
  const range = (a.range ?? []).map((ft) => (de ? metersDe(ft) : String(ft))).join('/');
  const spell = a.spell ? (de ? ' (Zauberangriff)' : ' (spell attack)') : '';
  if (a.ranged) return `${de ? 'Fernkampf' : 'Ranged'}${spell}, ${range} ${unit}`;
  const reach = distance(a.reach ?? 5, lang);
  if (!range) return `${de ? 'Nahkampf' : 'Melee'}${spell}, ${reach}`;
  return de
    ? `Nahkampf oder Wurf${spell}, ${reach} bzw. ${range} m`
    : `Melee or thrown${spell}, ${reach} or ${range} ft`;
}

const ALTERNATIVES = [
  ['twoHanded', ['beidhändig', 'two-handed']],
  ['enlarged', ['vergrößert', 'enlarged']],
  ['shillelagh', ['mit Shillelagh', 'with shillelagh']],
  ['smallForm', ['in kleinerer Gestalt', 'in Small or Medium form']],
] as const satisfies readonly (readonly [keyof AttackRow, Text2])[];

function attackText(a: AttackRow, lang: Lang): string {
  const alternatives = ALTERNATIVES.flatMap(([key, label]) =>
    a[key] ? [`, ${pick(label, lang)} ${dice(a[key], lang)}`] : [],
  ).join('');
  const plus = a.plus ? ` plus ${damageText(a.plus, lang)}` : '';
  const damage = a.damage ? `${damageText(a.damage, lang)}${alternatives}${plus}.` : '';
  const extra = a.extra ? pick(a.extra, lang) : '';
  return [`${reachText(a, lang)}.`, damage, extra].filter(Boolean).join(' ');
}

function actionOf(a: AttackRow | ActionTextRow, lang: Lang): MonsterAction {
  if ('attack' in a)
    return {
      name: lang === 'de' ? ATTACK_NAMES[a.attack] : a.attack,
      text: attackText(a, lang),
      hit: a.hit,
      // Zusatzschaden („plus 7 (2W6) Feuer“) gehört in denselben Wurf; es zählt die Schadensart davor.
      damage: [a.damage, a.plus].flatMap((d) => (d ? [d[0]] : [])).join('+'),
    };
  return {
    name: pick(a.name, lang),
    text: pick(a.text, lang),
    hit: a.hit ?? null,
    damage: a.damage ?? '',
  };
}

/** Deutscher Kompendium-Eintrag einer Zeile. */
export function monsterFromRow(r: SrdMonsterRow): CompendiumEntry {
  const monster: MonsterStats = {
    type: typeText(r, 'de'),
    alignment: ALIGNMENT_DE[r.alignment],
    ac: r.ac,
    hp: r.hp,
    hitDice: r.hitDice,
    speed: feetToMeters(r.speed),
    speedNote: speedNote(r, 'de'),
    abilities: r.abilities,
    cr: r.cr,
    bonuses: r.bonuses ?? {},
    senses: sensesText(r, 'de'),
    languages: r.languages?.[0] ?? '',
    traits: traitsOf(r, 'de'),
    actions: (r.actions ?? []).map((a) => actionOf(a, 'de')),
    portrait: r.portrait,
    ...(r.resist ? { resist: r.resist } : {}),
    ...(r.immune ? { immune: r.immune } : {}),
    ...(r.vulnerable ? { vulnerable: r.vulnerable } : {}),
  };
  return {
    id: `srd-m-${r.key}`,
    kind: 'monster',
    name: r.name[0],
    nameEn: r.name[1],
    meta: `${monster.type} · HG ${r.cr}`,
    text: r.text[0],
    roll: '',
    level: null,
    uses: null,
    monster,
    system: 'dnd5e',
    creature: null,
    assetId: null,
    source: 'srd',
  };
}

/** Englische Texte derselben Zeile. */
export function monsterEnFromRow(r: SrdMonsterRow): [string, EntryEn] {
  return [
    `srd-m-${r.key}`,
    {
      text: r.text[1],
      monster: {
        type: typeText(r, 'en'),
        alignment: r.alignment,
        senses: sensesText(r, 'en'),
        languages: r.languages?.[1] ?? '',
        speedNote: speedNote(r, 'en'),
        traits: traitsOf(r, 'en').map((t) => [t.name, t.text]),
        actions: (r.actions ?? []).map((a) => {
          const { name, text } = actionOf(a, 'en');
          return [name, text];
        }),
      },
    },
  ];
}
