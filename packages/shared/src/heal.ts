import { z } from 'zod';
import { FT_TO_M, MELEE_REACH } from './range';
import type { Condition, SheetItem } from './types';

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
/** Vorrat zum freien Verteilen (Massen-Heilung). */
const POOL =
  /\b(?:verteilt|distributes?) (?:bis zu |up to )?(\d{1,4}) (?:TP|LP|HP|Trefferpunkte?|Lebenspunkte?|hit points?)(?![a-zäöü])/i;
const EVERYONE = /alle verbündeten|all allies|every ally/i;

type Healing = Pick<SheetItem, 'name'> &
  Partial<Pick<SheetItem, 'note' | 'roll' | 'save' | 'weapon' | 'damageType'>>;

/** Heilt dieser Wurf? Angriffe, Rettungswürfe und alles mit Schadensart nie. */
export function isHealing({ name, note = '', roll = '', save, weapon, damageType }: Healing) {
  if (save || weapon || damageType || name.endsWith('⚔')) return false;
  const fixed = FIXED.test(note) || POOL.test(note);
  if (!roll.trim()) return fixed;
  if (/^\s*\d+\s*$/.test(roll)) return NAME.test(name) || fixed;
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
    roll: (POOL.exec(note) ?? FIXED.exec(note))![1]!,
    ...(step && !it.scale ? { scale: step } : {}),
  };
}

/** Verteilt der Eintrag seine Punkte frei auf mehrere Figuren? */
export const isHealPool = (note = ''): boolean => POOL.test(note);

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
  /** Aus einem Vorrat zugeteilt (nur Wirkender und SL). */
  given?: number;
  /** In welchem Schritt zugeteilt; wird gemeinsam zurückgenommen (nur Server und SL). */
  step?: number;
  /** Untot oder Konstrukt: bleibt ohne Wirkung (nur Server und SL). */
  immune?: true;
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
  /** Zustände, die der Zauber nebenbei beendet (Heilung, Massen-Heilung). */
  ends?: Condition[];
  /** Wurfsumme ist ein Vorrat, den der Wirkende frei verteilt. */
  pool?: HealPool;
}

export interface HealPool {
  /** Heilt höchstens bis zur Hälfte des Maximums (Leben bewahren). */
  half?: true;
}

/** Wen der Wurf heilt; aus einem Vorrat nur, wer schon Punkte hat. */
export const healedTargets = (heal: HealResult): HealTarget[] =>
  heal.pool ? heal.targets.filter((x) => x.done) : heal.targets;

export interface HealShare {
  tokenId: string;
  points: number;
}

/** Noch nicht verteilte Punkte; `given` steht nur beim Wirkenden und der SL. */
export const healPoolLeft = (heal: HealResult, total: number): number =>
  Math.max(0, total - heal.targets.reduce((sum, x) => sum + (x.given ?? 0), 0));

/** So viele Punkte nimmt die Figur noch an; null = unbekannt oder ohne Grenze. */
export function healRoom(
  { hp, hpMax }: { hp: number | null; hpMax: number | null },
  pool: HealPool,
): number | null {
  if (hpMax === null) return null;
  return Math.max(0, (pool.half ? Math.floor(hpMax / 2) : hpMax) - (hp ?? hpMax));
}

/** Reihum gleich viel, höchstens bis zur Grenze; was eine Figur nicht braucht, geht an die anderen. */
export function shareEvenly(total: number, rooms: readonly number[]): number[] {
  const order = rooms.map((room, i) => ({ room, i })).sort((a, b) => a.room - b.room);
  const { points } = order.reduce<{ left: number; points: ReadonlyMap<number, number> }>(
    ({ left, points }, { room, i }, at) => {
      // Der Rest einer krummen Teilung geht an die Figuren mit dem größten Bedarf.
      const give = Math.min(room, Math.floor(left / (order.length - at)));
      return { left: left - give, points: new Map(points).set(i, give) };
    },
    { left: Math.max(0, total), points: new Map() },
  );
  return rooms.map((_, i) => points.get(i) ?? 0);
}

/** Der Reihe nach auffüllen, bis der Vorrat leer ist. */
export function shareFull(total: number, rooms: readonly number[]): number[] {
  return rooms.map((room, i) => {
    const before = rooms.slice(0, i).reduce((a, b) => a + b, 0);
    return Math.min(room, Math.max(0, total - before));
  });
}
