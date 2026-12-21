/*
 * Quadratischer Bildausschnitt für runde Figuren. Mitte in Bildpixeln; Zoom 1 = der Kreis
 * füllt die kurze Kante, kleiner = ganzes Bild mit durchsichtigem Rand.
 */

export interface Size {
  w: number;
  h: number;
}

export interface Crop {
  cx: number;
  cy: number;
  zoom: number;
}

export const CROP_MAX_ZOOM = 8;
const OUT_MIN = 128;
const OUT_MAX = 512;
/** Hochformat: Gesichter sitzen meist oben, Ausschnitt entsprechend ansetzen. */
const PORTRAIT_TOP = 0.2;

/** Kleinster Zoom: das ganze Bild passt in den Ausschnitt. */
export const minZoom = (img: Size): number => Math.min(img.w, img.h) / Math.max(img.w, img.h);

/** Kantenlänge des Ausschnitts in Bildpixeln. */
export const cropSide = (img: Size, zoom: number): number => Math.min(img.w, img.h) / zoom;

/** Mitte so begrenzen, dass kein Rand entsteht; passt die Achse ganz hinein, wird zentriert. */
const clampAxis = (c: number, side: number, length: number): number =>
  side >= length ? length / 2 : Math.min(Math.max(c, side / 2), length - side / 2);

export function clampCrop(img: Size, crop: Crop): Crop {
  const zoom = Math.min(CROP_MAX_ZOOM, Math.max(minZoom(img), crop.zoom));
  const side = cropSide(img, zoom);
  return { zoom, cx: clampAxis(crop.cx, side, img.w), cy: clampAxis(crop.cy, side, img.h) };
}

export function initialCrop(img: Size): Crop {
  const side = cropSide(img, 1);
  return clampCrop(img, {
    zoom: 1,
    cx: img.w / 2,
    cy: side / 2 + Math.max(0, img.h - side) * PORTRAIT_TOP,
  });
}

/** Bild um Anteile der Ausschnittsbreite verschieben (Ziehen nach rechts = Ausschnitt nach links). */
export function panCrop(img: Size, crop: Crop, dx: number, dy: number): Crop {
  const side = cropSide(img, crop.zoom);
  return clampCrop(img, { ...crop, cx: crop.cx - dx * side, cy: crop.cy - dy * side });
}

export const zoomCrop = (img: Size, crop: Crop, factor: number): Crop =>
  clampCrop(img, { ...crop, zoom: crop.zoom * factor });

/** Lage des ganzen Bildes auf einer quadratischen Fläche der Kantenlänge `out`. */
export function placeImage(img: Size, crop: Crop, out: number) {
  const side = cropSide(img, crop.zoom);
  const k = out / side;
  return { x: (side / 2 - crop.cx) * k, y: (side / 2 - crop.cy) * k, w: img.w * k, h: img.h * k };
}

/** Kantenlänge der fertigen Figur: nicht größer als nötig. */
export const outputSize = (img: Size, crop: Crop): number =>
  Math.round(Math.min(OUT_MAX, Math.max(OUT_MIN, cropSide(img, crop.zoom))));
