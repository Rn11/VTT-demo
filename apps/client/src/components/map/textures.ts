import { Texture } from 'pixi.js';

/** Bilder je URL nur einmal laden (Karten und Figuren teilen sich den Speicher). */
const textures = new Map<string, Promise<Texture>>();

export function loadTexture(url: string): Promise<Texture> {
  let p = textures.get(url);
  if (!p) {
    p = (async () => {
      const img = new Image();
      img.src = url;
      await img.decode();
      return Texture.from(img);
    })();
    p.catch(() => textures.delete(url));
    textures.set(url, p);
  }
  return p;
}
