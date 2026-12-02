/**
 * Würfel-Einstellungen ohne three.js: die Oberfläche importiert nur diese Datei,
 * damit three.js erst beim ersten 3D-Wurf geladen wird (eigener Chunk).
 */

/** Voreinstellung der Würfelgröße (0 = klein … 1 = groß). */
export const DICE_SIZE_DEFAULT = 0.4;

export const DICE_STYLES = ['glass', 'marble', 'gem', 'classic'] as const;
export type DiceStyle = (typeof DICE_STYLES)[number];
