/** Namensschild bleibt auf dem Bildschirm mindestens so groß (px), egal wie weit herausgezoomt. */
export const LABEL_MIN_PX = 12;
export const LABEL_MAX_BOOST = 4;

/** Vergrößerung des Namensschilds, damit es bei kleinem Zoom lesbar bleibt. */
export function labelBoost(fontSize: number, zoom: number): number {
  if (!(fontSize > 0) || !(zoom > 0)) return 1;
  return Math.min(LABEL_MAX_BOOST, Math.max(1, LABEL_MIN_PX / (fontSize * zoom)));
}
