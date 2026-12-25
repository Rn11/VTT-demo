import {
  BUILD_LEVEL_MAX,
  BUILD_NAME_MAX,
  NO_BONUS,
  blankFeature,
  type BuildFeature,
  type BuildKind,
  type BuildOf,
} from './builds';
import { BACKGROUNDS_2024, CHARGEN_CLASSES_2024 } from './chargen-2024-data';
import {
  ANCESTRIES,
  ANCESTRY_KEYS,
  BACKGROUNDS,
  CHARGEN_CLASSES,
  GEAR,
  SPECIES,
  type ClassFeature,
  type GearRow,
} from './chargen-data';
import { levelFeatureItems } from './class-features';
import { levelCasterItems } from './caster-features';
import { srdEntry } from './compendium-i18n';
import { alwaysPreparedKeys } from './domain-spells';
import { SHEET_EDITION_KEY, type Edition } from './edition';
import { DND_CLASSES, DND_CLASS_KEYS, type DndClassKey, type Name } from './levelup-data';
import { classRows, subclassData } from './levelup-data-2024';
import { ruleBaseName, ruleByName } from './own-rules';
import { refreshesOnShortRest, SHORT_REST_ONE } from './rest';
import {
  BREATH_NAME,
  SPECIES_2024,
  breathDice,
  type Lineage,
  type Species2024,
} from './species-2024';
import type { SheetItem } from './types';

/**
 * Vorlagen für eigenes Material (#233): SRD-Eintrag als `build`. Gezählte Merkmale der Klassen
 * kommen aus denselben Regeln wie beim Aufstieg, indem er hier Stufe für Stufe nachgespielt wird.
 */

type Lang = 'de' | 'en';
export interface BuildSource {
  key: string;
  name: string;
}

const tr = (n: Name, lang: Lang) => n[lang === 'en' ? 1 : 0];
const cut = (s: string) => s.slice(0, BUILD_NAME_MAX).trim();
const feature = (level: number, name: string, rest: Partial<BuildFeature> = {}): BuildFeature => ({
  ...blankFeature(level),
  ...rest,
  name: cut(name),
});
const same = (a: string, b: string) =>
  ruleBaseName(a).toLocaleLowerCase() === ruleBaseName(b).toLocaleLowerCase();

const gearName = (key: string, edition: Edition, lang: Lang): string => {
  const e = srdEntry('i', key, edition);
  if (e) return lang === 'en' ? e.nameEn || e.name : e.name;
  const plain = GEAR[key];
  return plain ? tr(plain, lang) : key;
};
const gearRows = (rows: readonly GearRow[], edition: Edition, lang: Lang) =>
  rows.map(([key, qty]) => ({ name: gearName(key, edition, lang), qty }));

const spellNames = (keys: readonly string[], edition: Edition, lang: Lang): string[] =>
  keys.flatMap((k) => {
    const e = srdEntry('s', k, edition);
    return e ? [lang === 'en' ? e.nameEn || e.name : e.name] : [];
  });

// ---- Klasse ----

/** Merkmal mit Nutzungen oder Würfel in die Liste: ergänzt den gleichnamigen Eintrag der Stufe. */
function merge(list: readonly BuildFeature[], f: BuildFeature): BuildFeature[] {
  const i = list.findIndex((x) => x.level === f.level && same(x.name, f.name));
  if (i < 0) return [...list, { ...f, name: ruleBaseName(f.name) }];
  return list.map((x, k) => (k === i ? { ...f, name: x.name } : x));
}

const refreshOf = (it: SheetItem, edition: Edition): BuildFeature['refresh'] => {
  if (edition === '2024' && SHORT_REST_ONE.test(it.name)) return 'shortOne';
  return refreshesOnShortRest(it) ? 'short' : 'long';
};

/** Zusatz in Klammern („Bonusaktion, +2 Schaden“) wird zum Text. */
const detail = (s: string) => /\(([^)]*)\)/.exec(s)?.[1] ?? '';

const counted = (level: number, it: SheetItem, edition: Edition): BuildFeature =>
  feature(level, it.name, {
    text: detail(it.name),
    ...{ roll: it.roll, uses: it.usesMax || null, refresh: refreshOf(it, edition) },
  });

const startItem = (f: ClassFeature, lang: Lang): SheetItem => ({
  ...{ kind: 'ability', name: tr(f.name, lang), qty: 1, note: '', roll: f.roll ?? '' },
  ...{ uses: 1, usesMax: typeof f.uses === 'number' ? f.uses : f.uses ? 1 : null },
});

/** Würfel und Nutzungen der ersten Stufe. */
function startFeatures(key: DndClassKey, edition: Edition, lang: Lang): BuildFeature[] {
  const { features = [] } = (edition === '2024' ? CHARGEN_CLASSES_2024 : CHARGEN_CLASSES)[key];
  return features
    .filter((f) => f.roll || f.uses)
    .map((f) => ({
      ...counted(1, startItem(f, lang), edition),
      ...(typeof f.uses === 'object' ? { uses: f.uses.ability } : {}),
    }));
}

/** Zähler, die der Aufstieg auf jeder Stufe anlegt oder ändert. */
function countedFeatures(key: DndClassKey, edition: Edition, lang: Lang): BuildFeature[] {
  const sheet = (level: number, items: readonly SheetItem[]) => ({
    templateId: 'dnd5e' as const,
    values: {
      class: level ? `${DND_CLASSES[key].name[0]} ${level}` : '',
      [SHEET_EDITION_KEY]: edition,
    },
    items: [...items],
  });
  const start = startFeatures(key, edition, lang);
  let items: SheetItem[] = start.map((f) => ({
    ...{ kind: 'ability', name: f.name, qty: 1, note: '', roll: f.roll },
    ...{ uses: 1, usesMax: typeof f.uses === 'number' ? f.uses : null },
  }));
  let out = start;
  for (let level = 1; level <= BUILD_LEVEL_MAX; level++) {
    const [before, after] = [sheet(level - 1, items), sheet(level, items)];
    const next = levelCasterItems(
      levelFeatureItems(items, before, after, lang),
      ...([before, after, lang] as const),
    );
    const changed = next.filter(
      (it) =>
        it.usesMax !== null &&
        !items.some((o) => o.name === it.name && o.usesMax === it.usesMax && o.roll === it.roll),
    );
    out = changed.reduce((list, it) => merge(list, counted(level, it, edition)), out);
    items = next;
  }
  return out;
}

/** Zauber, die auf genau dieser Stufe immer vorbereitet dazukommen. */
const newSpells = (edition: Edition, key: DndClassKey, level: number, sub: boolean): string[] => {
  const at = (l: number, srd: boolean) => alwaysPreparedKeys(edition, key, l, srd);
  const old = new Set([...at(level - 1, sub), ...(sub ? at(level, false) : [])]);
  return at(level, sub).filter((k) => !old.has(k));
};

function withSpells(
  features: readonly BuildFeature[],
  key: DndClassKey,
  edition: Edition,
  lang: Lang,
  sub: boolean,
): BuildFeature[] {
  const label = lang === 'en' ? 'Always prepared spells' : 'Immer vorbereitete Zauber';
  const rows = Array.from({ length: BUILD_LEVEL_MAX }, (_, i) => i + 1).flatMap((level) => {
    const spells = spellNames(newSpells(edition, key, level, sub), edition, lang);
    return spells.length ? [feature(level, label, { spells })] : [];
  });
  return [...features, ...rows];
}

/** Regel fest eintragen: So überlebt sie einen neuen Namen. */
const withRule =
  (key: DndClassKey) =>
  (f: BuildFeature): BuildFeature => {
    const rule = ruleByName(f.name, key);
    return rule ? { ...f, rule } : f;
  };

const byLevel = (features: readonly BuildFeature[]): BuildFeature[] =>
  [...features].sort((a, b) => a.level - b.level);

function copyClass(key: DndClassKey, edition: Edition, lang: Lang): BuildOf<'class'> {
  const cls = DND_CLASSES[key];
  const create = CHARGEN_CLASSES[key];
  const now = edition === '2024' ? CHARGEN_CLASSES_2024[key] : create;
  const rows = classRows(edition, key);
  const at = (kinds: readonly unknown[]) =>
    rows.features.filter(([, what]) => kinds.includes(what)).map(([level]) => level);
  const named = rows.features.flatMap(([level, what]) =>
    typeof what === 'string' ? [] : [feature(level, tr(what, lang))],
  );
  const features = countedFeatures(key, edition, lang).reduce(merge, named);
  return {
    ...{ type: 'class', die: cls.die === 4 ? 6 : cls.die, saves: [...create.saves] },
    ...{ skillCount: create.skillCount, skills: now.skills ? [...now.skills] : null },
    ...{ expertise: create.expertise ?? 0, profs: tr(now.profs, lang), gear: key },
    cast:
      cls.caster === 'none'
        ? null
        : { like: key, list: key, ability: CHARGEN_CLASSES_2024[key].spellAbility ?? 'wis' },
    subName: tr(rows.sub, lang),
    ...{ subLevels: [...new Set(at(['sub']))], asi: [...new Set(at(['asi', 'boon']))] },
    features: byLevel(withSpells(features, key, edition, lang, false)).map(withRule(key)),
  };
}

function copySubclass(key: DndClassKey, edition: Edition, lang: Lang): BuildOf<'subclass'> {
  const rows = subclassData(edition, key).features.map(([level, n]) => feature(level, tr(n, lang)));
  return {
    type: 'subclass',
    cls: key,
    features: byLevel(withSpells(rows, key, edition, lang, true)).map(withRule(key)),
  };
}

// ---- Volk ----

const BREATH_LEVELS = [1, 5, 11, 17];
const BREATH_2014 = [
  [1, 2],
  [6, 3],
  [11, 4],
  [16, 5],
] as const;

/** Odem: in der Kopie Text statt fester Zahlen, der SG hängt am Bogen. */
function breathFeatures(edition: Edition, type: string, lang: Lang): BuildFeature[] {
  const text =
    lang === 'en'
      ? `${type}. Dexterity or Constitution save, DC 8 + CON modifier + proficiency bonus, half on a success.`
      : `${type}. Rettungswurf Geschicklichkeit oder Konstitution, SG 8 + KO-Modifikator + Übungsbonus, bei Erfolg die Hälfte.`;
  const name = tr(BREATH_NAME, lang);
  return edition === '2024'
    ? BREATH_LEVELS.map((l) => feature(l, name, { text, roll: breathDice(l), uses: 'prof' }))
    : BREATH_2014.map(([l, n]) =>
        feature(l, name, { text, roll: `${n}d6`, uses: 1, refresh: 'short' }),
      );
}

function copySpecies2014(
  key: keyof typeof SPECIES,
  ancestry: keyof typeof ANCESTRIES | null,
  lang: Lang,
): BuildOf<'species'> {
  const s = SPECIES[key];
  const dragon = ancestry ? ANCESTRIES[ancestry] : null;
  const cantrip = s.cantrip ? spellNames([s.cantrip], '2014', lang) : [];
  const traits = s.traits
    .filter((n) => !dragon || !same(tr(n, lang), tr(BREATH_NAME, lang)))
    .map((n) => feature(1, tr(n, lang)));
  return {
    ...{ type: 'species', speed: s.speed, darkvision: s.darkvision },
    ...{ resist: s.resist ?? dragon?.type ?? null, hpPerLevel: s.hpPerLevel ?? 0 },
    ...{ bonus: { ...NO_BONUS, ...s.bonus }, freeBonus: s.freeBonus ?? 0 },
    ...{ skills: [...(s.skills ?? [])], freeSkills: s.freeSkills ?? 0, originFeat: false },
    languages: tr(s.languages, lang),
    features: [
      ...traits,
      ...(cantrip.length
        ? [
            feature(1, lang === 'en' ? 'Innate cantrip' : 'Angeborener Zaubertrick', {
              spells: cantrip,
            }),
          ]
        : []),
      ...(dragon ? breathFeatures('2014', tr(dragon.name, lang), lang) : []),
    ],
  };
}

/** Zauber der Abstammung: Trick ab Stufe 1, weitere mit freiem Einsatz. */
function lineageFeatures(l: Lineage, lang: Lang): BuildFeature[] {
  const cantrips = spellNames(l.cantrips ?? [], '2024', lang);
  const free = lang === 'en' ? 'Cast it without a spell slot.' : 'Ohne Zauberplatz wirken.';
  return [
    ...(cantrips.length ? [feature(1, tr(l.name, lang), { spells: cantrips })] : []),
    ...(l.spells ?? []).flatMap(([level, key]) =>
      spellNames([key], '2024', lang).map((name) =>
        feature(level, `${tr(l.name, lang)}: ${name}`, {
          ...{ text: free, uses: l.spellsPerProf ? ('prof' as const) : 1, spells: [name] },
        }),
      ),
    ),
  ];
}

function copySpecies2024(s: Species2024, l: Lineage | null, lang: Lang): BuildOf<'species'> {
  const dragon = s === SPECIES_2024.dragonborn && l;
  const own = [...(s.features ?? []), ...(l?.feature ? [l.feature] : [])].map((f) =>
    feature(f.level ?? 1, tr(f.name, lang), {
      ...{ text: tr(f.note, lang), uses: f.uses, roll: f.roll ?? '' },
    }),
  );
  const breath = tr(BREATH_NAME, lang);
  const traits = s.traits
    .map((n) => feature(1, tr(n, lang)))
    .filter((t) => !own.some((f) => same(f.name, t.name)) && !(dragon && same(t.name, breath)));
  return {
    ...{ type: 'species', speed: l?.speed ?? s.speed, darkvision: l?.darkvision ?? s.darkvision },
    ...{ resist: l?.resist ?? s.resist ?? null, hpPerLevel: s.hpPerLevel ?? 0 },
    ...{
      bonus: { ...NO_BONUS },
      freeBonus: 0,
      skills: [],
      freeSkills: s.skill === undefined ? 0 : 1,
    },
    ...{ originFeat: s.originFeat ?? false, languages: lang === 'en' ? 'Common' : 'Gemeinsprache' },
    features: byLevel([
      ...traits,
      ...own,
      ...(l ? lineageFeatures(l, lang) : []),
      ...(dragon ? breathFeatures('2024', tr(dragon.name, lang), lang) : []),
    ]),
  };
}

// ---- Hintergrund ----

function copyBackground(key: string, edition: Edition, lang: Lang): BuildOf<'background'> | null {
  const old = Object.hasOwn(BACKGROUNDS, key) ? BACKGROUNDS[key as keyof typeof BACKGROUNDS] : null;
  const now = Object.hasOwn(BACKGROUNDS_2024, key)
    ? BACKGROUNDS_2024[key as keyof typeof BACKGROUNDS_2024]
    : null;
  const bg = edition === '2024' ? now : old;
  if (!bg) return null;
  return {
    ...{ type: 'background', skills: [...bg.skills], freeSkills: bg.freeSkills, gold: bg.gold },
    languages: edition === '2014' && old?.languages ? tr(old.languages, lang) : '',
    tool: edition === '2024' && now?.tool ? tr(now.tool, lang) : '',
    items: gearRows(bg.items, edition, lang),
    abilities: now ? [...now.abilities] : ['str', 'dex', 'con', 'int', 'wis', 'cha'],
    ...{ feat: now?.feat ?? null, list: now?.list ?? null },
    features: edition === '2014' && old?.feature ? [feature(1, tr(old.feature, lang))] : [],
  };
}

// ---- Auswahl ----

interface Source {
  key: string;
  name: Name;
  copy: (lang: Lang) => BuildOf<BuildKind> | null;
}

const withLineage = (name: Name, more: Name): Name => [
  `${name[0]} (${more[0]})`,
  `${name[1]} (${more[1]})`,
];

const species2014 = (): Source[] =>
  (Object.keys(SPECIES) as (keyof typeof SPECIES)[]).flatMap((key): Source[] => {
    const { name, ancestry } = SPECIES[key];
    if (!ancestry) return [{ key, name, copy: (lang) => copySpecies2014(key, null, lang) }];
    return ANCESTRY_KEYS.map((a) => ({
      ...{ key: `${key}/${a}`, name: withLineage(name, ANCESTRIES[a].name) },
      copy: (lang) => copySpecies2014(key, a, lang),
    }));
  });

const species2024 = (): Source[] =>
  Object.entries(SPECIES_2024).flatMap(([key, s]): Source[] => {
    const lineages = Object.entries(s.lineages ?? {});
    if (!lineages.length)
      return [{ key, name: s.name, copy: (lang) => copySpecies2024(s, null, lang) }];
    return lineages.map(([id, l]) => ({
      ...{ key: `${key}/${id}`, name: withLineage(s.name, l.name) },
      copy: (lang) => copySpecies2024(s, l, lang),
    }));
  });

function sources(kind: BuildKind, edition: Edition): Source[] {
  switch (kind) {
    case 'class':
      return DND_CLASS_KEYS.map((key) => ({
        ...{ key, name: DND_CLASSES[key].name, copy: (lang) => copyClass(key, edition, lang) },
      }));
    case 'subclass':
      return DND_CLASS_KEYS.map((key) => ({
        ...{ key, name: withLineage(DND_CLASSES[key].name, subclassData(edition, key).name) },
        copy: (lang) => copySubclass(key, edition, lang),
      }));
    case 'species':
      return edition === '2024' ? species2024() : species2014();
    case 'background':
      return Object.entries(edition === '2024' ? BACKGROUNDS_2024 : BACKGROUNDS).map(
        ([key, { name }]) => ({ key, name, copy: (lang) => copyBackground(key, edition, lang) }),
      );
  }
}

/** SRD-Einträge, von denen sich eine Kopie anlegen lässt. */
export const buildSources = (kind: BuildKind, edition: Edition, lang: Lang): BuildSource[] =>
  sources(kind, edition).map(({ key, name }) => ({ key, name: tr(name, lang) }));

/** Kopie eines SRD-Eintrags; null = unbekannter Schlüssel. */
export const buildCopy = (
  kind: BuildKind,
  key: string,
  edition: Edition,
  lang: Lang,
): BuildOf<BuildKind> | null =>
  sources(kind, edition)
    .find((s) => s.key === key)
    ?.copy(lang) ?? null;
