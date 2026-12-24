import { describe, expect, it } from 'vitest';
import { npcNameFrom, type Message, type Speech, type Token } from '@vtt/shared';
import { placeBubble } from '../src/components/map/SpeechLayer';
import { isNpcTable, npcTemplate } from '../src/lib/npc';
import { sceneNpcs } from '../src/lib/speaker';
import { BUBBLE_MAX_CHARS, NO_SPEECH, readingMs, spokenText, withSpeech } from '../src/lib/speech';

const message = (extra: Partial<Message> = {}): Message =>
  ({ id: 'm1', kind: 'chat', text: 'Hallo', characterName: 'Schmied', ...extra }) as Message;
const speech = (extra: Partial<Speech> = {}): Speech => ({
  messageId: 'm1',
  tokenIds: ['t1'],
  big: false,
  image: null,
  ...extra,
});

describe('Sprechblasen', () => {
  it('zeigt Verweise als Text und kürzt Langes', () => {
    expect(spokenText(message({ text: 'Geht zur [[Mühle|alten Mühle]]!' }))).toBe(
      'Geht zur alten Mühle!',
    );
    const long = message({ text: 'x'.repeat(500) });
    const { bubbles } = withSpeech(NO_SPEECH, speech(), [long], 0);
    expect(bubbles['t1']!.text).toHaveLength(BUBBLE_MAX_CHARS);
  });

  it('nennt bei fremder Sprache nur die Sprache', () => {
    const m = message({ text: '', language: { name: 'Elfisch', unknown: true } });
    expect(withSpeech(NO_SPEECH, speech(), [m], 0).bubbles['t1']!.text).toContain('Elfisch');
  });

  it('ersetzt die Blase derselben Figur und räumt Abgelaufenes weg', () => {
    const one = withSpeech(NO_SPEECH, speech({ tokenIds: ['alt'] }), [message()], 0);
    const two = withSpeech(one, speech(), [message()], one.bubbles['alt']!.until);
    expect(Object.keys(two.bubbles)).toEqual(['t1']);
  });

  it('groß: Porträt statt Blase', () => {
    const one = withSpeech(NO_SPEECH, speech(), [message()], 0);
    const two = withSpeech(one, speech({ big: true, image: 'b' }), [message()], 0);
    expect(two.bubbles).toEqual({});
    expect(two.talk).toMatchObject({ name: 'Schmied', text: 'Hallo', image: 'b' });
    expect(readingMs('x'.repeat(5000), true)).toBeLessThanOrEqual(45_000);
  });

  it('ohne Nachricht bleibt alles, wie es war', () => {
    expect(withSpeech(NO_SPEECH, speech(), [], 0)).toBe(NO_SPEECH);
  });

  it('steht über der Figur, am oberen Rand darunter, nie halb im Aus', () => {
    const screen = { width: 800, height: 600 };
    const box = { width: 200, height: 50 };
    const mid = placeBubble({ x: 400, y: 300, r: 20 }, box, screen);
    expect(mid.below).toBe(false);
    expect(mid.y + box.height).toBeLessThan(280);
    const corner = placeBubble({ x: 5, y: 10, r: 20 }, box, screen);
    expect(corner.below).toBe(true);
    expect(corner.x).toBeGreaterThanOrEqual(0);
    expect(placeBubble({ x: -500, y: 300, r: 20 }, box, screen).x).toBeLessThan(-500);
    // Reicht die Zugleiste bis dorthin, steht sie ebenfalls darunter.
    expect(placeBubble({ x: 400, y: 300, r: 20 }, box, screen, 290).below).toBe(true);
  });
});

describe('NSC der Szene', () => {
  const token = (id: string, extra: Partial<Token>): Token =>
    ({ id, sceneId: 's', ownerPlayerId: null, characterId: null, ...extra }) as Token;
  it('spricht über den Bogen, wenn er eindeutig ist, sonst über die Figur', () => {
    const tokens = {
      a: token('a', { name: 'Wirt', characterId: 'w' }),
      b: token('b', { name: 'Goblin 10', characterId: 'g' }),
      c: token('c', { name: 'Goblin 2', characterId: 'g' }),
      d: token('d', { name: 'Held', ownerPlayerId: 'p' }),
      e: token('e', { name: 'Fern', sceneId: 'x' }),
    };
    const sheets = { w: { id: 'w', name: 'Wirt' }, g: { id: 'g', name: 'Goblin' } } as never;
    expect(sceneNpcs(sheets, tokens, 's').map((x) => x.id)).toEqual(['c', 'b', 'w']);
  });

  it('liest den Namen aus dem Tabellentext und wählt die Vorlage der Runde', () => {
    expect(npcNameFrom('Mara Holt, braut Bier. Auffällig: Hut.')).toBe('Mara Holt');
    expect(isNpcTable('NSC')).toBe(true);
    expect(isNpcTable('Gerüchte')).toBe(false);
    const c = (templateId: string, ownerPlayerId: string | null) => ({ templateId, ownerPlayerId });
    expect(npcTemplate([c('free', null), c('coc7', 'p'), c('coc7', 'q')])).toBe('coc7');
    expect(npcTemplate([])).toBe('free');
  });
});
