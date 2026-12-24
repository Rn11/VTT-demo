import { knowsLanguage, type MessageLanguage } from '@vtt/shared';
import { ActionError } from './actions';
import type { Db } from './db';
import { toCharacter } from './repo';
import type { Viewer } from './visibility';
import { owns, standIns } from './standIn';

/**
 * Gesprochene Sprache samt Spielern, die sie gerade können. Der Kreis wird beim Sprechen
 * festgehalten: Wer die Sprache später lernt, liest Altes nicht nach. Spieler sprechen nur, was der
 * gewählte Charakter (ohne Auswahl: einer der eigenen) kann; die Spielleitung alles.
 */
export function spokenLanguage(
  db: Db,
  advId: string,
  viewer: Viewer,
  name: string,
  as: string | null | undefined,
): MessageLanguage {
  const sheets = (
    db
      .prepare('SELECT * FROM characters WHERE adventure_id = ? AND owner_player_id IS NOT NULL')
      .all(advId) as Parameters<typeof toCharacter>[0][]
  ).map(toCharacter);
  const speaker = as ? sheets.find((c) => c.id === as) : undefined;
  const speakers = sheets.filter((c) => knowsLanguage(c, name));
  if (
    viewer.role === 'player' &&
    !speakers.some((c) => (as ? c.id === as : owns(viewer, c.ownerPlayerId)))
  )
    throw new ActionError('languageUnknown', {
      name: speaker?.name ?? viewer.name,
      language: name,
    });
  // Wer den Kundigen vertritt, hört mit dessen Ohren.
  const by = standIns(db, advId);
  const readers = speakers.flatMap(({ ownerPlayerId: o }) => (o ? [o, by.get(o) ?? o] : []));
  return { name, readers: [...new Set(readers)] };
}
