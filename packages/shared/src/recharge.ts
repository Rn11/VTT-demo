import { rollDice, type Rng } from './dice';
import { DAY, HOUR } from './gametime';
import type { SheetItem } from './types';

/**
 * Aufladen bei Morgendämmerung (D&D 5e, SRD): Magische Gegenstände mit Ladungen erhalten
 * „täglich bei Morgendämmerung“ Ladungen zurück (z. B. Zauberstab 1W6+1) oder sind wieder voll
 * („1×/Tag“). Eine lange Rast füllt sie nicht auf; das tut die Spielzeit, wenn sie 06:00 überschreitet.
 * Nur Gegenstände (`kind: 'item'`): Klassenmerkmale „1/Tag“ frischen weiter bei Rast auf.
 */

/** Morgendämmerung = 06:00 Uhr Spielzeit. */
export const DAWN_HOUR = 6;

/** Höchstens so viele Morgen werden einzeln ausgewürfelt (danach ist ohnehin alles voll). */
const MAX_DAWNS_ROLLED = 30;

const DAILY =
  /täglich|morgendämmerung|im morgengrauen|(?:pro|je|am) tag|[×x]?\s*\/\s*tag\b|\bdaily\b|\bat dawn\b|per day|\/\s*day\b/i;
const CHARGE = /ladung|charge/i;
const DICE = /(\d*)\s*[wd]\s*(\d+)(?:\s*([+−-])\s*(\d+))?/i;

export interface Recharge {
  /** Zurückgewonnene Ladungen je Morgen als Würfelausdruck; null = wieder voll. */
  roll: string | null;
}

/** Lädt dieser Eintrag bei Morgendämmerung auf? Liest Notiz (Kurzinfo + Text vom Kompendium). */
export function dawnRecharge(it: SheetItem): Recharge | null {
  if (it.kind !== 'item' || it.usesMax === null || it.usesMax <= 0) return null;
  if (!DAILY.test(it.note)) return null;
  for (const sentence of it.note.split(/[.;]\s+|\s+–\s+/)) {
    if (!CHARGE.test(sentence) || !DAILY.test(sentence)) continue;
    const m = DICE.exec(sentence);
    if (!m) continue;
    const sign = m[3] === '+' ? '+' : '-';
    const mod = m[4] ? `${sign}${m[4]}` : '';
    return { roll: `${m[1] || '1'}d${m[2]}${mod}` };
  }
  return { roll: null };
}

/** Anzahl Morgendämmerungen (06:00) im Zeitraum (vorher, nachher]. */
export function dawnsBetween(before: number, after: number): number {
  if (after <= before) return 0;
  const k = (s: number) => Math.floor((s - DAWN_HOUR * HOUR) / DAY);
  return k(after) - k(before);
}

export interface RechargeGain {
  name: string;
  gained: number;
  uses: number;
  usesMax: number;
}

/** Ladungen nach `dawns` Morgen auffüllen; unveränderte Liste (gleiche Referenz), wenn nichts passiert. */
export function rechargeAtDawn(
  items: readonly SheetItem[],
  dawns: number,
  rng: Rng,
): { items: readonly SheetItem[]; gains: RechargeGain[] } {
  if (dawns <= 0) return { items, gains: [] };
  const gains: RechargeGain[] = [];
  const next = items.map((it) => {
    const r = dawnRecharge(it);
    const max = it.usesMax ?? 0;
    const cur = Math.min(it.uses ?? max, max);
    if (!r || cur >= max) return it;
    let uses = cur;
    for (let i = 0; i < Math.min(dawns, MAX_DAWNS_ROLLED) && uses < max; i++)
      uses = r.roll ? Math.min(max, uses + Math.max(0, rollDice(r.roll, rng).total)) : max;
    if (dawns > MAX_DAWNS_ROLLED) uses = max;
    if (uses === cur) return it;
    gains.push({ name: it.name, gained: uses - cur, uses, usesMax: max });
    return { ...it, uses };
  });
  return gains.length ? { items: next, gains } : { items, gains };
}
