import { describe, expect, it } from 'vitest';
import type { Message, Player } from '@vtt/shared';
import { isPlainChat, parseChatCommand } from '../src/lib/chatCommands';
import { languageNote, withLanguage } from '../src/lib/languages';
import { messageText } from '../src/i18n';

describe('/sprache', () => {
  it('spricht in einer Sprache', () => {
    const said = { kind: 'chat', text: 'Wer da?', language: 'Elfisch' };
    expect(parseChatCommand('/sprache Elfisch Wer da?', [])).toEqual(said);
    expect(parseChatCommand('/language Elfisch Wer da?', [])).toEqual(said);
    expect(parseChatCommand('/sprache Alte Zunge Hm', [], ['Alte Zunge'])).toMatchObject({
      language: 'Alte Zunge',
      text: 'Hm',
    });
  });

  it('meldet fehlende Sprache und fehlenden Text', () => {
    expect(parseChatCommand('/sprache', [])).toMatchObject({ key: 'cmdNoLanguage' });
    expect(parseChatCommand('/sprache Elfisch', [])).toMatchObject({ key: 'cmdNoText' });
  });

  it('behält Empfänger und Sprache im Makro', () => {
    expect(isPlainChat('/sprache Elfisch Hm')).toBe(true);
    expect(isPlainChat('/r W20')).toBe(false);
    const text = withLanguage('Hm', 'Alte Zunge');
    expect(parseChatCommand(text, [])).toMatchObject({ language: 'Alte Zunge', text: 'Hm' });
    expect(withLanguage('//geheim', 'Elfisch')).toBe('/sprache "Elfisch" /geheim');
    expect(withLanguage('/r W20', 'Elfisch')).toBe('/r W20');
  });
});

describe('Anzeige', () => {
  const msg = (m: Partial<Message>) => ({ text: '', ...m }) as Message;
  const players = { a: { name: 'Alex' }, k: { name: 'Kim' } } as unknown as Record<string, Player>;

  it('nennt Fremden nur die Sprache', () => {
    expect(messageText(msg({ language: { name: 'Elvish', unknown: true } }))).toBe(
      'spricht Elfisch',
    );
  });

  it('zeigt der SL, wer es verstand – nur unter den Empfängern', () => {
    const language = { name: 'Elfisch', readers: ['a', 'k'] };
    expect(languageNote(msg({ language }), players)).toBe('Elfisch, verstanden von: Alex, Kim');
    expect(languageNote(msg({ language, whisperTo: ['k'] }), players)).toContain('von: Kim');
    expect(languageNote(msg({ language, audience: [] }), players)).toBe(
      'Elfisch, versteht niemand',
    );
    expect(languageNote(msg({ language: { name: 'Elfisch' } }), players)).toBe('Elfisch');
  });
});
