import { z } from 'zod';
import { FT_TO_M, MELEE_REACH } from './range';
import type { SheetItem } from './types';

/**
 * Heilende Würfe (Heilendes Wort, Heiltrank): merken sich ihre Ziele, damit die gewürfelten Punkte
 * mit einem Klick ankommen. Erkannt am Namen oder am Text („heilt 2W4+2 TP“), so zählen auch
 * selbst angelegte Zauber und Tränke. Feste Werte („heilt 70 TP“) gelten als Wurf ohne Würfel.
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
/** Gute Beeren: je Figur eine Beere. */
const HEAL_BERRIES = 10;
const BERRIES = /zehn beeren|ten berries/i;
/** Fester Wert; „heilt 5 TP je Stufe“ oder „am Zuganfang“ ist keiner. */
const FIXED =
  /\b(?:heilt|heals?|restores?) (\d{1,4}) (?:TP|LP|HP|Trefferpunkte?|Lebenspunkte?|hit points?)(?![a-zäöü]|\/)(?! (?:jede[mnrs]?|je|jeweils|pro|per|zu|bei|am|in|at|each|every)\b)/i;
const FIXED_STEP = /\(\+(\d{1,4}) (?:je höherem Grad|per higher level)\)/i;
const EVERYONE = /alle verbündeten|all allies|every ally/i;

type Healing = Pick<SheetItem, 'name'> &
  Partial<Pick<SheetItem, 'note' | 'roll' | 'save' | 'weapon' | 'damageType'>>;

/** Heilt dieser Wurf? Angriffe, Rettungswürfe und alles mit Schadensart nie. */
export function isHealing({ name, note = '', roll = '', save, weapon, damageType }: Healing) {
  if (save || weapon || damageType || name.endsWith('⚔')) return false;
  if (!roll.trim()) return FIXED.test(note);
  if (/^\s*\d+\s*$/.test(roll)) return NAME.test(name) || FIXED.test(note);
  if (!/\d*[dw]\d+/i.test(roll) || /[dw](20|100|%)(?!\d)/i.test(roll)) return false;
  return NAME.test(name) || TEXT.test(note);
}

/**
 * Eintrag mit festem Heilwert im Text, aber leerem Würfelfeld („Heilung“): Wert und Zuschlag je
 * höherem Grad aus dem Text. Alles andere bleibt, wie es ist.
 */
export function withFixedHeal<T extends Healing & Pick<SheetItem, 'roll'> & { scale?: string }>(
  it: T,
): T {
  if (it.roll.trim() || !isHealing(it)) return it;
  const note = it.note ?? '';
  const step = FIXED_STEP.exec(note)?.[1];
  return {
    ...it,
    roll: FIXED.exec(note)![1]!,
    ...(step && !it.scale ? { scale: step } : {}),
  };
}

/** Shadowdark: „nah“ sind 30 Fuß. */
const NEAR = 9;
const LENGTH = /(\d+(?:\.\d+)?)[\s-]*(m|meter|ft|feet|fuß)(?![a-zäöü])/g;

/**
 * Wie weit die Heilung reicht (Meter), aus der Kurzinfo der Notiz („18 m, Kugel 9 m“ = 27).
 * Tränke und Salben ohne Angabe: Armlänge. undefined = unbekannt, dann prüft niemand.
 */
export function healRange({ kind, note }: Pick<SheetItem, 'kind' | 'note'>): number | undefined {
  const info = (note.split(' – ')[0] ?? '').toLowerCase().replace(/(\d),(\d)/g, '$1.$2');
  if (/berührung|\btouch\b/.test(info)) return MELEE_REACH;
  const [first, second] = [...info.matchAll(LENGTH)].map(([, n, unit]) =>
    unit!.startsWith('m') ? Number(n) : Math.round(Number(n) * FT_TO_M * 10) / 10,
  );
  if (first !== undefined) return first + (/kugel|radius|sphere/.test(info) ? (second ?? 0) : 0);
  if (/\bnah\b|\bnear\b/.test(info)) return NEAR;
  return kind === 'item' ? MELEE_REACH : undefined;
}

/** Wirkt nur auf den Wirkenden selbst (Einhorn). */
export const isSelfHealing = (name: string): boolean => /selbstheilung|self-healing/i.test(name);

/** Wie viele Figuren der Zauber heilt. */
export function healLimit(name: string, note = ''): number {
  if (EVERYONE.test(note)) return HEAL_MAX_TARGETS;
  if (BERRIES.test(note)) return HEAL_BERRIES;
  return GROUP.test(name) || GROUP.test(note) ? HEAL_GROUP_TARGETS : 1;
}

export interface HealTarget {
  tokenId: string;
  name: string;
  /** Punkte sind angekommen. */
  done?: true;
  /** Außer Reichweite beim Wurf: Abstand und Reichweite in Metern (nur Wirkender und SL). */
  far?: { dist: number; max: number };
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
