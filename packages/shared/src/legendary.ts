import { z } from 'zod';
import type { Combatant } from './combat';

/**
 * Monster-Spezialfähigkeiten (D&D 5e, SRD 5.1), aus dem Bogentext gelesen:
 * - Aufladung („Feuerodem (Aufladung 5–6)“): nach Einsatz verbraucht, W6 zu Zugbeginn.
 * - Legendäre Aktionen („Legendäre Aktionen (3): Entdecken; Schwanzangriff; Flügelangriff (kostet 2)“):
 *   Vorrat, nur außerhalb des eigenen Zugs, frischt zu Beginn des eigenen Zugs auf.
 * - Legendäre Resistenz („Legendäre Resistenz (3/Tag)“): misslungene Rettung gilt als gelungen.
 * - Hortaktionen („Hortaktionen: Lavafontäne; Beben“): eine je Runde bei Initiative 20, nie zweimal
 *   hintereinander dieselbe.
 * - Mehrfachangriff („Ein Biss und zwei Klauenangriffe“): Angriffsfolge für einen Knopf.
 */

type Values = Readonly<Record<string, unknown>> | undefined;

/** Höchstzahlen gegen unsinnige Bogentexte. */
export const LEGENDARY_MAX = 5;
export const LEGENDARY_OPTIONS_MAX = 8;
export const LEGENDARY_COST_MAX = 3;

const RECHARGE = /\((?:aufladung|recharge)\s*([1-6])(?:\s*[–-]\s*6)?\)/i;

/** Mindestwurf (W6) zum Aufladen aus dem Namen; null = keine Aufladung. */
export function rechargeMin(label: string): number | null {
  const m = RECHARGE.exec(label);
  return m ? Number(m[1]) : null;
}

/** Schlüssel einer Fähigkeit: Name ohne Schadenszeichen (Angriff und Schaden teilen ihn). */
export const abilityKey = (label: string): string => label.replace(/\s*⚔$/, '').trim();

/** Ist die Fähigkeit mit Aufladung gerade verbraucht? */
export function rechargeSpent(c: Pick<Combatant, 'recharge'> | undefined, label: string): boolean {
  return !!c?.recharge?.includes(abilityKey(label));
}

/** Aufladung verbrauchen (unverändert, wenn keine Aufladung oder schon verbraucht). */
export function spendRecharge(c: Combatant, label: string): Combatant {
  const key = abilityKey(label);
  if (rechargeMin(key) === null || c.recharge?.includes(key)) return c;
  return { ...c, recharge: [...(c.recharge ?? []), key] };
}

const text = (values: Values): string =>
  [values?.['features'], values?.['attacks']].map((v) => String(v ?? '')).join('\n');

export interface LegendaryOption {
  name: string;
  cost: number;
}

export interface LegendaryInfo {
  /** Legendäre Aktionen je Runde. */
  actions: number;
  options: LegendaryOption[];
}

const LEGENDARY = /^(?:legendäre aktionen|legendary actions)\s*\((\d)\)\s*:\s*(.+)$/im;
const COST = /\((?:kostet|costs)\s*(\d)/i;

/** Legendäre Aktionen aus dem Bogen; null = keine. */
export function legendaryInfo(values: Values): LegendaryInfo | null {
  const m = LEGENDARY.exec(text(values));
  if (!m) return null;
  const actions = Math.min(LEGENDARY_MAX, Number(m[1]));
  if (actions < 1) return null;
  // Optionen bis zum ersten Satzende, getrennt durch „;“.
  const options = (m[2]!.split(/\.(?:\s|$)/)[0] ?? '')
    .split(';')
    .map((part) => {
      const cost = Number(COST.exec(part)?.[1] ?? 1);
      const name = part
        .replace(/\(.*?\)/g, '')
        .replace(/[.:]\s*$/, '')
        .trim();
      return { name: name.slice(0, 60), cost: Math.min(LEGENDARY_COST_MAX, Math.max(1, cost)) };
    })
    .filter((o) => o.name)
    .slice(0, LEGENDARY_OPTIONS_MAX);
  return { actions, options };
}

/** Übrige legendäre Aktionen dieser Runde. */
export function legendaryLeft(c: Pick<Combatant, 'legendary'>, info: LegendaryInfo): number {
  return Math.max(0, info.actions - (c.legendary ?? 0));
}

const LAIR = /^(?:hortaktionen|lair actions)\s*:\s*(.+)$/im;

/** Hortaktionen aus dem Bogen (bis zum ersten Satzende, getrennt durch „;“). */
export function lairOptions(values: Values): string[] {
  const list = (LAIR.exec(text(values))?.[1] ?? '').split(/\.(?:\s|$)/)[0] ?? '';
  const names = list.split(';').map((o) => o.trim().slice(0, 60).trim());
  return [...new Set(names.filter(Boolean))].slice(0, LEGENDARY_OPTIONS_MAX);
}

/** Der Hort handelt bei Initiative 20 (nach allen anderen mit 20). */
export const LAIR_INITIATIVE = 20;

/** Stand des Horts: Aktion dieser Runde und die der vorigen (nicht wiederholbar). */
export interface LairState {
  used?: string;
  last?: string;
}

/** Der Hort ist wieder an der Reihe: die letzte Aktion merken, eine neue ist frei. */
export const refreshLair = (l: LairState): LairState => (l.used ? { last: l.used } : {});

/** Gleiche Hortaktion? (Groß-/Kleinschreibung egal) */
export const sameOption = (a: string | undefined, b: string): boolean =>
  a?.toLowerCase() === b.toLowerCase();

const RESIST = /(?:legendäre resistenz|legendary resistance)\s*\((\d)\s*\/\s*(?:tag|day)\)/i;

/** Legendäre Resistenzen je Tag; 0 = keine. */
export function legendaryResistance(values: Values): number {
  const m = RESIST.exec(text(values));
  return m ? Math.min(LEGENDARY_MAX, Number(m[1])) : 0;
}

/** Übrige legendäre Resistenzen. */
export function resistLeft(c: Pick<Combatant, 'legendaryResist'>, values: Values): number {
  return Math.max(0, legendaryResistance(values) - (c.legendaryResist ?? 0));
}

const NUMBER_WORDS: Record<string, number> = {
  ein: 1,
  eine: 1,
  einen: 1,
  einem: 1,
  one: 1,
  zwei: 2,
  two: 2,
  drei: 3,
  three: 3,
  vier: 4,
  four: 4,
};
const MULTI = /^(?:mehrfachangriff|multiattack)\s*:\s*(.+)$/im;
const PLAN_MAX = 8;
/** Länge des Namensstamms beim Abgleich („Klaue“ ↔ „Klauenangriffe“). */
const STEM = 5;

/** Passt der Name (bzw. sein erstes Wort) zum Text? */
export function nameMatches(label: string, text: string): boolean {
  const stem = (abilityKey(label).toLowerCase().split(/\s+/)[0] ?? '').slice(0, STEM);
  return stem.length >= 3 && text.toLowerCase().includes(stem);
}

/**
 * Angriffsfolge des Mehrfachangriffs („Ein Biss und zwei Klauenangriffe“ → Biss, Klaue, Klaue).
 * Nur Teile, die zu einem der Angriffe passen; bei „oder“ gilt die erste Variante.
 */
export function multiattackPlan(values: Values, attackLabels: readonly string[]): string[] {
  const m = MULTI.exec(text(values));
  if (!m) return [];
  const first = (m[1]!.split(/[.;]/)[0] ?? '').split(/\s+(?:oder|or)\s+/i)[0] ?? '';
  const plan: string[] = [];
  for (const part of first.split(/\s+(?:und|and)\s+|,\s*/i)) {
    // Voller Name zuerst: „Nekrotischer Bogen“ und „Nekrotisches Schwert“ haben denselben Stamm.
    const label =
      attackLabels.find((l) => part.toLowerCase().includes(abilityKey(l).toLowerCase())) ??
      attackLabels.find((l) => nameMatches(l, part));
    if (!label) continue;
    const words = part.toLowerCase().match(/[a-zäöüß]+|\d+/g) ?? [];
    const n = words.reduce<number | null>(
      (found, w) => found ?? (/^\d+$/.test(w) ? Number(w) : (NUMBER_WORDS[w] ?? null)),
      null,
    );
    for (let i = 0; i < (n ?? 1); i++) plan.push(label);
  }
  return plan.slice(0, PLAN_MAX);
}

/** Fläche einer Aktion aus dem Text (Kegel/Kugel/Explosion); null = keine bzw. Linie. */
export function actionArea(values: Values, label: string): 'cone' | 'burst' | null {
  const key = abilityKey(label);
  const line = text(values)
    .split('\n')
    .find((l) => l.startsWith(`${key}:`));
  return line ? areaInText(line) : null;
}

/** Fläche aus einem Regeltext (Aktion oder Zauber). */
export function areaInText(text: string): 'cone' | 'burst' | null {
  if (/kegel|\bcone\b/i.test(text)) return 'cone';
  if (/kugel|radius|explosion|\bsphere\b|\bburst\b/i.test(text)) return 'burst';
  return null;
}

/** Zugbeginn: legendäre Aktionen frisch. */
export function refreshLegendary(c: Combatant): Combatant {
  if (!c.legendary) return c;
  const { legendary: _l, ...rest } = c;
  return rest;
}

/** Felder, die nur die Spielleitung sieht (Aufladung, Vorräte, Hort). */
export function stripMonsterState(c: Combatant): Combatant {
  const secret = [c.recharge, c.legendary, c.legendaryResist, c.lair, c.regenStop];
  if (secret.every((x) => x === undefined)) return c;
  const { recharge: _r, legendary: _l, legendaryResist: _s, lair: _h, regenStop: _g, ...rest } = c;
  return rest;
}

export const legendaryMessage = z.object({
  type: z.literal('combat.legendary'),
  id: z.string().min(1).max(64),
  option: z.string().trim().min(1).max(60),
});

/** Hortaktion ansagen, solange der Hort an der Reihe ist (nur SL). */
export const lairActionMessage = z.object({
  type: z.literal('combat.lairAction'),
  option: z.string().trim().min(1).max(60),
});
