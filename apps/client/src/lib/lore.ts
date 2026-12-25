import { LORE_NAME_MAX, isPdfAsset, refKey } from '@vtt/shared';
import type { ClientMessage, LoreEntry, LoreKind } from '@vtt/shared';
import type { IconName } from '../components/Icon';
import type { TextKey } from '../i18n';

/** Personen und Orte (#230): Anzeige und Aufdecken aus Figur, Gespräch und Handout. */

export const LORE_LABEL = {
  person: 'lorePerson',
  place: 'lorePlace',
} as const satisfies Record<LoreKind, TextKey>;

export const LORE_ICON = {
  person: 'people',
  place: 'map',
} as const satisfies Record<LoreKind, IconName>;

export const sortLore = (entries: readonly LoreEntry[]): LoreEntry[] =>
  [...entries].sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));

/** Eintrag dieses Namens; Aufgedecktes zuerst. */
export function findLore(lore: Record<string, LoreEntry>, name: string): LoreEntry | null {
  const same = Object.values(lore).filter((e) => refKey(e.name) === refKey(name));
  return same.find((e) => e.shown) ?? same[0] ?? null;
}

export interface LoreSource {
  name: string;
  assetId: string | null;
}

export type LoreDraft = Omit<LoreEntry, 'id' | 'remarks'>;

/** Neuer Eintrag mit dem, was Figur oder Handout schon hergeben (eine PDF ist kein Bild). */
export const loreDraft = (
  kind: LoreKind,
  source?: LoreSource,
  share: Partial<Pick<LoreEntry, 'shown' | 'playerIds'>> = {},
): LoreDraft => ({
  kind,
  name: source?.name.trim().slice(0, LORE_NAME_MAX) ?? '',
  line: '',
  assetId: source?.assetId && !isPdfAsset(source.assetId) ? source.assetId : null,
  placeId: null,
  day: null,
  gmText: '',
  shown: false,
  playerIds: [],
  folder: '',
  ...share,
});

/** Person vorstellen: vorhandenen Eintrag aufdecken, sonst neu anlegen; null = längst bekannt. */
export function introduce(
  lore: Record<string, LoreEntry>,
  source: LoreSource,
): Extract<ClientMessage, { type: 'lore.create' | 'lore.update' }> | null {
  const known = findLore(lore, source.name);
  if (known?.shown) return null;
  const draft = loreDraft('person', source, { shown: true });
  if (!known) return { type: 'lore.create', ...draft };
  return {
    type: 'lore.update',
    id: known.id,
    shown: true,
    ...(!known.assetId && draft.assetId ? { assetId: draft.assetId } : {}),
  };
}
