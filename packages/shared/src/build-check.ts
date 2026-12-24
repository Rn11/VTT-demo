import { classNameOk } from './builds';
import { BACKGROUNDS_2024 } from './chargen-2024-data';
import { BACKGROUNDS, SPECIES } from './chargen-data';
import { fold, type CompendiumData } from './compendium';
import { classKeyOf, isSrdSubclass } from './levelup';
import { DND_CLASS_KEYS, type Name } from './levelup-data';
import { SPECIES_2024 } from './species-2024';

type Named = Pick<CompendiumData, 'kind' | 'name' | 'nameEn' | 'build'>;

const plain = (s: string): string => fold(s).replace(/\s+/g, ' ').trim();
const namesOf = (d: Named): string[] => [d.name, ...(d.nameEn ? [d.nameEn] : [])];
const srdNames = (...tables: Readonly<Record<string, { name: Name }>>[]): Set<string> =>
  new Set(tables.flatMap((t) => Object.values(t).flatMap((e) => e.name.map(plain))));

/** Hieße das eigene Material auf dem Bogen wie eines des SRD? */
function srdName(d: Named, name: string): boolean {
  if (d.kind === 'class') return classKeyOf(name) !== null;
  if (d.kind === 'species') return srdNames(SPECIES, SPECIES_2024).has(plain(name));
  if (d.kind === 'background') return srdNames(BACKGROUNDS, BACKGROUNDS_2024).has(plain(name));
  const cls = d.build?.type === 'subclass' ? d.build.cls : '';
  return DND_CLASS_KEYS.some((k) => k === cls && isSrdSubclass(k, name.trim()));
}

/**
 * Bögen erkennen eigenes Material am Namen: Es darf nicht wie etwas aus dem SRD heißen. Klassen und
 * Unterklassen dürfen zudem nichts enthalten, was „Klasse & Stufe“ trennt.
 */
export function buildNamesOk(d: Named): boolean {
  if (!d.build) return true;
  const inClassField = d.kind === 'class' || d.kind === 'subclass';
  return namesOf(d).every((n) => (!inClassField || classNameOk(n)) && !srdName(d, n));
}

const clsOf = (d: Named): string => (d.build?.type === 'subclass' ? plain(d.build.cls) : '');

/** Heißt schon ein anderes eigenes Material so? Unterklassen zählen nur innerhalb ihrer Klasse. */
export function buildNameTaken(d: Named, others: readonly Named[]): boolean {
  if (!d.build) return false;
  const mine = new Set(namesOf(d).map(plain));
  return others.some(
    (o) => o.kind === d.kind && clsOf(o) === clsOf(d) && namesOf(o).some((n) => mine.has(plain(n))),
  );
}
