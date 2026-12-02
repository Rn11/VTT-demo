import { WHISPER_GM } from '@vtt/shared';

/** Ergebnis einer Chat-Eingabe: normale Nachricht, Wurf oder Hinweis (Textschlüssel). */
export type ChatCommand =
  | { kind: 'chat'; text: string; to?: string[] }
  | { kind: 'roll'; expression: string; label?: string; hidden: boolean }
  | {
      kind: 'notice';
      key: 'cmdHelp' | 'cmdUnknown' | 'cmdNoPlayer';
      params: Record<string, string>;
    };

interface NamedPlayer {
  id: string;
  name: string;
}

const ROLL = new Set(['/r', '/roll']);
const HIDDEN_ROLL = new Set(['/gr', '/vr']);
const WHISPER = new Set(['/w', '/whisper', '/f']);
const TO_GM = new Set(['/gm', '/sl']);
const HELP = new Set(['/?', '/help', '/hilfe']);

/** Längster Spielername am Textanfang (Groß/klein egal), danach Leerzeichen oder Ende. */
function matchPlayer(rest: string, players: NamedPlayer[]) {
  const lower = rest.toLowerCase();
  const hits = players
    .filter((p) => {
      const n = p.name.toLowerCase();
      return lower.startsWith(n) && (lower.length === n.length || /\s/.test(lower[n.length]!));
    })
    .sort((a, b) => b.name.length - a.name.length);
  const p = hits[0];
  return p ? { player: p, text: rest.slice(p.name.length).trim() } : null;
}

function rollCommand(rest: string, hidden: boolean): ChatCommand {
  const [expression = '', ...label] = rest.split(/\s+/);
  if (!expression) return { kind: 'notice', key: 'cmdHelp', params: {} };
  const text = label.join(' ').trim();
  return { kind: 'roll', expression, label: text || undefined, hidden };
}

/**
 * Chat-Befehle: `/r 2W6+3 Angriff`, `/gr W20` (verdeckt), `/w Name Text`, `/gm Text`, `/?`.
 * `//text` schickt „/text“ wörtlich. Alles andere ist normaler Chat.
 */
export function parseChatCommand(input: string, players: NamedPlayer[]): ChatCommand {
  const text = input.trim();
  if (!text.startsWith('/')) return { kind: 'chat', text };
  if (text.startsWith('//')) return { kind: 'chat', text: text.slice(1) };
  const space = text.search(/\s/);
  const cmd = (space < 0 ? text : text.slice(0, space)).toLowerCase();
  const rest = space < 0 ? '' : text.slice(space).trim();
  if (ROLL.has(cmd)) return rollCommand(rest, false);
  if (HIDDEN_ROLL.has(cmd)) return rollCommand(rest, true);
  if (HELP.has(cmd)) return { kind: 'notice', key: 'cmdHelp', params: {} };
  if (TO_GM.has(cmd)) {
    return rest
      ? { kind: 'chat', text: rest, to: [WHISPER_GM] }
      : { kind: 'notice', key: 'cmdHelp', params: {} };
  }
  if (WHISPER.has(cmd)) {
    const hit = matchPlayer(rest, players);
    if (!hit)
      return { kind: 'notice', key: 'cmdNoPlayer', params: { name: rest.split(/\s+/)[0] ?? '' } };
    if (!hit.text) return { kind: 'notice', key: 'cmdHelp', params: {} };
    return { kind: 'chat', text: hit.text, to: [hit.player.id] };
  }
  return { kind: 'notice', key: 'cmdUnknown', params: { cmd } };
}
