import { describe, expect, it } from 'vitest';
import type { Message } from '@vtt/shared';
import { logToMarkdown } from '../src/lib/logExport';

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
});
