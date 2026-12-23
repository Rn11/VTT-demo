import { characterLanguages, languageChoices, type Character, type Message } from '@vtt/shared';
import type { Player } from '@vtt/shared';
import { spokenName, t } from '../i18n';
import { parseChatCommand } from './chatCommands';
import { speakableCharacters } from './speaker';
import type { GameState } from './store';

/** Vermerk an Gesprochenem; die Spielleitung liest mit, wer es verstanden hat. */
export function languageNote(
  { language, whisperTo, audience }: Message,
  players: Record<string, Player>,
): string {
  if (!language) return '';
  const name = spokenName(language.name);
  if (!language.readers) return name;
  const names = language.readers
    // Geflüstertes und Szenen aufgeteilter Gruppen erreichen nicht jeden, der die Sprache kann.
    .filter((id) => (whisperTo ?? audience ?? [id]).includes(id))
    .flatMap((id) => players[id]?.name ?? []);
  return names.length
    ? t('languageReaders', { language: name, names: names.join(', ') })
    : t('languageNoReaders', { language: name });
}

/**
 * Sprachen zur Auswahl: Spieler die ihres Sprechers (ohne Auswahl alle eigenen), die Spielleitung
 * alle der Gruppe.
 */
export function speakableLanguages(
  s: Pick<GameState, 'characters' | 'me'>,
  speaker: string | null,
): string[] {
  if (s.me?.role === 'gm') return languageChoices(Object.values(s.characters));
  const own = speakableCharacters(s.characters, s.me?.role, s.me?.playerId).filter(
    (c: Character) => !speaker || c.id === speaker,
  );
  return [...new Set(own.flatMap(characterLanguages))];
}

/** Eingabe samt gewählter Sprache als Befehl (Makro merkt sich nur Text). */
export function withLanguage(input: string, language: string): string {
  const cmd = parseChatCommand(input, []);
  return language && cmd.kind === 'chat' && cmd.text && !cmd.to && !cmd.language
    ? `/sprache "${language}" ${cmd.text}`
    : input;
}
