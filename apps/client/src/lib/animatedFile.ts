/** Bit „Animation“ im VP8X-Kopf einer WebP-Datei (Byte 20). */
const WEBP_ANIMATION_FLAG = 0x02;
const HEADER_BYTES = 21;

/** Bewegte Datei (Video, GIF, animiertes WebP)? Der Zuschnitt würde sie zum Standbild machen. */
export async function isAnimatedFile(file: Blob): Promise<boolean> {
  if (file.type.startsWith('video/') || file.type === 'image/gif') return true;
  if (file.type !== 'image/webp') return false;
  const head = new Uint8Array(await file.slice(0, HEADER_BYTES).arrayBuffer());
  const extended = String.fromCharCode(...head.subarray(12, 16)) === 'VP8X';
  return extended && ((head[20] ?? 0) & WEBP_ANIMATION_FLAG) !== 0;
}
