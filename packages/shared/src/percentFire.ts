import { z } from 'zod';
import { formatTerm, parseDice } from './dice';

/**
 * Feuerarten in Call of Cthulhu und Delta Green: mehrere Einzelschüsse (je ein eigener Wurf),
 * Feuerstöße und Dauerfeuer (ein Wurf für mehrere Kugeln), samt Munition.
 */

/** Was eine Waffe höchstens kann (Angabe am Gegenstand). */
export const FIRE_RATES = ['single', 'double', 'triple', 'burst', 'auto'] as const;
export type FireRate = (typeof FIRE_RATES)[number];

/** Gewählte Feuerart eines Angriffs; fehlt = ein einzelner Schuss. */
export const FIRE_MODES = [
  'double',
  'triple',
  'burst',
  'longBurst',
  'auto',
  'auto2',
  'auto3',
] as const;
export type FireMode = (typeof FIRE_MODES)[number];
export const fireModeSchema = z.enum(FIRE_MODES);

type System = 'coc7' | 'deltagreen';

const MODES: Record<System, Record<FireRate, readonly FireMode[]>> = {
  coc7: {
    single: [],
    double: ['double'],
    triple: ['double', 'triple'],
    burst: ['burst'],
    auto: ['burst', 'auto', 'auto2', 'auto3'],
  },
  deltagreen: {
    single: [],
    double: [],
    triple: [],
    burst: ['burst', 'longBurst'],
    auto: ['burst', 'longBurst'],
  },
};
export const fireModes = (system: System, rate: FireRate): readonly FireMode[] =>
  MODES[system][rate];

/** Feuerarten zur Auswahl am Bogen: nur, was im System etwas ändert. */
export const fireRates = (system: System): readonly FireRate[] =>
  system === 'coc7' ? FIRE_RATES : ['single', 'burst'];

const SHOTS = /(?:schüsse pro runde|shots per round)\s*\d+\s*\((\d)\)/i;
const FULL_AUTO = /vollautomat|dauerfeuer|full[- ]auto/i;
const BURST = /feuersto(?:ß|ss)|\bburst\b/i;

/** Feuerart aus der Notiz, sonst nach der Fertigkeit: Faustfeuerwaffen schießen bis zu dreimal. */
export function fireRateOf(skill: string, note: string): FireRate {
  if (FULL_AUTO.test(note)) return 'auto';
  if (BURST.test(note)) return 'burst';
  const shots = Number(SHOTS.exec(note)?.[1] ?? 0);
  if (shots) return shots >= 3 ? 'triple' : shots === 2 ? 'double' : 'single';
  return skill === 'handgun' ? 'triple' : 'single';
}

/** Tödlichkeit eines Feuerstoßes (Delta Green), falls die Waffe keinen höheren Wert hat. */
export const BURST_LETHALITY = 10;

const BURST_ROUNDS = 3;
const LONG_BURST_ROUNDS = 5;
/** Dauerfeuer: ein Zehntel der Fertigkeit, mindestens drei Kugeln je Salve. */
const volleySize = (skill: number): number => Math.max(BURST_ROUNDS, Math.floor(skill / 10));

export interface FirePlan {
  /** Einzeln ausgewürfelte Schüsse bzw. Salven. */
  rolls: number;
  /** Kugeln je Wurf. */
  rounds: number;
  /** Strafwürfel auf jeden Wurf. */
  penalty: number;
  /** Zusätzlicher Strafwürfel ab dem zweiten Wurf. */
  rising: boolean;
}

/** Ablauf einer Feuerart; `skill` = Wert der Fertigkeit. */
export function firePlan(mode: FireMode | undefined, skill: number): FirePlan {
  const plain: FirePlan = { rolls: 1, rounds: 1, penalty: 0, rising: false };
  switch (mode) {
    case undefined:
      return plain;
    case 'double':
      return { ...plain, rolls: 2, penalty: 1 };
    case 'triple':
      return { ...plain, rolls: 3, penalty: 1 };
    case 'burst':
      return { ...plain, rounds: BURST_ROUNDS };
    case 'longBurst':
      return { ...plain, rounds: LONG_BURST_ROUNDS };
    case 'auto':
      return { ...plain, rounds: volleySize(skill) };
    case 'auto2':
      return { ...plain, rolls: 2, rounds: volleySize(skill), rising: true };
    case 'auto3':
      return { ...plain, rolls: 3, rounds: volleySize(skill), rising: true };
  }
}

/** Treffende Kugeln: die Hälfte, bei einem Extremerfolg alle. */
export const bulletsHit = (rounds: number, extreme: boolean): number =>
  extreme ? rounds : Math.max(1, Math.floor(rounds / 2));

/** Derselbe Schaden für `n` Kugeln: `1d10+2` × 3 → `3d10+6`. */
export function repeatedDamage(expression: string, n: number): string {
  if (n === 1) return expression;
  return parseDice(expression)
    .map((x, i) =>
      formatTerm(
        x.type === 'number'
          ? { ...x, value: x.value * n }
          : {
              ...x,
              count: x.count * n,
              ...(x.keep ? { keep: { ...x.keep, count: x.keep.count * n } } : {}),
            },
        i === 0,
      ),
    )
    .join('');
}
