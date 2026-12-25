import {
  BUILTIN_ENTRIES,
  adventureSystem,
  encounterNames,
  isOverland,
  type Character,
  type CompendiumEntry,
  type Edition,
  type FoundMonster,
  type Scene,
} from '@vtt/shared';
import { lang } from '../i18n';
import { entryAsset, findCompendiumEntry } from './compendium';
import { rollHpOption } from './rollHp';
import { send } from './socket';

/** Vom Würfelergebnis zur Begegnung (shared/tableEncounter.ts): Namen der Runde, Zielszene, Senden. */

/** Namen der Monster, die in dieser Runde infrage kommen. */
export const roundNames = (
  custom: readonly CompendiumEntry[],
  characters: readonly Pick<Character, 'templateId' | 'ownerPlayerId'>[],
  edition: Edition,
) =>
  encounterNames({
    entries: [...custom, ...BUILTIN_ENTRIES],
    lang,
    edition,
    system: adventureSystem(characters),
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

/** Begegnung setzen; false = keine Verbindung. */
export async function placeEncounter(
  monsters: readonly FoundMonster[],
  { bringFrom, ...options }: PlaceOptions,
): Promise<boolean> {
  const withImages = await Promise.all(
    monsters.map(async (m) => {
      const entry = findCompendiumEntry(m.entryId);
      return { ...m, assetId: entry ? await entryAsset(entry) : null };
    }),
  );
  return send({
    type: 'encounter.place',
    monsters: withImages,
    ...options,
    ...(bringFrom ? { bringFrom } : {}),
    lang,
    ...rollHpOption(),
  });
}
