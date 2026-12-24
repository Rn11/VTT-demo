import { stepValue, type Edition, type Steps } from './edition';
import type { DndClassKey } from './levelup-data';

/**
 * Immer vorbereitete Zauber der SRD-Unterklassen (SRD 5.1, CC-BY-4.0): Domänenzauber
 * (Domäne des Lebens) und Eidzauber (Eid der Hingabe). Sie zählen nicht zur Vorbereitungsgrenze
 * und bleiben bei jeder neuen Vorbereitung bereit. Zirkelzauber (Zirkel des Landes) hängen vom
 * Gelände ab und fehlen bewusst. 2024 (SRD 5.2.1) haben mehr Unterklassen und auch Klassen selbst
 * solche Zauber, manche mit freien Einsätzen je langer Rast.
 */

type Table = readonly (readonly [number, readonly string[]])[];
type Tables = Partial<Record<DndClassKey, Table>>;

/** Klassenstufe → Kompendium-Schlüssel (ohne `srd-s-`). */
const SUBCLASS_2014: Tables = {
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

const SUBCLASS_2024: Tables = {
  cleric: [
    [3, ['aid', 'bless', 'cure-wounds', 'lesser-restoration']],
    [5, ['mass-healing-word', 'revivify']],
    [7, ['aura-of-life', 'death-ward']],
    [9, ['greater-restoration', 'mass-cure-wounds']],
  ],
  paladin: [
    [3, ['protection-from-evil-and-good', 'shield-of-faith']],
    [5, ['aid', 'zone-of-truth']],
    [9, ['beacon-of-hope', 'dispel-magic']],
    [13, ['freedom-of-movement', 'guardian-of-faith']],
    [17, ['commune', 'flame-strike']],
  ],
  sorcerer: [
    [3, ['alter-self', 'chromatic-orb', 'command', 'dragons-breath']],
    [5, ['fear', 'fly']],
    [7, ['arcane-eye', 'charm-monster']],
    [9, ['legend-lore', 'summon-dragon']],
  ],
  warlock: [
    [3, ['burning-hands', 'command', 'scorching-ray', 'suggestion']],
    [5, ['fireball', 'stinking-cloud']],
    [7, ['fire-shield', 'wall-of-fire']],
    [9, ['geas', 'insect-plague']],
  ],
};

/** Zauber, die schon die Klasse mitbringt. */
const CLASS_2024: Tables = {
  druid: [[1, ['speak-with-animals']]],
  paladin: [[5, ['find-steed']]],
  ranger: [[1, ['hunters-mark']]],
  warlock: [[9, ['contact-other-plane']]],
};

const ALWAYS: Readonly<Record<Edition, { sub: Tables; cls: Tables }>> = {
  '2014': { sub: SUBCLASS_2014, cls: {} },
  '2024': { sub: SUBCLASS_2024, cls: CLASS_2024 },
};

/** Erzfeind (Waldläufer): Mal des Jägers ohne Zauberplatz. */
export const HUNTERS_MARK_USES: Steps = [
  [17, 6],
  [13, 5],
  [9, 4],
  [5, 3],
  [1, 2],
];

/** Einsätze ohne Zauberplatz je langer Rast, nach Klassenstufe. */
const FREE_CASTS: Readonly<Record<string, Steps>> = {
  'hunters-mark': HUNTERS_MARK_USES,
  'find-steed': [[5, 1]],
  'contact-other-plane': [[9, 1]],
};
export const freeCasts = (key: string, level: number): number =>
  stepValue(FREE_CASTS[key] ?? [], level);

/** Schlüssel aller immer vorbereiteten Zauber bis zu dieser Klassenstufe; `srd` = SRD-Unterklasse. */
export function alwaysPreparedKeys(
  edition: Edition,
  cls: DndClassKey,
  level: number,
  srd = true,
): string[] {
  const { sub, cls: own } = ALWAYS[edition];
  return [...(own[cls] ?? []), ...(srd ? (sub[cls] ?? []) : [])]
    .filter(([at]) => at <= level)
    .flatMap(([, keys]) => keys);
}
