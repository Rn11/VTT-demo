export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

const FILL = 0.95;
const MIN_SCALE = 0.05;
const MAX_SCALE = 4;

const overlaps = (a: Box, b: Box): boolean =>
  a.left < b.left + b.width &&
  b.left < a.left + a.width &&
  a.top < b.top + b.height &&
  b.top < a.top + a.height;

function place(area: Box, mapWidth: number, mapHeight: number): Box & { scale: number } {
  const fitted = Math.min(area.width / mapWidth, area.height / mapHeight) * FILL;
  const scale = Math.max(MIN_SCALE, Math.min(MAX_SCALE, fitted || 1));
  const width = mapWidth * scale;
  const height = mapHeight * scale;
  return {
    scale,
    width,
    height,
    left: area.left + (area.width - width) / 2,
    top: area.top + (area.height - height) / 2,
  };
}

/**
 * Karte ganz ins Bild. Läge sie mittig teils unter der Werkzeugleiste (unten links), rückt sie
 * daneben oder darüber, je nachdem, wo sie größer bleibt.
 */
export function fitMap(
  screen: { width: number; height: number },
  toolbar: Box | null,
  { mapWidth, mapHeight }: { mapWidth: number; mapHeight: number },
): { scale: number; x: number; y: number } {
  const { width, height } = screen;
  const whole = place({ left: 0, top: 0, width, height }, mapWidth, mapHeight);
  const spot =
    toolbar && overlaps(whole, toolbar)
      ? [
          {
            left: toolbar.left + toolbar.width,
            top: 0,
            width: width - toolbar.left - toolbar.width,
            height,
          },
          { left: 0, top: 0, width, height: toolbar.top },
        ]
          .filter((a) => a.width > 0 && a.height > 0)
          .map((a) => place(a, mapWidth, mapHeight))
          .reduce((best, s) => (s.scale > best.scale ? s : best), { ...whole, scale: 0 })
      : whole;
  const { scale, left, top } = spot.scale > 0 ? spot : whole;
  return { scale, x: left, y: top };
}

/** Lage der Werkzeugleiste auf der Karte (px); null, wenn es keine gibt (Zuschauer). */
export function toolbarBox(canvas: HTMLCanvasElement): Box | null {
  const rail = canvas.closest('.map')?.querySelector('.map-rail');
  if (!rail) return null;
  const r = rail.getBoundingClientRect();
  const c = canvas.getBoundingClientRect();
  return { left: r.left - c.left, top: r.top - c.top, width: r.width, height: r.height };
}
