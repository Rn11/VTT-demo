import { describe, expect, it } from 'vitest';
import {
  AUDIO_FADE_MS,
  SwapFade,
  WEATHER_FADE_MS,
  fadeDone,
  fadeValue,
} from '../src/lib/crossfade';

describe('Überblenden', () => {
  it('blendet linear und bleibt am Ziel stehen', () => {
    const f = { from: 1, to: 0, start: 100 };
    expect(fadeValue(f, 0)).toBe(1);
    expect(fadeValue(f, 100 + AUDIO_FADE_MS / 2)).toBeCloseTo(0.5);
    expect(fadeValue(f, 100 + AUDIO_FADE_MS * 3)).toBe(0);
    expect(fadeDone(f, 100 + AUDIO_FADE_MS - 1)).toBe(false);
    expect(fadeDone(f, 100 + AUDIO_FADE_MS)).toBe(true);
  });

  it('blendet altes Wetter erst aus, dann neues ein', () => {
    const f = new SwapFade<string>('none', 'none');
    f.step('rain', 0, false);
    expect([f.shown, f.alpha]).toEqual(['rain', 0]);
    f.step('rain', WEATHER_FADE_MS, false);
    expect(f.alpha).toBe(1);
    f.step('snow', WEATHER_FADE_MS * 1.5, false);
    expect(f.shown).toBe('rain');
    expect(f.alpha).toBeCloseTo(0.5);
    f.step('snow', WEATHER_FADE_MS * 2.1, false);
    expect([f.shown, f.alpha]).toEqual(['snow', 0]);
    f.step('snow', WEATHER_FADE_MS * 3.2, false);
    expect(f.alpha).toBe(1);
  });

  it('springt bei weniger Bewegung sofort', () => {
    const f = new SwapFade<string>('rain', 'none');
    f.step('snow', 0, true);
    expect([f.shown, f.alpha]).toEqual(['snow', 1]);
  });
});
