import type { Scene } from '@vtt/shared';
import { t } from '../i18n';

/** Höchstlänge von Szenen- und Abenteuernamen (wie im Protokoll). */
export const NAME_MAX = 120;

/** Vorschlag für den Namen einer Kopie: „Taverne (Kopie)“, höchstens `NAME_MAX` Zeichen. */
export function copyName(name: string): string {
  const extra = t('copyOf', { name: '' }).length;
  return t('copyOf', { name: name.slice(0, NAME_MAX - extra) });
}

/**
 * Namen der übrigen Stockwerke, wenn das Gebäude `ground` als `name` kopiert wird: „Turm – 1. OG“
 * wird zu „Turm (Kopie) – 1. OG“, eigenständige Namen bekommen „(Kopie)“.
 */
export function floorCopyNames(
  floors: readonly Pick<Scene, 'id' | 'name'>[],
  ground: Pick<Scene, 'id' | 'name'>,
  name: string,
): { id: string; name: string }[] {
  return floors
    .filter((f) => f.id !== ground.id)
    .map((f) => {
      const rest = f.name.slice(ground.name.length);
      // „Turmzimmer“ ist kein Stockwerk von „Turm“.
      if (!f.name.startsWith(ground.name) || /^[\p{L}\p{N}]/u.test(rest))
        return { id: f.id, name: copyName(f.name) };
      // Bei Überlänge den Namen kürzen, nicht das Stockwerk dahinter.
      return { id: f.id, name: name.slice(0, NAME_MAX - rest.length) + rest };
    });
}
