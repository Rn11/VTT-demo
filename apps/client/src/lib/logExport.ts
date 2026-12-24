import {
  countsSuccesses,
  healedTargets,
  splitRefs,
  WHISPER_GM,
  type Message,
  type Player,
} from '@vtt/shared';
import { diceExpr, messageText, t } from '../i18n';
import { hpLogText } from './hpLog';
import { languageNote } from './languages';
import { refText } from './markdown';

/** Zeilenumbrüche einrücken, damit Mehrzeiliges in der Markdown-Liste bleibt. */
const indent = (s: string) => s.replace(/\r?\n/g, '\n  ');

/** Markdown-Steuerzeichen in Fremdtext entschärfen (keine fremden Bilder/Links beim Öffnen). */
export const escapeMd = (s: string): string => s.replace(/[\\`*_[\]()<>!#|~]/g, '\\$&');

/** Einzeilig (für Überschriften). */
const oneLine = (s: string) => s.replace(/\s+/g, ' ').trim();

function author(m: Message): string {
  const who = m.authorId === 'gm' ? t('asGm') : escapeMd(oneLine(m.authorName));
  return m.characterName ? `${escapeMd(oneLine(m.characterName))} (${who})` : who;
}

function body(m: Message): string {
  if (m.kind === 'event') return `📜 ${escapeMd(messageText(m))}`;
  if (m.kind === 'roll' && m.roll) {
    const label = m.text || messageText(m);
    const what = label ? `${escapeMd(label)}: ` : '';
    const unit = countsSuccesses(m.roll) ? ` ${t('rollSuccesses')}` : '';
    const healed =
      m.heal &&
      healedTargets(m.heal)
        .map((x) => escapeMd(oneLine(x.name)))
        .join(', ');
    const whom = healed ? ` 💚 ${healed}` : '';
    return `🎲 ${what}${escapeMd(diceExpr(m.roll.expression))} = **${m.roll.total}**${unit}${whom}`;
  }
  if (m.hp) return escapeMd(hpLogText(m.hp));
  if (m.kind === 'chat' && !m.i18n && !m.language?.unknown)
    return escapeMd(
      splitRefs(m.text)
        .map((p) => (typeof p === 'string' ? p : refText(p)))
        .join(''),
    );
  return escapeMd(messageText(m));
}

function extras(m: Message, players: Record<string, Player>): string {
  const notes: string[] = [];
  if (m.whisperTo) {
    const names = m.whisperTo.map((id) =>
      id === WHISPER_GM ? t('asGm') : escapeMd(oneLine(players[id]?.name ?? '?')),
    );
    notes.push(`🤫 ${t('whisperedTo', { names: names.join(', ') })}`);
  }
  if (m.language && !m.language.unknown) notes.push(`🗣 ${escapeMd(languageNote(m, players))}`);
  if (m.hidden) notes.push(`🔒 ${t('logHidden')}`);
  return notes.length ? ` _(${notes.join('; ')})_` : '';
}

/** Protokoll als Markdown (nur, was der Betrachter sehen darf – kommt so vom Server). */
export function logToMarkdown(
  title: string,
  messages: Message[],
  players: Record<string, Player>,
  now = new Date(),
  truncated = false,
): string {
  const locale = t('timeLocale');
  const day = (ts: number) => new Date(ts).toLocaleDateString(locale);
  const time = (ts: number) =>
    new Date(ts).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
  const lines = [
    `# ${escapeMd(oneLine(title))} – ${t('tabLog')}`,
    '',
    `_${t('logExported', { date: now.toLocaleString(locale) })}_`,
  ];
  if (truncated) lines.push('', `_${t('logTruncated')}_`);
  let lastDay = '';
  for (const m of messages) {
    const d = day(m.createdAt);
    if (d !== lastDay) {
      lines.push('', `## ${d}`, '');
      lastDay = d;
    }
    const who = m.kind === 'event' ? '' : `${author(m)}: `;
    lines.push(`- **${time(m.createdAt)}** ${who}${indent(body(m))}${extras(m, players)}`);
  }
  if (messages.length === 0) lines.push('', t('emptyLog'));
  return `${lines.join('\n')}\n`;
}

const RESERVED_NAMES = /^(con|prn|aux|nul|com\d|lpt\d)$/i;

/** Sicherer Dateiname aus einem Titel (Windows-tauglich, höchstens 80 Zeichen). */
export function safeFileName(title: string, fallback = 'log'): string {
  const name = title
    .replace(/[^\p{L}\p{N} _-]/gu, '')
    .trim()
    .slice(0, 80)
    .trim();
  return !name || RESERVED_NAMES.test(name) ? fallback : name;
}

/** Datei im Browser speichern. */
export function downloadBlob(name: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const downloadText = (name: string, text: string, type = 'text/markdown'): void =>
  downloadBlob(name, new Blob([text], { type: `${type};charset=utf-8` }));
