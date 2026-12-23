import { z } from 'zod';
import type { SheetItem } from './types';

/**
 * Heilende Würfe (Heilendes Wort, Heiltrank): merken sich ihre Ziele, damit die gewürfelten Punkte
 * mit einem Klick ankommen. Erkannt am Namen oder am Text („heilt 2W4+2 TP“), so zählen auch
 * selbst angelegte Zauber und Tränke.
 */

/** So viele Figuren heilt ein Wurf höchstens. */
export const HEAL_MAX_TARGETS = 20;
/** Massen-Wunden heilen, Gebet der Heilung … */
const HEAL_GROUP_TARGETS = 6;

export const healSchema = z.object({
  targetIds: z.array(z.string().min(1).max(64)).max(HEAL_MAX_TARGETS),
});

const NAME =
  /heiltrank|heilsalbe|heilende[srn]? (wort|berührung|hände)|wunden heilen|gebet der heilung|selbstheilung|^regeneration\b|healing (word|touch|potion)|potion of ([a-z]+ )?healing|cure wounds|prayer of healing|^(self-healing|regenerate)\b/i;
const TEXT =
  /\b(heilt|heilen|heals?|regains?|restores?)\b[^.,;:]{0,60}?\d+ ?[wd]\d+|\berhält \d+ ?[wd]\d+[^.,;:]{0,12} TP zurück/i;
const GROUP = /^(massen-|mass )|gebet der heilung|prayer of healing|bis zu sechs|up to six/i;
const EVERYONE = /alle verbündeten|all allies|every ally/i;

type Healing = Pick<SheetItem, 'name'> &
  Partial<Pick<SheetItem, 'note' | 'roll' | 'save' | 'weapon' | 'damageType'>>;

/** Heilt dieser Wurf? Angriffe, Rettungswürfe und alles mit Schadensart nie. */
export function isHealing({ name, note = '', roll = '', save, weapon, damageType }: Healing) {
  if (save || weapon || damageType || name.endsWith('⚔')) return false;
  if (!/\d*[dw]\d+/i.test(roll) || /[dw](20|100|%)(?!\d)/i.test(roll)) return false;
  return NAME.test(name) || TEXT.test(note);
}

/** Wirkt nur auf den Wirkenden selbst (Einhorn). */
export const isSelfHealing = (name: string): boolean => /selbstheilung|self-healing/i.test(name);

/** Wie viele Figuren der Zauber heilt. */
export function healLimit(name: string, note = ''): number {
  if (EVERYONE.test(note)) return HEAL_MAX_TARGETS;
  return GROUP.test(name) || GROUP.test(note) ? HEAL_GROUP_TARGETS : 1;
}

export interface HealTarget {
  tokenId: string;
  name: string;
  /** Punkte sind angekommen. */
  done?: true;
  /** Für den Betrachter: Er darf dieses Ziel heilen (setzt der Server je Spieler). */
  may?: true;
  /** Zur Gruppe gehörig: Der Wirkende heilt es selbst (nur Server und SL). */
  ally?: true;
  /** Spieler, dem die Figur gehört (nur Server und SL). */
  owner?: string;
  /** Für andere Spieler nicht zu sehen (nur Server und SL). */
  secret?: true;
  /** Spieler kennen den Namen nicht (nur Server und SL). */
  unknown?: boolean;
}

/** Heilung an einem Wurf: Ziele und wer die Punkte schon hat. */
export interface HealResult {
  targets: HealTarget[];
}
