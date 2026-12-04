import type { DndClassKey } from './levelup-data';

/**
 * Immer vorbereitete Zauber der SRD-Unterklassen (SRD 5.1, CC-BY-4.0): Domänenzauber
 * (Domäne des Lebens) und Eidzauber (Eid der Hingabe). Sie zählen nicht zur Vorbereitungsgrenze
 * und bleiben bei jeder neuen Vorbereitung bereit. Zirkelzauber (Zirkel des Landes) hängen vom
 * Gelände ab und fehlen bewusst.
 */

type Table = readonly (readonly [number, readonly string[]])[];

/** Klassenstufe → Kompendium-Schlüssel (ohne `srd-s-`). */
const ALWAYS: Partial<Record<DndClassKey, Table>> = {
  cleric: [
    [1, ['bless', 'cure-wounds']],
    [3, ['lesser-restoration', 'spiritual-weapon']],
    [5, ['beacon-of-hope', 'revivify']],
    [7, ['death-ward', 'guardian-of-faith']],
    [9, ['mass-cure-wounds', 'raise-dead']],
  ],
  paladin: [
    [3, ['protection-from-evil-and-good', 'sanctuary']],
    [5, ['lesser-restoration', 'zone-of-truth']],
    [9, ['beacon-of-hope', 'dispel-magic']],
    [13, ['freedom-of-movement', 'guardian-of-faith']],
    [17, ['commune', 'flame-strike']],
  ],
};

/** Schlüssel aller immer vorbereiteten Zauber der SRD-Unterklasse bis zu dieser Klassenstufe. */
export function alwaysPreparedKeys(cls: DndClassKey, level: number): string[] {
  return (ALWAYS[cls] ?? []).filter(([at]) => at <= level).flatMap(([, keys]) => keys);
}
