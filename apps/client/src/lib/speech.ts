import { splitRefs, type Message, type Speech } from '@vtt/shared';
import { messageText } from '../i18n';
import { deviceSwitch } from './deviceSetting';
import { refText } from './markdown';

/*
 * Sprechblasen über den Figuren und das große Gesprächsbild. Flüchtig: Der Server meldet nur, wer
 * spricht; der Text kommt aus der schon gefilterten Nachricht.
 */

/** Je Gerät abschaltbar. */
export const useSpeechShown = deviceSwitch('vtt.speech', () => true);

/** Eine Blase soll die Karte nicht zudecken; ganz steht der Text im Protokoll. */
export const BUBBLE_MAX_CHARS = 160;

const BUBBLE_MS = { base: 2500, perChar: 55, min: 4000, max: 12_000 };
const TALK_MS = { base: 4000, perChar: 70, min: 7000, max: 45_000 };

export interface Bubble {
  messageId: string;
  text: string;
  /** Ende der Anzeige (`Date.now()`). */
  until: number;
}

export interface Talk extends Bubble {
  name: string;
  image: string | null;
}

export interface SpeechState {
  /** Sprechblasen nach Figur. */
  bubbles: Record<string, Bubble>;
  /** Großes Gesprächsbild (höchstens eins). */
  talk: Talk | null;
}

export const NO_SPEECH: SpeechState = { bubbles: {}, talk: null };

/** Zeit zum Lesen, begrenzt nach unten und oben. */
export const readingMs = (text: string, big: boolean): number => {
  const { base, perChar, min, max } = big ? TALK_MS : BUBBLE_MS;
  return Math.min(max, Math.max(min, base + perChar * text.length));
};

/** Gesagtes als reiner Text: Verweise und Würfel nur mit ihrer Beschriftung. */
export function spokenText(m: Message): string {
  if (m.i18n || m.language?.unknown) return messageText(m);
  return splitRefs(m.text)
    .map((p) => (typeof p === 'string' ? p : refText(p)))
    .join('');
}

export function shorten(text: string, max: number): string {
  const chars = Array.from(text);
  return chars.length <= max
    ? text
    : `${chars
        .slice(0, max - 1)
        .join('')
        .trimEnd()}…`;
}

/** Neuer Stand nach einer Meldung; Abgelaufenes fällt dabei weg. */
export function withSpeech(
  state: SpeechState,
  speech: Speech,
  messages: readonly Message[],
  now: number,
): SpeechState {
  const m = messages.findLast((x) => x.id === speech.messageId);
  if (!m) return state;
  const full = spokenText(m);
  const { messageId, tokenIds, image } = speech;
  if (speech.big) {
    const until = now + readingMs(full, true);
    const name = m.characterName ?? m.authorName;
    // Groß statt Blase: Eine ältere Blase derselben Figur verschwindet.
    const bubbles = Object.fromEntries(
      Object.entries(state.bubbles).filter(([id]) => !tokenIds.includes(id)),
    );
    return { bubbles, talk: { messageId, text: full, until, name, image } };
  }
  const text = shorten(full.replace(/\s+/g, ' '), BUBBLE_MAX_CHARS);
  const bubble = { messageId, text, until: now + readingMs(text, false) };
  const live = Object.entries(state.bubbles).filter(([, b]) => b.until > now);
  return {
    ...state,
    bubbles: {
      ...Object.fromEntries(live),
      ...Object.fromEntries(tokenIds.map((id) => [id, bubble])),
    },
  };
}
