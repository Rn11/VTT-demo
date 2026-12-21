import { localizeError } from '@vtt/shared';
import { lang } from '../i18n';

/** Etwas hinter dem Anfang, falls das Video mit Schwarz beginnt (s). */
const POSTER_TIME = 0.1;
/** So lange darf das Öffnen dauern (ms). */
const TIMEOUT_MS = 20_000;

const once = (v: HTMLVideoElement, event: string) =>
  new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), TIMEOUT_MS);
    v.addEventListener(event, () => (clearTimeout(timer), resolve()), { once: true });
    v.addEventListener('error', () => (clearTimeout(timer), reject(new Error('video'))), {
      once: true,
    });
  });

/** Standbild eines Videos für Vorschau, Nebel und schwache Geräte (der Server dekodiert keine Videos). */
export async function videoPoster(file: File): Promise<Blob> {
  const url = URL.createObjectURL(file);
  const v = document.createElement('video');
  v.muted = true;
  v.playsInline = true;
  v.preload = 'auto';
  try {
    const loaded = once(v, 'loadeddata');
    v.src = url;
    await loaded;
    if (Number.isFinite(v.duration) && v.duration > 2 * POSTER_TIME) {
      const seeked = once(v, 'seeked');
      v.currentTime = POSTER_TIME;
      await seeked;
    }
    const canvas = document.createElement('canvas');
    canvas.width = v.videoWidth;
    canvas.height = v.videoHeight;
    canvas.getContext('2d')?.drawImage(v, 0, 0);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!blob) throw new Error('canvas');
    return blob;
  } catch {
    throw new Error(localizeError({ code: 'videoUnreadable' }, lang));
  } finally {
    v.removeAttribute('src');
    v.load();
    URL.revokeObjectURL(url);
  }
}
