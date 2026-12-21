/**
 * Animierte Bilder (Karten, Figuren): neben dem Standbild liegt die bewegte Datei.
 * Das Format steckt in der Datei-ID (`…~webm`): So wissen auch Spieler, die die Dateiliste nie
 * bekommen, dass sich ein Bild bewegt, und nur bei IDs, die sie ohnehin kennen.
 */
export const ANIMATION_MIMES = {
  webm: 'video/webm',
  mp4: 'video/mp4',
  webp: 'image/webp',
  gif: 'image/gif',
} as const;
export type AnimationFormat = keyof typeof ANIMATION_MIMES;

/** Trennzeichen kommt in erzeugten IDs (base64url) nicht vor und ist in URLs erlaubt. */
const SEPARATOR = '~';

export const withAnimation = (id: string, format: AnimationFormat | null): string =>
  format ? `${id}${SEPARATOR}${format}` : id;

/** Format der bewegten Fassung oder null (Standbild, Audio). */
export function animationFormat(assetId: string): AnimationFormat | null {
  const ext = assetId.split(SEPARATOR)[1];
  return ext !== undefined && Object.hasOwn(ANIMATION_MIMES, ext) ? (ext as AnimationFormat) : null;
}
