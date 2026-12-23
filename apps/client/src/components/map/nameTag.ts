/** Namensschild bleibt auf dem Bildschirm mindestens so groß (px), egal wie weit herausgezoomt. */
export const LABEL_MIN_PX = 12;
export const LABEL_MAX_BOOST = 4;

/**
 * Vergrößerung des Namensschilds, damit es bei kleinem Zoom lesbar bleibt.
 * `scale` = gewählte Schriftgröße auf diesem Gerät (1 = normal).
 */
export function labelBoost(fontSize: number, zoom: number, scale = 1): number {
  if (!(fontSize > 0) || !(zoom > 0)) return scale;
  return scale * Math.min(LABEL_MAX_BOOST, Math.max(1, LABEL_MIN_PX / (fontSize * zoom)));
}

/** Namensschild höchstens so breit (Anteil am Rasterfeld), damit Nachbarn sich nicht überdecken. */
export const LABEL_MAX_CELLS = 0.96;

/** Ein gekürzter Name mit weniger Buchstaben sagt nichts mehr. */
export const MIN_NAME_LETTERS = 3;

/**
 * Kürzt einen Namen mit „…“, bis `measure` höchstens `maxWidth` liefert (binäre Suche).
 * Mindestens ein Zeichen bleibt stehen.
 */
export function fitName(name: string, maxWidth: number, measure: (s: string) => number): string {
  if (measure(name) <= maxWidth) return name;
  const chars = Array.from(name);
  let lo = 1;
  let hi = chars.length - 1;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (measure(`${chars.slice(0, mid).join('').trimEnd()}…`) <= maxWidth) lo = mid;
    else hi = mid - 1;
  }
  return `${chars.slice(0, lo).join('').trimEnd()}…`;
}
