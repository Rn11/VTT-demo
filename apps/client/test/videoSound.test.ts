import { describe, expect, it } from 'vitest';
import { hasSoundTrack } from '../src/lib/videoSound';

describe('Tonspur eines Videos', () => {
  it('liest die Angabe des jeweiligen Browsers', () => {
    expect(hasSoundTrack({ mozHasAudio: true })).toBe(true);
    expect(hasSoundTrack({ mozHasAudio: false })).toBe(false);
    expect(hasSoundTrack({ audioTracks: { length: 1 } })).toBe(true);
    expect(hasSoundTrack({ audioTracks: { length: 0 } })).toBe(false);
    expect(hasSoundTrack({ webkitAudioDecodedByteCount: 512 })).toBe(true);
    expect(hasSoundTrack({ webkitAudioDecodedByteCount: 0 })).toBe(false);
  });

  it('bietet den Ton an, wenn der Browser nichts verrät', () => {
    expect(hasSoundTrack({})).toBe(true);
  });
});
