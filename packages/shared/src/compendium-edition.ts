import type { CompendiumEntry } from './compendium';
import type { Edition } from './edition';

/**
 * Regelstand der Kompendium-Einträge (D&D 5e): `edition` am Eintrag = gilt nur dort, ohne Angabe in
 * beiden. Die Fassung für 2024 trägt eine eigene ID (`srd24-…`), derselbe Schlüssel bleibt.
 */

const SRD_ID = /^srd(?:24)?-([ims])-/;

/** Schlüssel eines SRD-Eintrags ohne Art und Regelstand („srd24-s-fireball“ → „fireball“). */
export const srdKeyOf = (id: string): string => id.replace(SRD_ID, '');
/** Art im Kürzel der ID; null = kein SRD-Eintrag. */
export const srdKindOf = (id: string): string | null => SRD_ID.exec(id)?.[1] ?? null;

export const inEdition = (e: Pick<CompendiumEntry, 'edition'>, edition: Edition): boolean =>
  e.edition === undefined || e.edition === edition;

/** Sortierwert: 0 = gilt im Regelstand, 1 = nur im anderen. */
export const editionRank = (e: Pick<CompendiumEntry, 'edition'>, edition: Edition): number =>
  inEdition(e, edition) ? 0 : 1;
