import { z } from 'zod';
import type { Scene } from './types';
import type { Footprint } from './advantage';
import { heightCells } from './height';

/**
 * Nah- und Fernkampf (D&D 5e). Reichweiten in Metern: `melee` = Reichweite im Nahkampf,
 * `normal`/`long` = normale und lange Reichweite im Fernkampf (Wurfwaffen haben beides).
 */
export interface AttackRange {
  melee?: number;
  normal?: number;
  long?: number;
}

const meters = z.number().finite().min(0).max(10_000);
export const attackRangeSchema = z
  .object({
    melee: meters.optional(),
    normal: meters.optional(),
    long: meters.optional(),
  })
  .refine((r) => r.melee !== undefined || r.normal !== undefined);

export type AttackKind = 'melee' | 'ranged';

/** Normale Nahkampf-Reichweite (1 Feld). */
export const MELEE_REACH = 1.5;
/** Waffen mit der Eigenschaft „weitreichend“ (2 Felder). */
export const LONG_REACH = 3;
const WEAPON_REACH_MAX = 6;
/** Wurfwaffe ohne Angabe (Dolch, Speer). */
const THROWN_DEFAULT = { normal: 6, long: 18 };
/** Fuß → Meter wie im deutschen SRD (5 ft = 1,5 m). */
export const FT_TO_M = 0.3;

const NUM = String.raw`(\d+(?:\.\d+)?)`;
const UNIT = String.raw`\s*(m|meter|ft\.?|feet|fuß)(?![a-zäöü])`;
const PAIR = new RegExp(`${NUM}\\s*/\\s*${NUM}${UNIT}`);
const SINGLE = new RegExp(`${NUM}${UNIT}`);
const SINGLES = new RegExp(`${NUM}${UNIT}`, 'g');

const toM = (n: string, unit: string): number => {
  const v = Number(n);
  return /^(ft|feet|fuß)/.test(unit) ? Math.round(v * FT_TO_M * 10) / 10 : v;
};

/**
 * Reichweite aus Text lesen („Nahkampf, 1,5 m“, „Fernkampf, 24/96 m“, „Nahkampf oder Wurf 6/18 m“,
 * „Melee, reach 10 ft“, „Ranged spell attack“ samt „36 m“). undefined = weder Nah- noch Fernkampf.
 */
export function parseAttackRange(text: string): AttackRange | undefined {
  const t = text.toLowerCase().replace(/(\d),(\d)/g, '$1.$2');
  const melee = /nahkampf|melee|berührung|\btouch\b/.test(t);
  const thrown = /\bwurf\b|thrown/.test(t);
  const ranged = thrown || /fernkampf|ranged/.test(t);
  if (!melee && !ranged) return undefined;
  const pair = PAIR.exec(t);
  const rest = pair ? t.replace(pair[0], ' ') : t;
  const single = SINGLE.exec(rest);
  const one = single ? toM(single[1]!, single[2]!) : undefined;
  // „Melee or Ranged: reach 5 ft or range 30 ft“: erste Angabe Nahkampf, zweite Fernkampf.
  const both = melee && ranged && !pair ? [...rest.matchAll(SINGLES)] : [];
  if (both.length >= 2) {
    const far = toM(both[1]![1]!, both[1]![2]!);
    return { melee: toM(both[0]![1]!, both[0]![2]!), normal: far, long: far };
  }
  const out: AttackRange = {};
  if (melee) out.melee = one !== undefined && !(ranged && !pair) ? one : MELEE_REACH;
  if (ranged) {
    if (pair) {
      out.normal = toM(pair[1]!, pair[3]!);
      out.long = toM(pair[2]!, pair[3]!);
    } else if (one !== undefined && !melee) {
      // Fernkampf-Zauber: eine Reichweite, keine lange.
      out.normal = one;
      out.long = one;
    } else if (thrown) {
      Object.assign(out, THROWN_DEFAULT);
    }
  }
  if (out.melee === undefined && out.normal === undefined) return undefined;
  return out;
}

const REACH_WORD = /weitreichend|reichweite|\breach\b/;

/** Waffennotiz ohne „Nahkampf“ („Kriegswaffe · Reichweite 3 m“, „weitreichend“): Reichweite in Metern. */
export function reachFromNote(note: string): number | undefined {
  const t = note.toLowerCase().replace(/(\d),(\d)/g, '$1.$2');
  if (!REACH_WORD.test(t) || PAIR.test(t)) return undefined;
  const one = SINGLE.exec(t);
  if (!one) return LONG_REACH;
  const reach = toM(one[1]!, one[2]!);
  // „Reichweite 18 m“ meint einen Wurf oder Schuss.
  return reach <= WEAPON_REACH_MAX ? reach : undefined;
}

const fmt = (n: number, lang: 'de' | 'en'): string =>
  lang === 'de' ? String(n).replace('.', ',') : String(n);

/** Anzeige für Eingabefelder; lässt sich mit `parseAttackRange` zurücklesen. */
export function formatAttackRange(r: AttackRange | undefined, lang: 'de' | 'en' = 'de'): string {
  if (!r) return '';
  const parts: string[] = [];
  if (r.melee !== undefined)
    parts.push(`${lang === 'de' ? 'Nahkampf' : 'Melee'} ${fmt(r.melee, lang)} m`);
  if (r.normal !== undefined) {
    const span =
      r.long !== undefined && r.long !== r.normal
        ? `${fmt(r.normal, lang)}/${fmt(r.long, lang)}`
        : fmt(r.normal, lang);
    parts.push(`${lang === 'de' ? 'Fernkampf' : 'Ranged'} ${span} m`);
  }
  return parts.join(', ');
}

/** Meter je Rasterfeld der Szene (Einheit m oder ft; sonst 1,5 m). */
export function metersPerCell(scene: Pick<Scene, 'gridDistance' | 'gridUnit'>): number {
  const u = scene.gridUnit.trim().toLowerCase();
  if (/^(m|meters?|metres?)$/.test(u)) return scene.gridDistance;
  if (/^(ft\.?|feet|foot|fuß)$/.test(u))
    return Math.round(scene.gridDistance * FT_TO_M * 100) / 100;
  return MELEE_REACH;
}

/** Abstand von Rand zu Rand in Feldern (direkt daneben = 1, Diagonale und Höhe zählen wie gerade). */
export function cellsBetween(a: Footprint, b: Footprint, gridSize: number): number {
  const center = Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)) / gridSize;
  const flat = center - (a.size + b.size) / 2 + 1;
  return Math.max(1, Math.round(Math.max(flat, heightCells(a, b))));
}

/** Urteil über einen Angriff auf ein Ziel in `dist` Metern. */
export type RangeVerdict =
  { kind: AttackKind; long: boolean } | { blocked: 'reach' | 'range'; dist: number };

const EPS = 0.01;

/** Nahkampf, wenn in Reichweite; sonst Fernkampf (lange Reichweite = Nachteil); darüber gesperrt. */
export function classifyAttack(r: AttackRange, dist: number): RangeVerdict {
  if (r.melee !== undefined && dist <= r.melee + EPS) return { kind: 'melee', long: false };
  if (r.normal === undefined) return { blocked: 'reach', dist };
  if (dist <= r.normal + EPS) return { kind: 'ranged', long: false };
  if (dist <= (r.long ?? r.normal) + EPS) return { kind: 'ranged', long: true };
  return { blocked: 'range', dist };
}
