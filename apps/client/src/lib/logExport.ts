import { WHISPER_GM, type Message, type Player } from '@vtt/shared';
import { diceExpr, messageText, t } from '../i18n';

/** Zeilenumbrüche einrücken, damit Mehrzeiliges in der Markdown-Liste bleibt. */
const indent = (s: string) => s.replace(/\r?\n/g, '\n  ');

function author(m: Message): string {
  const who = m.authorId === 'gm' ? t('asGm') : m.authorName;
  return m.characterName ? `${m.characterName} (${who})` : who;
}

function body(m: Message): string {
  if (m.kind === 'roll' && m.roll) {
    const what = m.text ? `${m.text}: ` : '';
    return `🎲 ${what}${diceExpr(m.roll.expression)} = **${m.roll.total}**`;
  }
  return messageText(m);
}

function extras(m: Message, players: Record<string, Player>): string {
  const notes: string[] = [];
  if (m.whisperTo) {
    const names = m.whisperTo.map((id) =>
      id === WHISPER_GM ? t('asGm') : (players[id]?.name ?? '?'),
    );
    notes.push(`🤫 ${t('whisperedTo', { names: names.join(', ') })}`);
  }
  if (m.hidden) notes.push(`🔒 ${t('logHidden')}`);
  return notes.length ? ` _(${notes.join('; ')})_` : '';
}

/** Protokoll als Markdown (nur, was der Betrachter sehen darf – kommt so vom Server). */
export function logToMarkdown(
  title: string,
  messages: Message[],
  players: Record<string, Player>,
  now = new Date(),
): string {
  const locale = t('timeLocale');
  const day = (ts: number) => new Date(ts).toLocaleDateString(locale);
  const time = (ts: number) =>
    new Date(ts).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
  const lines = [
    `# ${title} – ${t('tabLog')}`,
    '',
    `_${t('logExported', { date: now.toLocaleString(locale) })}_`,
  ];
  let lastDay = '';
  for (const m of messages) {
    const d = day(m.createdAt);
    if (d !== lastDay) {
      lines.push('', `## ${d}`, '');
      lastDay = d;
    }
    lines.push(`- **${time(m.createdAt)}** ${author(m)}: ${indent(body(m))}${extras(m, players)}`);
  }
  if (messages.length === 0) lines.push('', t('emptyLog'));
  return `${lines.join('\n')}\n`;
}

/** Datei im Browser speichern. */
export function downloadText(name: string, text: string, type = 'text/markdown'): void {
  const url = URL.createObjectURL(new Blob([text], { type: `${type};charset=utf-8` }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
