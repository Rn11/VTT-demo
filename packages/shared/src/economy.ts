import type { BuffEconomy } from './buffs';
import { z } from 'zod';
import type { Combatant } from './combat';
import { percentTurn } from './percentManeuver';
import { isDazed } from './combat-marks';
import type { StandardAction } from './standard';

/**
 * Aktionsökonomie (D&D 5e): je Zug eine Aktion, eine Bonusaktion; eine Reaktion je Runde,
 * die sich zu Beginn des eigenen Zugs erneuert. Der Angriff (Aktion) erlaubt mit
 * Mehrfachangriff/Zusätzlichem Angriff mehrere Angriffswürfe.
 */

/** Was ein Wurf verbraucht: `attack` = Angriff im Rahmen der Aktion (Mehrfachangriff zählt). */
export const ACTION_COSTS = ['attack', 'action', 'bonus', 'reaction'] as const;
export type ActionCost = (typeof ACTION_COSTS)[number];
export const actionCostSchema = z.enum(ACTION_COSTS);

/** Einzeln anzeigbare Kontingente. */
export const ECONOMY_SLOTS = ['action', 'bonus', 'reaction'] as const;
export type EconomySlot = (typeof ECONOMY_SLOTS)[number];

/** Wofür die Aktion verbraucht wurde. */
export type ActionUse = 'attack' | 'dash' | 'other' | StandardAction;

/** Fehlercode je Kontingent (siehe errors.ts). */
export const SPENT_ERROR = {
  action: 'actionSpent',
  bonus: 'bonusSpent',
  reaction: 'reactionSpent',
} as const satisfies Record<EconomySlot, string>;

const NUMBERS: Record<string, number> = {
  ein: 1,
  eine: 1,
  einen: 1,
  one: 1,
  zwei: 2,
  two: 2,
  drei: 3,
  three: 3,
  vier: 4,
  four: 4,
  fünf: 5,
  five: 5,
};
const MAX_ATTACKS = 8;
const MULTI = /^(?:mehrfachangriff|multiattack)\s*:\s*(.+)$/im;
const EXTRA = /zusätzlicher angriff|extra attack/i;

/** Angriffe aus dem Mehrfachangriff-Text: Summe der Zahlwörter, bei „oder“ die größte Variante. */
export function multiattackCount(text: string): number {
  const first = text.split(/[.;]/)[0] ?? '';
  const variants = first.split(/\s+(?:oder|or)\s+/i).map((part) => {
    const words = part.toLowerCase().match(/[a-zäöüß]+|\d+/g) ?? [];
    return words.reduce((sum, w) => sum + (/^\d+$/.test(w) ? Number(w) : (NUMBERS[w] ?? 0)), 0);
  });
  return Math.min(MAX_ATTACKS, Math.max(1, ...variants));
}

/** Angriffe je Aktion aus dem Bogen (Merkmale: Mehrfachangriff bzw. Zusätzlicher Angriff). */
export function attacksPerAction(values: Readonly<Record<string, unknown>> | undefined): number {
  const text = [values?.['features'], values?.['attacks']].map((v) => String(v ?? '')).join('\n');
  const multi = MULTI.exec(text);
  if (multi) return multiattackCount(multi[1]!);
  return EXTRA.test(text) ? 2 : 1;
}

/** Wirkzeit aus der Kurzinfo eines Zaubers („Bonusaktion, 18 m“, „Reaktion“), sonst Aktion. */
export function castingCost(note: string): ActionCost {
  const meta = note.split(' – ')[0] ?? '';
  if (/bonusaktion|bonus action/i.test(meta)) return 'bonus';
  if (/\breaktion\b|\breaction\b/i.test(meta)) return 'reaction';
  return 'action';
}

/** Ist das Kontingent verbraucht (Aktion: auch, wenn kein weiterer Angriff mehr geht)? */
export function slotSpent(c: Combatant, slot: EconomySlot, perAction = 1): boolean {
  if (c.surprised) return true;
  if (slot === 'bonus') return !!c.bonus;
  if (slot === 'reaction') return !!c.reaction;
  if (!c.action || c.surge === 'ready') return false;
  return c.action !== 'attack' || (c.attacks ?? 1) >= perAction;
}

/** Übrige Angriffe der laufenden Angriffsaktion (0, wenn keine läuft). */
export function attacksLeft(c: Combatant, perAction: number): number {
  return c.action === 'attack' ? Math.max(0, perAction - (c.attacks ?? 1)) : 0;
}

const NO_BUFFS: BuffEconomy = { extraAction: false, slowed: false };

export interface SpendResult {
  combatant: Combatant;
  /** Kontingent war schon verbraucht (Spieler gesperrt, SL darf). */
  over: EconomySlot | null;
}

/** Kosten anwenden; `onTurn` false: nur die Reaktion zählt außerhalb des eigenen Zugs. */
export function spend(
  c: Combatant,
  cost: ActionCost,
  perAction: number,
  onTurn: boolean,
  buffs: BuffEconomy = NO_BUFFS,
): SpendResult | null {
  // Verlangsamt: keine Reaktionen; Aktion und Bonusaktion schließen sich aus.
  if (cost === 'reaction')
    return {
      combatant: { ...c, reaction: true },
      over: c.reaction || buffs.slowed ? 'reaction' : null,
    };
  if (!onTurn) return null;
  // Irritiert: bewegen, Aktion oder Bonusaktion, nur eines davon.
  const dazed = isDazed(c);
  const either = buffs.slowed || dazed;
  const still = !dazed || !c.moved;
  if (cost === 'bonus')
    return {
      combatant: { ...c, bonus: true },
      over: c.bonus || !still || (either && c.action) ? 'bonus' : null,
    };
  if (cost === 'attack' && c.action === 'attack' && (c.attacks ?? 1) < perAction)
    return { combatant: { ...c, attacks: (c.attacks ?? 1) + 1 }, over: null };
  // Tatendrang: noch eine volle Aktion in diesem Zug.
  if (c.action && c.surge === 'ready' && !dazed && !(buffs.slowed && c.bonus))
    return {
      combatant: {
        ...c,
        action: cost === 'attack' ? 'attack' : 'other',
        attacks: cost === 'attack' ? 1 : 0,
        surge: 'used',
      },
      over: null,
    };
  // Hast: eine Zusatzaktion je Zug, wenn die Aktion schon verbraucht ist.
  if (c.action && buffs.extraAction && !dazed && !c.hasteAction)
    return { combatant: { ...c, hasteAction: true }, over: null };
  const over = c.action || !still || (either && c.bonus) ? 'action' : null;
  const use: ActionUse = cost === 'attack' ? 'attack' : 'other';
  return {
    combatant: {
      ...c,
      action: c.action ?? use,
      attacks: (c.attacks ?? 0) + (cost === 'attack' ? 1 : 0),
    },
    over,
  };
}

/** Kontingent von Hand setzen (SL bzw. Besitzer): verbraucht oder wieder frei. */
export function setSlot(c: Combatant, slot: EconomySlot, used: boolean): Combatant {
  if (slot !== 'action') return { ...c, [slot]: used };
  if (!used) return resetAction(c);
  // Mit Tatendrang nimmt der erste Klick die Zusatzaktion.
  if (c.action && c.surge === 'ready') return { ...c, surge: 'used' };
  return { ...c, action: c.action ?? 'other', attacks: c.attacks ?? 0 };
}

function resetAction(c: Combatant): Combatant {
  const { action: _a, attacks: _n, ...rest } = c;
  return { ...rest, ...(c.dash ? { dash: false } : {}) };
}

/** Neuer eigener Zug: alles erneuert; Ausweichen, Helfen, Bereithalten, Rückzug und Schild enden. */
export function freshTurn(c: Combatant): Combatant {
  const {
    action: _a,
    attacks: _n,
    bonus: _b,
    reaction: _r,
    disengage: _d,
    dodge: _o,
    help: _h,
    ready: _y,
    readied: _z,
    shield: _s,
    defended: _w,
    hasteAction: _x,
    surge: _u,
    reckless: _k,
    brutal: _i,
    offhand: _f,
    slip: _l,
    crawled: _q,
    ...rest
  } = c;
  return percentTurn(rest);
}
