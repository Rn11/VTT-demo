/** Eigene Angaben der Browser zur Tonspur; eine gemeinsame gibt es nicht. */
export interface SoundInfo {
  /** Firefox */
  mozHasAudio?: boolean;
  /** Safari */
  audioTracks?: { length: number };
  /** Chrome: erst nach den ersten abgespielten Bildern größer 0. */
  webkitAudioDecodedByteCount?: number;
}

/** Hat das laufende Video eine Tonspur? Unbekannter Browser: ja, damit der Ton erreichbar bleibt. */
export function hasSoundTrack(video: object): boolean {
  const v = video as SoundInfo;
  if (v.mozHasAudio !== undefined) return v.mozHasAudio;
  if (v.audioTracks !== undefined) return v.audioTracks.length > 0;
  if (v.webkitAudioDecodedByteCount !== undefined) return v.webkitAudioDecodedByteCount > 0;
  return true;
}
