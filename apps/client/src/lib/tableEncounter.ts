import {
  BUILTIN_ENTRIES,
  encounterNames,
  isOverland,
  type CompendiumEntry,
  type CompendiumSystem,
  type Edition,
  type FoundMonster,
  type Scene,
  type TableProposal,
} from '@vtt/shared';
import { lang } from '../i18n';
import { entryAsset, findCompendiumEntry } from './compendium';
import { rollHpOption } from './rollHp';
import { send } from './socket';
import { useGame } from './store';

/** Vom Würfelergebnis zur Begegnung (shared/tableEncounter.ts): Namen der Runde, Zielszene, Senden. */

/** Namen der Monster, die in dieser Runde infrage kommen. */
export const roundNames = (
  custom: readonly CompendiumEntry[],
  system: CompendiumSystem | null,
  edition: Edition,
) =>
  encounterNames({
    entries: [...custom, ...BUILTIN_ENTRIES],
    lang,
    edition,
    system,
  });

type SceneRef = Pick<Scene, 'id' | 'gridUnit'>;

/** Szenen, auf denen gekämpft wird: alle außer Überlandkarten (dort ist ein Feld mehrere Kilometer weit). */
export const fightScenes = <S extends SceneRef>(scenes: readonly S[]): S[] =>
  scenes.filter((s) => !isOverland(s));

export interface PlaceOptions {
  sceneId: string;
  hidden: boolean;
  fight: boolean;
  /** Szene, von der die Gruppe mitkommt; null = niemand. */
  bringFrom: string | null;
}

/** Begegnung setzen, wenn das Ergebnis nach dem Laden der Bilder noch offen ist (der Server hakt es ab). */
export async function placeEncounter(
  { tableId, resultId }: Pick<TableProposal, 'tableId' | 'resultId'>,
  monsters: readonly FoundMonster[],
  { bringFrom, ...options }: PlaceOptions,
): Promise<void> {
  const withImages = await Promise.all(
    monsters.map(async (m) => {
      const entry = findCompendiumEntry(m.entryId);
      return { ...m, assetId: entry ? await entryAsset(entry) : null };
    }),
  );
  if (useGame.getState().tableResult?.resultId !== resultId) return;
  send({
    type: 'encounter.place',
    result: { tableId, resultId },
    monsters: withImages,
    ...options,
    ...(bringFrom ? { bringFrom } : {}),
    lang,
    ...rollHpOption(),
  });
}
