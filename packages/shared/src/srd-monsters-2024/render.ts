import type { CompendiumEntry } from '../compendium';
import type { EntryEn } from '../compendium-i18n';
import type { Monster2024Row } from './types';

/** Deutscher Kompendium-Eintrag einer Zeile samt englischer Fassung. */
export function monster2024(r: Monster2024Row): readonly [CompendiumEntry, EntryEn] {
  const [type, typeEn] = r.type;
  const traits = r.traits ?? [];
  const actions = r.actions ?? [];
  const entry: CompendiumEntry = {
    id: `srd24-m-${r.key}`,
    kind: 'monster',
    edition: '2024',
    name: r.name[0],
    nameEn: r.name[1],
    meta: `${type} · HG ${r.cr}`,
    text: r.text[0],
    roll: '',
    level: null,
    uses: null,
    monster: {
      type,
      alignment: r.alignment[0],
      ac: r.ac,
      hp: r.hp,
      hitDice: r.hitDice,
      speed: r.speed,
      speedNote: r.speedNote?.[0] ?? '',
      abilities: r.abilities,
      cr: r.cr,
      bonuses: r.bonuses,
      senses: r.senses?.[0] ?? '',
      languages: r.languages?.[0] ?? '',
      traits: traits.map(([name, , text]) => ({ name, text })),
      actions: actions.map(([name, , text, , hit, damage]) => ({ name, text, hit, damage })),
      portrait: r.portrait,
      ...(r.resist ? { resist: r.resist } : {}),
      ...(r.immune ? { immune: r.immune } : {}),
      ...(r.vulnerable ? { vulnerable: r.vulnerable } : {}),
    },
    system: 'dnd5e',
    creature: null,
    assetId: null,
    source: 'srd',
  };
  const en: EntryEn = {
    text: r.text[1],
    monster: {
      type: typeEn,
      alignment: r.alignment[1],
      senses: r.senses?.[1] ?? '',
      languages: r.languages?.[1] ?? '',
      speedNote: r.speedNote?.[1] ?? '',
      traits: traits.map(([, name, , text]) => [name, text]),
      actions: actions.map(([, name, , text]) => [name, text]),
    },
  };
  return [entry, en];
}
