import { Texture, type Sprite } from 'pixi.js';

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

/** Bild aus dem Speicher werfen (z. B. veralteter Nebelstand der Karte). */
export function dropTexture(url: string): void {
  const p = textures.get(url);
  textures.delete(url);
  void p?.then((tex) => tex.destroy(true)).catch(() => undefined);
}

/** Handys/Tablets: auch bei großer GPU-Grenze nicht mehr laden (Speicher). */
const TOUCH_TEXTURE_LIMIT = 4096;
const FALLBACK_TEXTURE_LIMIT = 4096;
let textureLimit: number | null = null;

/** Größte Kantenlänge, die dieses Gerät als Kartenbild sicher darstellt. */
export function mapTextureLimit(): number {
  if (textureLimit !== null) return textureLimit;
  let gpu = FALLBACK_TEXTURE_LIMIT;
  try {
    const gl = document.createElement('canvas').getContext('webgl');
    if (gl) gpu = Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)) || gpu;
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
  } catch {
    // ohne WebGL: vorsichtiger Standardwert
  }
  const touch = window.matchMedia?.('(pointer: coarse)').matches ?? false;
  // Auf Zweierpotenz abrunden: Der Server kennt nur diese Stufen.
  const capped = touch ? Math.min(gpu, TOUCH_TEXTURE_LIMIT) : gpu;
  textureLimit = 2 ** Math.floor(Math.log2(Math.max(512, capped)));
  return textureLimit;
}

/**
 * Zeichenfläche eines Sprites auf neue Maße bringen (leert sie). Die Textur bleibt dieselbe: Eine
 * gerade noch gezeichnete zu zerstören lässt Pixi beim nächsten Bild abstürzen, die Karte bleibt
 * dann schwarz.
 */
export function resizeCanvas(
  sprite: Sprite,
  canvas: HTMLCanvasElement,
  width: number,
  height: number,
): void {
  if (sprite.texture !== Texture.EMPTY) sprite.texture.source.resize(width, height);
  canvas.width = width;
  canvas.height = height;
}

/** Fertig gemalte Zeichenfläche anzeigen, auf `width` × `height` Kartenpixel gestreckt. */
export function showCanvas(
  sprite: Sprite,
  canvas: HTMLCanvasElement,
  width: number,
  height: number,
): void {
  if (sprite.texture === Texture.EMPTY) {
    const texture = Texture.from(canvas);
    // Nur dann zieht der Sprite neue Maße nach; sonst deckt er nach dem Wechsel die Karte nicht ganz.
    texture.dynamic = true;
    sprite.texture = texture;
  } else sprite.texture.source.update();
  sprite.width = width;
  sprite.height = height;
}
