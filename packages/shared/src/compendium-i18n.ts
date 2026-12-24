import type { CompendiumEntry, MonsterStats } from './compendium';
import type { ItemSpell } from './types';
import { itemSpellNote } from './item-spell-schema';
import { SRD_ENTRIES_2014, SRD_ENTRIES_2024, SRD_EN_2024 } from './srd-2024';
import { inEdition } from './compendium-edition';
import type { Edition } from './edition';
import { SRD_EN } from './srd-en';
import { SYSTEM_ENTRIES, SYSTEM_EN } from './compendium-systems';

/** Englische Fassung eines eingebauten Eintrags (nur Texte; Zahlen/Würfel bleiben). */
export interface EntryEn {
  meta?: string;
  text?: string;
  monster?: Pick<MonsterStats, 'type' | 'alignment' | 'senses' | 'languages' | 'speedNote'> & {
    traits: [string, string][];
    actions: [string, string][];
  };
  /** Textfelder einer Kreatur (Bogenschlüssel → Text). */
  values?: Record<string, string>;
  /** Angriffe einer Kreatur: [Name, Text] in gleicher Reihenfolge. */
  attacks?: [string, string][];
}

/**
 * Alle eingebauten Einträge: SRD 5.1, die Fassungen aus dem SRD 5.2.1 (`edition`) und eigene Inhalte
 * für CoC, Delta Green, Shadowdark, Mörk Borg.
 */
export const BUILTIN_ENTRIES: readonly CompendiumEntry[] = [
  ...SRD_ENTRIES_2014,
  ...SRD_ENTRIES_2024,
  ...SYSTEM_ENTRIES,
];

const BY_ID = new Map(BUILTIN_ENTRIES.map((e) => [e.id, e]));
/** Eingebauter Eintrag zu einer ID, sonst undefined. */
export const builtinEntry = (id: string): CompendiumEntry | undefined => BY_ID.get(id);

/** Gegenstand (`i`), Zauber (`s`) oder Monster (`m`) des SRD am Schlüssel, in der Fassung des Regelstands. */
export function srdEntry(
  kind: 'i' | 's' | 'm',
  key: string,
  edition: Edition,
): CompendiumEntry | undefined {
  return [BY_ID.get(`srd24-${kind}-${key}`), BY_ID.get(`srd-${kind}-${key}`)].find(
    (e) => e && inEdition(e, edition),
  );
}

const EN = new Map<string, EntryEn>([...SRD_EN, ...SRD_EN_2024, ...SYSTEM_EN]);

/** Zauber eines Gegenstands mit englischem Namen und Kurzinfo. */
function englishSpell(s: ItemSpell): ItemSpell {
  const e = s.id ? BY_ID.get(s.id) : undefined;
  if (!e) return s;
  return { ...s, name: e.nameEn || s.name, note: itemSpellNote(EN.get(e.id)?.meta ?? s.note) };
}

/** Eintrag in der Sprache der Oberfläche; eigene Einträge bleiben, wie die SL sie schrieb. */
export function localizeEntry(e: CompendiumEntry, lang: 'de' | 'en'): CompendiumEntry {
  const en = lang === 'en' ? EN.get(e.id) : undefined;
  if (!en || e.source === 'custom') return e;
  const m = e.monster;
  const c = e.creature;
  return {
    ...e,
    meta: en.meta ?? (m && en.monster ? `${en.monster.type} · CR ${m.cr}` : e.meta),
    text: en.text ?? e.text,
    ...(e.spells ? { spells: e.spells.map(englishSpell) } : {}),
    monster:
      m && en.monster
        ? {
            ...m,
            type: en.monster.type,
            alignment: en.monster.alignment,
            senses: en.monster.senses,
            languages: en.monster.languages,
            speedNote: en.monster.speedNote,
            traits: m.traits.map((t, i) => {
              const [name, text] = en.monster!.traits[i] ?? [t.name, t.text];
              return { name, text };
            }),
            actions: m.actions.map((a, i) => {
              const [name, text] = en.monster!.actions[i] ?? [a.name, a.text];
              return { ...a, name, text };
            }),
          }
        : m,
    creature: c
      ? {
          ...c,
          values: { ...c.values, ...en.values },
          attacks: c.attacks.map((a, i) => {
            const [name, text] = en.attacks?.[i] ?? [a.name, a.text];
            return { ...a, name, text };
          }),
        }
      : c,
  };
}
