import {
  MAX_ENCOUNTER_MONSTERS,
  characterLevel,
  encounterMonsterCount,
  rateEncounter,
  type Character,
  type Encounter,
  type EncounterGroup,
  type Edition,
  type EncounterRating,
} from '@vtt/shared';
import { findCompendiumEntry } from './compendium';
import { send } from './socket';
import { useGame } from './store';
import { t } from '../i18n';

/** Stufen der Spielercharaktere (D&D 5e) für die Schwierigkeit. */
export function partyLevels(characters: readonly Character[]): number[] {
  return characters
    .filter((c) => c.ownerPlayerId !== null && c.templateId === 'dnd5e')
    .map((c) => characterLevel(c.values));
}

/** Herausforderungsgrad je Monster; null, wenn eine Gruppe keine D&D-Werte hat. */
export function encounterCrs(
  groups: readonly Pick<EncounterGroup, 'entryId' | 'count'>[],
): string[] | null {
  const out: string[] = [];
  for (const g of groups) {
    const cr = findCompendiumEntry(g.entryId)?.monster?.cr;
    if (!cr) return null;
    for (let i = 0; i < g.count; i++) out.push(cr);
  }
  return out;
}

/** Schwierigkeit der Begegnung (nur D&D 5e mit bekannter Gruppe), sonst null. */
export function encounterRating(
  edition: Edition,
  enc: Encounter,
  levels: readonly number[],
): EncounterRating | null {
  const crs = encounterCrs(enc.groups);
  return crs ? rateEncounter(edition, crs, levels) : null;
}

/** Gruppe ersetzen (unveränderlich). */
export function withGroup(
  enc: Encounter,
  index: number,
  patch: Partial<EncounterGroup>,
): EncounterGroup[] {
  return enc.groups.map((g, i) => (i === index ? { ...g, ...patch } : g));
}

/**
 * Gruppen einer Begegnung ändern: `change` bekommt den neuesten lokalen Stand. Sofort lokal
 * übernehmen, damit schnelle Änderungen hintereinander (Anzahl, dann Verdeckt) sich nicht
 * gegenseitig mit altem Stand überschreiben; das Echo des Servers bestätigt.
 */
export function changeGroups(id: string, change: (enc: Encounter) => EncounterGroup[]): void {
  const enc = useGame.getState().encounters[id];
  if (!enc) return;
  const groups = change(enc);
  // Der Server lehnt mehr Monster ab; lokal nicht erst übernehmen.
  if (encounterMonsterCount(groups) > MAX_ENCOUNTER_MONSTERS) {
    useGame.getState().pushError(t('encounterTooMany', { max: MAX_ENCOUNTER_MONSTERS }));
    return;
  }
  useGame.setState((s) => ({ encounters: { ...s.encounters, [id]: { ...enc, groups } } }));
  send({ type: 'encounter.update', id, groups });
}
