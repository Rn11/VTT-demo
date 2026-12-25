import type { SheetItem } from './types';
import type { CompendiumEntry } from './compendium';
import { applyPlus, type AsiResult } from './asi';
import { SKILL_ABILITY, SKILL_KEYS, SKILL_NAMES, type SkillKey } from './chargen-data';
import type { Edition } from './edition';
import {
  FEATS,
  FEAT_KEYS,
  FEAT_NEEDS_SCORE,
  INITIATE_CANTRIPS,
  INITIATE_LISTS,
  SKILLED_COUNT,
  type FeatKey,
  type FeatPick,
  type InitiateList,
} from './feats-data-2024';
import { DND_CLASSES, type Name } from './levelup-data';
import { spellItem, spellKeyOf } from './levelup-spells';
import { abilityModifier, fieldNumber } from './sheets';
import { listedSpells } from './class-spells';
import { EPIC_SCORE_MAX, ASI_SCORE_MAX } from './subclasses';
import { bareValues } from './order-bonus';
import {
  FIGHTING_STYLES,
  STYLE_FEATS_KEY,
  STYLE_NAMES,
  styleFeats,
  takenStyles,
  type FightingStyle,
} from './fighting-style-keys';
import { styleSlots } from './fighting-styles';
import type { Character } from './types';

export * from './feats-data-2024';

/** Talente 2024 auf einen Bogen anwenden: Werte, Zauber und Text; prüft die Wahl. */

type Values = Character['values'];
type Lang = 'de' | 'en';

/** Merker im Bogen: Initiative enthält den Übungsbonus (Wachsam) und wächst mit ihm. */
export const ALERT_KEY = 'initProf';

export class FeatError extends Error {
  constructor() {
    super('levelUpFeat');
  }
}

export interface FeatSheet {
  values: Values;
  items: readonly SheetItem[];
}

export interface FeatResult extends AsiResult {
  items: SheetItem[];
}

const tr = (n: Name, lang: Lang) => n[lang === 'en' ? 1 : 0];
const norm = (s: string) => s.trim().toLocaleLowerCase();
const distinct = <T>(xs: readonly T[]) => new Set(xs).size === xs.length;

/** Steht das Talent im Merkmalstext? */
export const holdsFeat = (values: Readonly<Record<string, unknown>>, key: FeatKey): boolean =>
  String(values['features'] ?? '')
    .split('\n')
    .some((line) =>
      FEATS[key].name.some((n) => new RegExp(`(?:^|[:,] )${n}(?:$|[ ,:])`).test(line)),
    );

/** Schon gewählt? Wiederholbar: Eingeweihter, Begabt, Kampfstil. */
const hasFeat = (values: Values, key: FeatKey): boolean =>
  key !== 'magicInitiate' && key !== 'skilled' && key !== 'fightingStyle' && holdsFeat(values, key);

/** Zauberlisten, die „Eingeweihter der Magie“ noch nicht hatte (jedes Mal eine andere). */
export function initiateLists(values: Values): InitiateList[] {
  const text = String(values['features'] ?? '');
  const taken = (k: InitiateList) =>
    FEATS.magicInitiate.name.some((feat) =>
      DND_CLASSES[k].name.some((cls) => text.includes(`${feat} (${cls}: `)),
    );
  return INITIATE_LISTS.filter((k) => !taken(k));
}

/** Kampfstile, die der Bogen noch nicht hat. */
export const openStyles = (values: Values): FightingStyle[] => {
  const taken = takenStyles(values);
  return FIGHTING_STYLES.filter((s) => !taken.includes(s));
};

/** Talente, die der Bogen jetzt wählen darf; `epic` = Stufe 19. */
export function featOptions(values: Values, epic: boolean, caster: boolean): FeatKey[] {
  return FEAT_KEYS.filter((key) => {
    const f = FEATS[key];
    if (f.kind === 'epic' && !epic) return false;
    if (f.caster && !caster) return false;
    if (f.needs && !f.needs.some((a) => (fieldNumber(values[a]) ?? 10) >= FEAT_NEEDS_SCORE))
      return false;
    if (f.style && (!styleSlots({ values }).length || !openStyles(values).length)) return false;
    if (key === 'magicInitiate' && !initiateLists(values).length) return false;
    return !hasFeat(values, key);
  });
}

/** Zauber zur Wahl bei „Eingeweihter der Magie“, ohne die schon im Bogen stehenden. */
export function initiateOptions(
  edition: Edition,
  list: InitiateList,
  level: 0 | 1,
  items: readonly Pick<SheetItem, 'name'>[] = [],
  custom: readonly CompendiumEntry[] = [],
): CompendiumEntry[] {
  const have = new Set(items.map((it) => norm(it.name)));
  return listedSpells(edition, [list], custom)
    .filter((e) => e.level === level)
    .filter((e) => !have.has(norm(e.name)) && !have.has(norm(e.nameEn || e.name)));
}

/** Fertigkeiten, in denen der Bogen noch nicht geübt ist. */
export function untrainedSkills(sheet: Values, prof: number): SkillKey[] {
  const values = bareValues(sheet);
  return SKILL_KEYS.filter((s) => {
    const v = fieldNumber(values[s]);
    return v === null || v < abilityModifier(fieldNumber(values[SKILL_ABILITY[s]]) ?? 10) + prof;
  });
}

/** Zauber, der immer bereit ist und `uses`-mal je langer Rast keinen Platz kostet. */
export const freeSpell = (e: CompendiumEntry, lang: Lang, uses: number): SheetItem => ({
  ...spellItem(e, lang),
  prepared: true,
  alwaysPrepared: true,
  uses,
  usesMax: uses,
});

function initiate(
  edition: Edition,
  sheet: FeatSheet,
  p: FeatPick,
  lang: Lang,
  custom: readonly CompendiumEntry[] | undefined,
): SheetItem[] {
  if (!p.list || !initiateLists(sheet.values).includes(p.list)) throw new FeatError();
  if (!p.spell || p.cantrips?.length !== INITIATE_CANTRIPS || !distinct(p.cantrips))
    throw new FeatError();
  const find = (key: string, level: 0 | 1) => {
    const e = initiateOptions(edition, p.list!, level, sheet.items, custom).find(
      (o) => spellKeyOf(o) === key,
    );
    if (!e) throw new FeatError();
    return e;
  };
  return [
    ...p.cantrips.map((k) => spellItem(find(k, 0), lang)),
    freeSpell(find(p.spell, 1), lang, 1),
  ];
}

function skilled(values: Values, p: FeatPick, prof: number): Values {
  const picked = p.skills ?? [];
  const open = untrainedSkills(values, prof);
  if (
    picked.length !== SKILLED_COUNT ||
    !distinct(picked) ||
    !picked.every((s) => open.includes(s))
  )
    throw new FeatError();
  return Object.fromEntries(
    picked.map((s) => [s, abilityModifier(fieldNumber(values[SKILL_ABILITY[s]]) ?? 10) + prof]),
  );
}

function styleValues(values: Values, p: FeatPick): Values {
  if (!p.style || !openStyles(values).includes(p.style)) throw new FeatError();
  return { [STYLE_FEATS_KEY]: [...styleFeats(values), p.style].join(',') };
}

function alertValues(values: Values, prof: number): Values {
  const init = fieldNumber(values['init']) ?? abilityModifier(fieldNumber(values['dex']) ?? 10);
  return { init: init + prof, [ALERT_KEY]: true };
}

/** Zusatz im Merkmalstext: gewählte Liste, Fertigkeiten oder Attribut. */
function detailOf(p: FeatPick, items: readonly SheetItem[], raised: string, lang: Lang): string {
  if (raised) return ` (${raised})`;
  if (p.pick === 'magicInitiate' && p.list)
    return ` (${tr(DND_CLASSES[p.list].name, lang)}: ${items.map((it) => it.name).join(', ')})`;
  if (p.pick === 'fightingStyle' && p.style) return ` (${tr(STYLE_NAMES[p.style], lang)})`;
  if (p.pick === 'skilled')
    return ` (${(p.skills ?? []).map((s) => tr(SKILL_NAMES[s], lang)).join(', ')})`;
  return '';
}

/**
 * Talent anwenden. `oldLevel` = Stufe vor dem Aufstieg (rückwirkende TP durch KO), `epic` = Stufe 19
 * der Klasse. Wirft `FeatError` bei ungültiger Wahl, `AsiCapError` über dem Höchstwert.
 */
export function applyFeat(
  edition: Edition,
  sheet: FeatSheet,
  p: FeatPick,
  at: {
    oldLevel: number;
    prof: number;
    epic: boolean;
    caster: boolean;
    /** Eigene Einträge des Abenteuers (Eingeweihter der Magie). */
    custom?: readonly CompendiumEntry[];
  },
  lang: Lang,
): FeatResult {
  const feat = FEATS[p.pick];
  if (!featOptions(sheet.values, at.epic, at.caster).includes(p.pick)) throw new FeatError();
  if (feat.abilities ? !p.ability || !feat.abilities.includes(p.ability) : p.ability)
    throw new FeatError();
  const cap = feat.kind === 'epic' ? EPIC_SCORE_MAX : ASI_SCORE_MAX;
  const raised = p.ability
    ? applyPlus(sheet.values, [p.ability], at.oldLevel, at.prof, lang, cap)
    : { values: {}, abilities: [], hpRetro: 0, text: '' };
  const items = p.pick === 'magicInitiate' ? initiate(edition, sheet, p, lang, at.custom) : [];
  const own =
    p.pick === 'alert'
      ? alertValues(sheet.values, at.prof)
      : p.pick === 'skilled'
        ? skilled(sheet.values, p, at.prof)
        : p.pick === 'fightingStyle'
          ? styleValues(sheet.values, p)
          : {};
  return {
    values: { ...raised.values, ...own },
    abilities: raised.abilities,
    hpRetro: raised.hpRetro,
    text: `${tr(feat.name, lang)}${detailOf(p, items, raised.text, lang)}`,
    items,
  };
}
