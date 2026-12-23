import { describe, expect, it } from 'vitest';
import { rollDice, type Message } from '@vtt/shared';
import { logToMarkdown, safeFileName } from '../src/lib/logExport';

const msg = (over: Partial<Message>): Message => ({
  id: 'm',
  kind: 'chat',
  authorId: 'p1',
  authorName: 'Alex',
  characterName: null,
  text: '',
  roll: null,
  target: null,
  hidden: false,
  createdAt: Date.UTC(2026, 11, 2, 12, 0),
  ...over,
});

describe('Protokoll-Export', () => {
  it('schreibt Chat, Würfe, Flüstern und Verdecktes als Markdown', () => {
    const md = logToMarkdown(
      'Gruft',
      [
        msg({ text: 'Hallo\nzusammen', characterName: 'Ada' }),
        msg({
          kind: 'roll',
          authorId: 'gm',
          text: 'Angriff',
          hidden: true,
          roll: { expression: 'd20+5', terms: [], total: 17 },
        }),
        msg({ text: 'Psst', whisperTo: ['p2', 'gm'] }),
        msg({
          kind: 'system',
          i18n: { key: 'logEffectEnded', params: { effect: 'Gift', name: 'Ork' } },
        }),
      ],
      { p2: { id: 'p2', name: 'Kim', color: '#ffffff' } as never },
      new Date(Date.UTC(2026, 11, 2, 13, 0)),
    );
    expect(md).toContain('# Gruft – Protokoll');
    expect(md).toContain('Ada (Alex): Hallo\n  zusammen');
    expect(md).toContain('Spielleitung: 🎲 Angriff: W20+5 = **17** _(🔒 verdeckt)_');
    expect(md).toContain('Psst _(🤫 geflüstert an Kim, Spielleitung)_');
    expect(md).toContain('Effekt „Gift“ auf Ork endet.');
  });

  it('Chat: Meldungen übersetzt, Verweise als lesbarer Text', () => {
    const i18n = { key: 'logEffectEnded', params: { effect: 'Gift', name: 'Ork' } };
    const md = logToMarkdown(
      'Gruft',
      [msg({ text: 'Rohtext', i18n }), msg({ text: 'Zur [[Krypta|Gruft]], [[Tor]]' })],
      {},
    );
    expect(md).toContain('Effekt „Gift“ auf Ork endet.');
    expect(md).not.toContain('Rohtext');
    expect(md).toContain('Zur Gruft, Tor');
  });

  it('schreibt Erfolge und entschärft Malzeichen im Ausdruck', () => {
    const roll = rollDice('6d10>=8*2', () => 9);
    const md = logToMarkdown('Gruft', [msg({ kind: 'roll', roll })], {});
    expect(md).toContain('🎲 6W10\\>=8\\*2 = **12** Erfolge');
  });

  it('entschärft Markdown in Fremdtext und meldet Kürzung', () => {
    const md = logToMarkdown(
      'Titel\n# Böse',
      [msg({ authorName: 'Eve', text: '![x](http://tracker/p.png)' })],
      {},
      new Date(),
      true,
    );
    expect(md).not.toContain('![x](http');
    expect(md).toContain('\\!\\[x\\]\\(http://tracker/p.png\\)');
    expect(md.split('\n')[0]).toBe('# Titel \\# Böse – Protokoll');
    expect(md).toContain('Nur die neuesten Einträge');
  });
});

describe('safeFileName', () => {
  it('kürzt, säubert und meidet reservierte Namen', () => {
    expect(safeFileName('../Gruft: des <Grauens>')).toBe('Gruft des Grauens');
    expect(safeFileName('CON')).toBe('log');
    expect(safeFileName('???')).toBe('log');
    expect(safeFileName('x'.repeat(200))).toHaveLength(80);
  });
});
