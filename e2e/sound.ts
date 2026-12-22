import type { BrowserContext, Page } from './test';

/** Zwei Minuten Stille als WAV. */
export function silentWav(seconds = 120, rate = 8000): Buffer {
  const samples = seconds * rate;
  const head = Buffer.alloc(44);
  head.write('RIFF', 0);
  head.writeUInt32LE(36 + samples, 4);
  head.write('WAVEfmt ', 8);
  head.writeUInt32LE(16, 16);
  head.writeUInt16LE(1, 20);
  head.writeUInt16LE(1, 22);
  head.writeUInt32LE(rate, 24);
  head.writeUInt32LE(rate, 28);
  head.writeUInt16LE(1, 32);
  head.writeUInt16LE(8, 34);
  head.write('data', 36);
  head.writeUInt32LE(samples, 40);
  return Buffer.concat([head, Buffer.alloc(samples, 128)]);
}

type Sound = { src: string; volume: number };
/** Gerade laufende Audio-Elemente der Seite (siehe trackAudio). */
export const playing = (page: Page): Promise<Sound[]> =>
  page.evaluate(() =>
    (window as unknown as { __audios: HTMLAudioElement[] }).__audios
      .filter((el) => !el.paused)
      .map((el) => ({ src: el.src, volume: el.volume })),
  );

/** Alle Audio-Elemente der Seite merken (vor dem Laden aufrufen). */
export function trackAudio(ctx: BrowserContext): Promise<void> {
  return ctx.addInitScript(() => {
    const all: HTMLAudioElement[] = [];
    (window as unknown as { __audios: HTMLAudioElement[] }).__audios = all;
    const Native = window.Audio;
    window.Audio = function (src?: string) {
      const el = new Native(src);
      all.push(el);
      return el;
    } as unknown as typeof Audio;
  });
}
