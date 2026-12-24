import type { CompendiumEntry } from './compendium';
import { srdKeyOf } from './compendium-edition';
import type { EntryEn } from './compendium-i18n';
import { mentionsConcentration } from './concentration';
import { itemSpellOf } from './item-spell-of';
import { SRD_ENTRIES, srdItem, srdSpell } from './srd';
import { SRD_EN } from './srd-en';
import { itemMeta, type SpellRow } from './srd-items';
import { ITEM_KEYS_2024, ITEM_ROWS_2024, WEAPONS_2024 } from './srd-items-2024';
import { MONSTER_ROWS_2024, monster2024 } from './srd-monsters-2024';
import { SPELL_SCHOOLS, spellMetaEn } from './srd-spells';
import { NEW_SPELLS, SPELLS_ONLY_2014, SPELL_PATCHES, type SrdSpellPatch } from './srd-spells-2024';

/**
 * Einträge nur für den Regelstand 2024 (SRD 5.2.1, CC BY 4.0; Nennung siehe srd.ts): geänderte und
 * neue Zauber, Waffen und magische Gegenstände, dazu alle Monster. Zauber und Gegenstände, die hier
 * fehlen, gelten aus dem SRD 5.1 weiter; seine Monster gelten nur 2014.
 */

type Built = readonly [entry: CompendiumEntry, en: EntryEn];

const BASE = new Map(SRD_ENTRIES.map((e) => [e.id, e]));

/** Eintrag des SRD 5.1 samt englischem Text. */
function base(id: string): { e: CompendiumEntry; en: EntryEn } {
  const e = BASE.get(id);
  const en = SRD_EN.get(id);
  if (!e || !en) throw new Error(`SRD-Eintrag fehlt: ${id}`);
  return { e, en };
}

/** Kurzinfo „Grad · Schule · Angaben“ mit neuer Schule bzw. neuen Angaben. */
function patchedMeta(meta: string, p: SrdSpellPatch, lang: 0 | 1): string {
  const [grade = '', school = '', ...info] = meta.split(' · ');
  const shown = p.school ? SPELL_SCHOOLS[p.school][lang] : school;
  return [grade, shown, p.info?.[lang] ?? info.join(' · ')].join(' · ');
}

function patchedSpell(p: SrdSpellPatch): Built {
  const { e, en } = base(`srd-s-${p.key}`);
  const { scale: oldScale, concentration: _, ...rest } = e;
  const meta = patchedMeta(e.meta, p, 0);
  const scale = p.scale ?? oldScale;
  return [
    {
      ...rest,
      id: `srd24-s-${p.key}`,
      edition: '2024',
      meta,
      text: p.text?.[0] ?? e.text,
      roll: p.roll ?? e.roll,
      ...(scale ? { scale } : {}),
      ...(mentionsConcentration(meta) ? { concentration: true } : {}),
    },
    { meta: patchedMeta(en.meta ?? '', p, 1), text: p.text?.[1] ?? en.text },
  ];
}

const SPELLS: readonly Built[] = [
  ...SPELL_PATCHES.map(patchedSpell),
  ...NEW_SPELLS.map((r): Built => {
    const e = srdSpell(
      ...([r.key, r.name, r.nameEn, r.level, r.school, r.info[0]] as const),
      ...([r.roll ?? '', r.text[0], r.scale] as const),
    );
    return [
      { ...e, id: `srd24-s-${r.key}`, edition: '2024' },
      { meta: spellMetaEn(r), text: r.text[1] },
    ];
  }),
];

const SPELL_BY_KEY = new Map(SPELLS.map(([e]) => [srdKeyOf(e.id), e]));
/** Zauber in der Fassung, die 2024 gilt. */
const spellNow = (key: string): CompendiumEntry => SPELL_BY_KEY.get(key) ?? base(`srd-s-${key}`).e;

const staffSpells = (rows: readonly SpellRow[], dc: number | undefined) =>
  rows.map(([key, cost, at, upTo]) => itemSpellOf(spellNow(key), { cost, at, upTo, dc }));

const ITEMS: readonly Built[] = [
  ...ITEM_ROWS_2024.map((r): Built => {
    const e = srdItem(
      ...([r.key, r.name, r.nameEn, itemMeta(r, 0)] as const),
      ...([r.roll ?? '', r.text[0], r.uses ?? null] as const),
    );
    return [
      {
        ...e,
        id: `srd24-i-${r.key}`,
        edition: '2024',
        ...(r.spells ? { spells: staffSpells(r.spells, r.spellDc) } : {}),
      },
      { meta: itemMeta(r, 1), text: r.text[1] },
    ];
  }),
  ...WEAPONS_2024.map((r): Built => {
    const e = srdItem(r.key, r.name, r.nameEn, r.meta[0], r.roll, r.text[0]);
    return [
      { ...e, id: `srd24-i-${r.key}`, edition: '2024' },
      { meta: r.meta[1], text: r.text[1] },
    ];
  }),
];

const spellKey = (id: string | undefined) => srdKeyOf(id ?? '');

/** Unveränderte Stäbe, deren Zauber 2024 anders lauten: dieselbe Zeile mit den neuen Zaubern. */
const STAVES: readonly Built[] = SRD_ENTRIES.flatMap((e): Built[] => {
  const key = srdKeyOf(e.id);
  if (!e.spells?.some((s) => SPELLS_ONLY_2014.has(spellKey(s.id))) || ITEM_KEYS_2024.has(key))
    return [];
  const spells = e.spells.map((s) =>
    itemSpellOf(spellNow(spellKey(s.id)), { cost: s.cost, at: s.at, upTo: s.upTo, dc: s.dc }),
  );
  return [[{ ...e, id: `srd24-i-${key}`, edition: '2024', spells }, base(e.id).en]];
});

/** Früherer Name am selben Schlüssel („Schläger“ → „Zäher“), damit die Suche ihn noch findet. */
function formerNames(e: CompendiumEntry): string[] {
  const old = BASE.get(`srd-m-${srdKeyOf(e.id)}`);
  const now = [e.name, e.nameEn].map((n) => n.toLowerCase());
  return old ? [old.name, old.nameEn].filter((n) => !now.includes(n.toLowerCase())) : [];
}

const MONSTERS: readonly Built[] = MONSTER_ROWS_2024.map((r): Built => {
  const [e, en] = monster2024(r);
  const aliases = [...(r.aliases ?? []), ...formerNames(e)];
  return [aliases.length ? { ...e, aliases } : e, en];
});

const ALL = [...ITEMS, ...STAVES, ...SPELLS, ...MONSTERS];

const REPLACED: ReadonlySet<string> = new Set([
  ...[...SPELLS_ONLY_2014].map((k) => `srd-s-${k}`),
  ...[...ITEMS, ...STAVES].map(([e]) => e.id.replace('srd24-', 'srd-')),
]);

/** Einträge, die es nur im Regelstand 2024 gibt. */
export const SRD_ENTRIES_2024: readonly CompendiumEntry[] = ALL.map(([e]) => e);
export const SRD_EN_2024: ReadonlyMap<string, EntryEn> = new Map(ALL.map(([e, en]) => [e.id, en]));

/** Einträge des SRD 5.1; was 2024 ersetzt oder gestrichen ist, trägt den Regelstand 2014. */
export const SRD_ENTRIES_2014: readonly CompendiumEntry[] = SRD_ENTRIES.map((e) =>
  REPLACED.has(e.id) || e.monster ? { ...e, edition: '2014' } : e,
);
