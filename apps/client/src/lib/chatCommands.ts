import { WHISPER_GM } from '@vtt/shared';

type NoticeKey =
  'cmdHelp' | 'cmdUnknown' | 'cmdNoPlayer' | 'cmdAmbiguous' | 'cmdNoText' | 'cmdNoExpr';

/** Ergebnis einer Chat-Eingabe: normale Nachricht, Wurf oder Hinweis (Textschlüssel). */
export type ChatCommand =
  | { kind: 'chat'; text: string; to?: string[] }
  | { kind: 'roll'; expression: string; label?: string; hidden: boolean }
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

/** Teil eines Würfelausdrucks (z. B. „2W6“, „+“, „3“, „4W6kh3“). */
const DICE_TOKEN = /^[\dWwDd+\-()khlKHL%]+$/;

function rollCommand(rest: string, hidden: boolean): ChatCommand {
  const tokens = rest.split(/\s+/).filter(Boolean);
  let n = 0;
  while (n < tokens.length && DICE_TOKEN.test(tokens[n]!)) n++;
  const expression = tokens.slice(0, n).join('');
  if (!expression) return notice('cmdNoExpr');
  const label = tokens.slice(n).join(' ');
  return { kind: 'roll', expression, label: label || undefined, hidden };
}

/**
 * Chat-Befehle: `/r 2W6+3 Angriff`, `/gr W20` (verdeckt), `/w Name Text`, `/gm Text`, `/?`.
 * Langformen wie in anderen Tischen: `/roll`, `/gmroll`, `/whisper`, `/help` (auch `/hilfe`).
 * `//text` schickt „/text“ wörtlich. Alles andere ist normaler Chat.
 * `players`: mögliche Flüster-Empfänger (ohne den Schreibenden selbst).
 */
export function parseChatCommand(input: string, players: NamedPlayer[]): ChatCommand {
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

/**
 * Chat-Eingabe mit gewähltem Flüster-Empfänger als eigenständiger Befehl (`/w Name …`, `/gm …`),
 * damit sie als Makro nie versehentlich an alle geht. Würfe und Befehle bleiben, wie sie sind.
 */
export function withRecipient(input: string, whisper: string, players: NamedPlayer[]): string {
  const cmd = parseChatCommand(input, players);
  if (!whisper || cmd.kind !== 'chat' || cmd.to) return input.trim();
  if (whisper === WHISPER_GM) return `/gm ${cmd.text}`;
  return `/w ${players.find((p) => p.id === whisper)?.name ?? '?'} ${cmd.text}`;
}
