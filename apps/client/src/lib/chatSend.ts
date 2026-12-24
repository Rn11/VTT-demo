import { characterLanguages } from '@vtt/shared';
import { t } from '../i18n';
import { parseChatCommand } from './chatCommands';
import { sendRoll } from './rollMode';
import { send } from './socket';
import { useGame } from './store';

/**
 * Chat-Eingabe ausführen: Nachricht, Wurf (`/r`), Flüstern … oder Hinweis bei falschem Befehl.
 * `useMode`: Würfe nehmen das gewählte Vorteil/Nachteil mit (Makros).
 * `big`: Gesprochenes groß mit Porträt zeigen (nur SL, nur mit Sprecher).
 * `whisper` = im Chatfeld gewählter Empfänger, `language` = dort gewählte Sprache. Rückgabe: erledigt (Eingabefeld darf leer werden).
 */
export function sendChatInput(
  input: string,
  speaker: string | null,
  whisper = '',
  useMode = false,
  language = '',
  big = false,
): boolean {
  const { players, me, adventure, characters, pushError } = useGame.getState();
  const cmd = parseChatCommand(
    input,
    Object.values(players).filter((p) => p.id !== me?.playerId),
    Object.values(characters).flatMap(characterLanguages),
  );
  if (cmd.kind === 'notice') {
    pushError(t(cmd.key, cmd.params));
    return cmd.key === 'cmdHelp';
  }
  // Spieler bekommen vom Server „keine Berechtigung“.
  if (cmd.kind === 'pause') return send({ type: 'game.pause', paused: !adventure?.paused });
  if (cmd.kind === 'roll')
    return (useMode ? sendRoll : send)({
      type: 'dice.roll',
      expression: cmd.expression,
      label: cmd.label,
      hidden: cmd.hidden,
      as: speaker,
    });
  return send({
    type: 'chat.send',
    text: cmd.text,
    as: speaker,
    to: cmd.to ?? (whisper ? [whisper] : undefined),
    // Wie der Empfänger gilt auch die gewählte Sprache nur für gewöhnlichen Text.
    language: cmd.language ?? (cmd.to ? undefined : language || undefined),
    ...(big && speaker && me?.role === 'gm' ? { big } : {}),
  });
}
