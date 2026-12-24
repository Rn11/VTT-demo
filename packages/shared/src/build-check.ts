import { classNameOk } from './builds';
import type { CompendiumData } from './compendium';
import { classKeyOf } from './levelup';

/**
 * Klassen und Unterklassen erkennt der Bogen an ihrem Namen in „Klasse & Stufe“: Er darf dort nichts
 * trennen, und eine Klasse nicht wie eine des SRD heißen.
 */
export function buildNamesOk(d: Pick<CompendiumData, 'kind' | 'name' | 'nameEn'>): boolean {
  if (d.kind !== 'class' && d.kind !== 'subclass') return true;
  const names = [d.name, ...(d.nameEn ? [d.nameEn] : [])];
  return names.every((n) => classNameOk(n) && (d.kind === 'subclass' || !classKeyOf(n)));
}
