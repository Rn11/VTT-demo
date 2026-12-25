import {
  LevelUpError,
  castKey,
  fieldNumber,
  isSwappable,
  localizeError,
  parseClasses,
  planLevelUp,
  profBonus,
  rulesOf,
  spellKeyOf,
  withPickedSkills,
  type Character,
  type ClassPart,
  type CompendiumEntry,
  type Edition,
  type GainOffer,
  type LevelChoice,
  type LevelUpChoice,
  type LevelUpPlan,
  type Rulebook,
  type SpellSwap,
} from '@vtt/shared';
import { lang } from '../i18n';
import {
  asiValue,
  defaultPick,
  defaultSub,
  subStands,
  subValue,
  type AsiPick,
  type FeatContext,
  type SubPick,
} from './LevelUpChoices';
import { gainOpen, gainSpells, gainValue, type GainDraft } from './LevelUpGains';

/** Entscheidungen eines Aufstiegs: im Bogen (LevelUpPanel) und beim höheren Einstieg gleich. */

/** Was Aufstieg und Vorschau vom Bogen brauchen. */
export type LevelSheet = Pick<Character, 'id' | 'templateId' | 'values' | 'items'>;

export interface LevelDraft {
  /** Gewählte Klasse; null = wie bisher. */
  cls: string | null;
  die: number | null;
  sub: SubPick | null;
  asi: AsiPick | null;
  spells: string[];
  swap: SpellSwap;
  gains: GainDraft;
}

export const NO_SWAP: SpellSwap = { out: '', in: '' };
export const EMPTY_LEVEL: LevelDraft = {
  cls: null,
  die: null,
  sub: null,
  asi: null,
  spells: [],
  swap: NO_SWAP,
  gains: {},
};

/** Schlüssel eines Abschnitts im Regelbuch; null = unbekannte Klasse. */
export const refOf = (p: ClassPart): string | null => p.own?.ref ?? p.key;

export const classParts = (c: LevelSheet, book: Rulebook): ClassPart[] =>
  parseClasses(String(c.values['class'] ?? ''), book);

function tryPlan(
  c: LevelSheet,
  choice: LevelUpChoice,
  edition: Edition,
  book: Rulebook,
): LevelUpPlan | string {
  try {
    return planLevelUp(c, choice, lang, edition, book);
  } catch (err) {
    if (err instanceof LevelUpError) return localizeError({ code: err.code }, lang);
    throw err;
  }
}

/** Entwurf, bereinigt um alles, was die Stufe nicht (mehr) anbietet, samt Plan. */
export interface LevelView {
  cls: string;
  /** Plan ohne Wahl: was die Stufe anbietet; null = geht nicht (Grund in `plan`). */
  base: LevelUpPlan | null;
  subMode: SubPick;
  feats: FeatContext | null;
  asiMode: AsiPick;
  offer: GainOffer | null;
  /** Für die Klasse oder ein Talent gewählte Zauber. */
  classSpells: string[];
  spellOptions: CompendiumEntry[];
  spells: string[];
  choice: LevelChoice;
  plan: LevelUpPlan | string;
  /** Angefangen, aber nicht fertig: nicht still verlieren. */
  featOpen: boolean;
  gainsOpen: boolean;
}

/** `fallback` = Klasse, solange keine gewählt ist (Vorgabe: die erste im Bogen). */
export function viewLevel(
  c: LevelSheet,
  d: LevelDraft,
  edition: Edition,
  book: Rulebook,
  fallback?: string,
): LevelView {
  const parts = classParts(c, book);
  const firstKey = fallback ?? parts.map(refOf).find(Boolean) ?? '';
  // Eine inzwischen gelöschte eigene Klasse zählt als nicht gewählt.
  const cls = d.cls !== null && Object.hasOwn(book.classes, d.cls) ? d.cls : firstKey;
  const first = { ...(cls ? { cls } : {}), ...(d.die ? { die: d.die } : {}) };
  // Eine Ordnung (Thaumaturg, Magier) bringt einen Zaubertrick mehr: gehört schon zur ersten Planung.
  const { option } = d.gains;
  const chosenBase = option ? { ...first, gains: { option } } : first;
  // Erst ohne Wahl planen (Klasse, Unterklassenstufe), dann mit Unterklasse und ASI.
  const bare = tryPlan(c, chosenBase, edition, book);
  const base = typeof bare === 'object' ? bare : null;
  // Standard: SRD- bzw. erste eigene Unterklasse auf ihrer Stufe, sonst (verspätet) „Später“.
  const subMode: SubPick =
    (d.sub && subStands(book, base?.cls ?? null, d.sub) ? d.sub : null) ??
    (base?.cls && base.classLevel === base.subLevel
      ? defaultSub(book, base.cls)
      : { mode: 'later' });
  const sub = base?.subPick ? subValue(edition, subMode, base.cls) : undefined;
  const swapIn = d.swap.in ? [d.swap.in] : [];
  const feats: FeatContext | null =
    base && rulesOf(edition).featList
      ? {
          edition,
          boon: base.boonPick,
          caster: Boolean(base.cls?.cast) || parts.some((p) => castKey(p) !== null),
          prof: base.prof?.to ?? fieldNumber(c.values['prof']) ?? profBonus(base.to),
          values: { ...c.values, ...base.values },
          taken: [...d.spells, ...swapIn],
        }
      : null;
  const asiMode = d.asi ?? defaultPick(c, feats, book);
  const asi = base?.asiPick ? asiValue(asiMode) : undefined;
  const byFeat =
    asiMode.mode === 'list' ? [...(asiMode.pick.cantrips ?? []), asiMode.pick.spell ?? ''] : [];
  // Was die Klassenmerkmale anbieten, hängt an der Unterklasse (Barde des Wissens) und am Talent.
  const withSub = { ...chosenBase, ...(sub ? { sub } : {}) };
  const planned = [...(asi ? [{ ...withSub, asi }] : []), withSub]
    .map((choice) => (base ? tryPlan(c, choice, edition, book) : null))
    .find((p): p is LevelUpPlan => typeof p === 'object' && p !== null);
  const offer = planned ? withPickedSkills(planned.offer, d.gains.skills) : null;
  const classSpells = [...d.spells, ...swapIn, ...byFeat];
  const gains = offer ? gainValue(offer, d.gains, classSpells) : undefined;
  // Gewählte Zauber, die nicht mehr angeboten werden (Bogen geändert), fallen still heraus.
  // Zauber des Talents stehen für die Klasse nicht noch einmal zur Wahl.
  const spellOptions = (base?.spellOptions ?? []).filter(
    (e) => ![...byFeat, ...gainSpells(gains)].includes(spellKeyOf(e)),
  );
  const spells = d.spells.filter((k) => spellOptions.some((e) => spellKeyOf(e) === k));
  const known = c.items.some((it) => isSwappable(it) && it.name === d.swap.out);
  const swap =
    base?.swapPick && known && d.swap.in && !spells.includes(d.swap.in) ? d.swap : undefined;
  const choice: LevelUpChoice = {
    ...first,
    ...(sub ? { sub } : {}),
    ...(asi ? { asi } : {}),
    ...(spells.length ? { spells } : {}),
    ...(swap ? { swap } : {}),
    ...(gains ? { gains } : {}),
  };
  const { die: _die, ...rest } = choice;
  return {
    ...{ cls, base, subMode, feats, asiMode, offer, classSpells, spellOptions, spells },
    choice: rest as LevelChoice,
    plan:
      base && (sub || asi || spells.length || swap || gains)
        ? tryPlan(c, choice, edition, book)
        : bare,
    featOpen: Boolean(base?.asiPick) && asiMode.mode === 'list' && !asi,
    gainsOpen: offer !== null && gainOpen(offer, d.gains, gains),
  };
}

/** Darf die Stufe so gespeichert werden? */
export const levelReady = (v: LevelView): boolean =>
  typeof v.plan === 'object' && !v.featOpen && !v.gainsOpen;

/** Bleibt auf der Stufe etwas liegen, das sie anbietet (Zauber, Fertigkeiten, Unterklasse …)? */
export function levelUnused(v: LevelView): boolean {
  const { base, offer, choice } = v;
  if (!base) return false;
  const count = (leveled: boolean) => {
    const keys = v.spellOptions.filter((e) => (e.level ?? 0) > 0 === leveled).map(spellKeyOf);
    const max = (leveled ? base.spellPick?.spells : base.spellPick?.cantrips) ?? 0;
    return v.spells.filter((k) => keys.includes(k)).length < Math.min(max, keys.length);
  };
  const short = (o: { count: number; options: readonly unknown[] } | null, n = 0) =>
    o !== null && n < Math.min(o.count, o.options.length);
  const g = choice.gains;
  return (
    count(true) ||
    count(false) ||
    (base.subPick && !choice.sub) ||
    (base.asiPick && !choice.asi) ||
    short(offer?.skills ?? null, g?.skills?.length) ||
    short(offer?.expertise ?? null, g?.expertise?.length) ||
    short(offer?.discovery ?? null, g?.discoveries?.length) ||
    Boolean(offer?.style && !g?.style && !g?.styleCantrips) ||
    Boolean(offer?.option && !g?.option)
  );
}
