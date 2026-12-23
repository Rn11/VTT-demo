import { LANGUAGE_MAX, splitLanguageText, WHISPER_GM } from '@vtt/shared';

type NoticeKey =
  | 'cmdHelp'
  | 'cmdUnknown'
  | 'cmdNoPlayer'
  | 'cmdAmbiguous'
  | 'cmdNoText'
  | 'cmdNoExpr'
  | 'cmdNoLanguage';

/** Ergebnis einer Chat-Eingabe: normale Nachricht, Wurf oder Hinweis (Textschlüssel). */
export type ChatCommand =
  | { kind: 'chat'; text: string; to?: string[]; language?: string }
  | { kind: 'roll'; expression: string; label?: string; hidden: boolean }
  | { kind: 'pause' }
  | { kind: 'notice'; key: NoticeKey; params: Record<string, string> };

interface NamedPlayer {
  id: string;
  name: string;
}

/** Längster angezeigter Teil fremder Eingaben in Hinweisen. */
const ECHO_MAX = 30;
const echo = (s: string) => (s.length > ECHO_MAX ? `${s.slice(0, ECHO_MAX)}…` : s);
const notice = (key: NoticeKey, params: Record<string, string> = {}): ChatCommand => ({
  kind: 'notice',
  key,
  params,
});

/** Spielername am Textanfang (Groß/klein egal, Unicode normalisiert), danach Leerzeichen oder Ende. */
function matchPlayer(rest: string, players: NamedPlayer[]) {
  const text = rest.normalize('NFC');
  const hits = players
    .map((p) => ({ p, name: p.name.normalize('NFC') }))
    .filter(({ name }) => {
      const next = text[name.length];
      const same =
        text.slice(0, name.length).localeCompare(name, undefined, { sensitivity: 'accent' }) === 0;
      return same && (next === undefined || /\s/.test(next));
    })
    .sort((a, b) => b.name.length - a.name.length);
  const [best, second] = hits;
  if (!best) return null;
  if (second && second.name.length === best.name.length) return 'ambiguous' as const;
  return { player: best.p, text: text.slice(best.name.length).trim() };
}

/**
 * Teil eines Würfelausdrucks (z. B. „2W6“, „+“, „3“, „4W6kh3“, „6W10>=8“, „)*2“). Mit `r` nur
 * zusammen mit einer Ziffer, damit eine Bezeichnung nicht zum Ausdruck wird.
 */
const DICE_TOKEN = /^(?:[dwkhl%()*×·<>=≥≤+\-\d]+|(?=.*[\d%])[dwkhlr!%()*×·<>=≥≤+\-\d]+)$/i;

function rollCommand(rest: string, hidden: boolean): ChatCommand {
  const tokens = rest.split(/\s+/).filter(Boolean);
  let n = 0;
  while (n < tokens.length && DICE_TOKEN.test(tokens[n]!)) n++;
  const expression = tokens.slice(0, n).join('');
  if (!expression) return notice('cmdNoExpr');
  const label = tokens.slice(n).join(' ');
  return { kind: 'roll', expression, label: label || undefined, hidden };
}

/** `own`: Sprachen des Sprechers (Namen aus mehreren Wörtern). */
function languageCommand(rest: string, own: readonly string[]): ChatCommand {
  const spoken = splitLanguageText(rest, own);
  if (!spoken?.language || spoken.language.length > LANGUAGE_MAX) return notice('cmdNoLanguage');
  if (!spoken.text) return notice('cmdNoText');
  return { kind: 'chat', text: spoken.text, language: spoken.language };
}

/**
 * Chat-Befehle: `/r 2W6+3 Angriff`, `/gr W20` (verdeckt), `/w Name Text`, `/gm Text`, `/pause` (SL),
 * `/sprache Elfisch Text`, `/?`.
 * Langformen wie in anderen Tischen: `/roll`, `/gmroll`, `/whisper`, `/help` (auch `/hilfe`), `/language`.
 * `//text` schickt „/text“ wörtlich. Alles andere ist normaler Chat.
 * `players`: mögliche Flüster-Empfänger (ohne den Schreibenden selbst).
 */
export function parseChatCommand(
  input: string,
  players: NamedPlayer[],
  own: readonly string[] = [],
): ChatCommand {
  const text = input.trim();
  if (!text.startsWith('/')) return { kind: 'chat', text };
  if (text.startsWith('//')) return { kind: 'chat', text: text.slice(1) };
  const space = text.search(/\s/);
  const cmd = (space < 0 ? text : text.slice(0, space)).toLowerCase();
  const rest = space < 0 ? '' : text.slice(space).trim();
  switch (cmd) {
    case '/r':
    case '/roll':
      return rollCommand(rest, false);
    case '/gr':
    case '/gmroll':
      return rollCommand(rest, true);
    case '/?':
    case '/help':
    case '/hilfe':
      return notice('cmdHelp');
    case '/sprache':
    case '/language':
    case '/lang':
      return languageCommand(rest, own);
    case '/pause':
      return { kind: 'pause' };
    case '/gm':
      return rest ? { kind: 'chat', text: rest, to: [WHISPER_GM] } : notice('cmdNoText');
    case '/w':
    case '/whisper': {
      const hit = matchPlayer(rest, players);
      if (hit === 'ambiguous') return notice('cmdAmbiguous', { name: echo(rest) });
      if (!hit) return notice('cmdNoPlayer', { name: echo(rest) });
      if (!hit.text) return notice('cmdNoText');
      return { kind: 'chat', text: hit.text, to: [hit.player.id] };
    }
    default:
      return notice('cmdUnknown', { cmd: echo(cmd) });
  }
}

/** Gewöhnlicher Text (auch in einer Sprache)? Nur dafür zählt der im Chatfeld gewählte Flüster-Empfänger. */
export function isPlainChat(input: string): boolean {
  const text = input.trim();
  return (
    !text.startsWith('/') || text.startsWith('//') || /^\/(?:sprache|lang(?:uage)?)\s/i.test(text)
  );
}

/** Würfelt diese Eingabe (`/r …`, `/gr …`)? Dafür braucht ein Spieler das Recht „Frei würfeln“. */
export const isRollCommand = (input: string): boolean =>
  parseChatCommand(input, []).kind === 'roll';
