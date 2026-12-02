import sharp from 'sharp';
import { fogKey, type Fog, type Scene } from '@vtt/shared';

/**
 * Kartenbild für Spieler mit eingebranntem Nebel: verdeckte Bereiche werden schwarz.
 * So verrät auch das heruntergeladene Bild nichts, was unter dem Nebel liegt.
 */

const CACHE_MAX = 16;
const cache = new Map<string, Promise<Buffer>>();

/** SVG-Maske in Bildpixeln: weiß = sichtbar, schwarz = verdeckt (spätere Form gewinnt). */
export function fogMaskSvg(
  fog: Fog,
  scene: Pick<Scene, 'mapWidth' | 'mapHeight'>,
  w: number,
  h: number,
): string {
  const sx = w / scene.mapWidth;
  const sy = h / scene.mapHeight;
  const polys = fog.shapes
    .map((s) => {
      const pts: string[] = [];
      for (let i = 0; i + 1 < s.points.length; i += 2)
        pts.push(`${(s.points[i]! * sx).toFixed(1)},${(s.points[i + 1]! * sy).toFixed(1)}`);
      return `<polygon points="${pts.join(' ')}" fill="${s.op === 'reveal' ? '#fff' : '#000'}"/>`;
    })
    .join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="#000"/>${polys}</svg>`;
}

async function render(file: string, fog: Fog, scene: Scene): Promise<Buffer> {
  const img = sharp(file);
  const meta = await img.metadata();
  const w = meta.width ?? scene.mapWidth;
  const h = meta.height ?? scene.mapHeight;
  const mask = Buffer.from(fogMaskSvg(fog, scene, w, h));
  return img
    .composite([{ input: mask, blend: 'multiply' }])
    .webp({ quality: 85 })
    .toBuffer();
}

/** Gibt das vernebelte Kartenbild zurück (kleiner Speicher-Cache je Datei + Nebelstand). */
export function foggedMap(file: string, fog: Fog, scene: Scene): Promise<Buffer> {
  const key = `${file}|${scene.mapWidth}x${scene.mapHeight}|${fogKey(fog)}`;
  const hit = cache.get(key);
  if (hit) {
    cache.delete(key);
    cache.set(key, hit);
    return hit;
  }
  const p = render(file, fog, scene);
  p.catch(() => cache.delete(key));
  cache.set(key, p);
  while (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value!);
  return p;
}
