import {
  naturalD20,
  percentileOutcome,
  singleDie,
  type RolledDiceTerm,
  type RollResult,
} from './dice';
import type { Message } from './types';

/**
 * Würfelstatistik und Sitzungsrückblick (#100): reine Auswertung des gespeicherten Protokolls.
 * Der Server übergibt nur Nachrichten, die der Betrachter sehen darf.
 */

/** So lange Ruhe im Protokoll trennt zwei Sitzungen. */
export const SESSION_GAP_MS = 6 * 60 * 60 * 1000;

/** ID der Spielleitung in der Statistik (wie `Message.authorId`). */
export const STATS_GM = 'gm';

export interface DieStats {
  /** Alle geworfenen Würfel, auch bei Vorteil/Nachteil nicht gezählte. */
  count: number;
  sum: number;
  /** Natürliche 20 bzw. 01 beim Prozentwurf (gewertete Würfe). */
  crits: number;
  /** Natürliche 1 bzw. Patzer beim Prozentwurf (gewertete Würfe). */
  fumbles: number;
}

export interface RollerStats {
  /** Spieler-ID oder `gm`. */
  id: string;
  name: string;
  /** Alle Würfe, auch ohne W20/W100. */
  rolls: number;
  d20: DieStats;
  d100: DieStats;
}

export interface SessionRecap {
  /** Runden je beendetem Kampf. */
  combats: number[];
  xp: number;
  coins: number;
  loot: { name: string; item: string; qty: number }[];
  /** Höchste erreichte Stufe je Charakter. */
  levelUps: { name: string; level: number }[];
  rolls: RollerStats[];
}

/** Antwort von `GET /api/adventures/:id/stats`. */
export interface StatsResponse {
  /** Zeitraum der letzten Sitzung; null = leeres Protokoll. */
  session: { from: number; to: number } | null;
  sessionRolls: RollerStats[];
  totalRolls: RollerStats[];
  /** Nur aus für alle sichtbaren Einträgen: darf ins gemeinsame Tagebuch. */
  recap: SessionRecap;
}

/** Besitzer (Spieler-ID) der Charaktere und Figuren, für Proben und Rettungswürfe. */
export interface RollOwners {
  character: (id: string) => string | null;
  token: (id: string) => string | null;
  /** Besitzer des Charakters dieses Namens, null = keiner oder nicht eindeutig. */
  named: (characterName: string) => string | null;
}

interface Sample {
  id: string;
  /** Nur bekannt, wenn der Autor selbst gewürfelt hat. */
  name?: string;
  roll: RollResult;
  target: number | null;
}

/** Zeitraum der letzten Sitzung: vom neuesten Eintrag zurück bis zur ersten langen Pause. */
export function lastSession(
  newestFirst: readonly number[],
  gap = SESSION_GAP_MS,
): { from: number; to: number } | null {
  const to = newestFirst[0];
  if (to === undefined) return null;
  const end = newestFirst.findIndex((time, i) => i > 0 && newestFirst[i - 1]! - time > gap);
  return { from: newestFirst[end === -1 ? newestFirst.length - 1 : end - 1]!, to };
}

/**
 * Wem der Wurf einer Nachricht gehört: dem Besitzer des Charakters, auch wenn ihn jemand anders
 * auslöst (Initiative durch die SL, Konzentration nach Schaden). Löst ein Spieler einen Serverwurf
 * (`i18n`) für eine fremde Figur aus, zählt er bei der Spielleitung.
 */
function rollerOf(m: Message, owners: RollOwners): Pick<Sample, 'id' | 'name'> {
  const owner = m.characterName ? owners.named(m.characterName) : null;
  if (owner && owner !== m.authorId) return { id: owner };
  if (!owner && m.characterName && m.i18n && m.authorId !== STATS_GM) return { id: STATS_GM };
  return { id: m.authorId, name: m.authorName };
}

function samplesOf(m: Message, owners: RollOwners): Sample[] {
  const own: Sample[] = m.roll ? [{ ...rollerOf(m, owners), roll: m.roll, target: m.target }] : [];
  const checks = (m.check?.targets ?? []).flatMap((x): Sample[] => {
    const id = x.secret ? STATS_GM : owners.character(x.characterId);
    return x.roll && id ? [{ id, roll: x.roll, target: x.target ?? null }] : [];
  });
  const saves = (m.save?.targets ?? []).flatMap((x): Sample[] => {
    const id = x.byGm ? STATS_GM : owners.token(x.tokenId);
    return x.roll && id ? [{ id, roll: x.roll, target: null }] : [];
  });
  return [...own, ...checks, ...saves];
}

const NO_DICE: DieStats = { count: 0, sum: 0, crits: 0, fumbles: 0 };

function addDice(s: DieStats, roll: RollResult, sides: number, crit: boolean, fumble: boolean) {
  const values = roll.terms
    .filter((x): x is RolledDiceTerm => x.type === 'dice' && x.sides === sides)
    // Bonus-/Strafwürfel sind nur zusätzliche Zehner, kein weiterer W100.
    .flatMap((x) => x.rolls.filter((d) => !x.tens || d.kept).map((d) => d.value));
  return {
    count: s.count + values.length,
    sum: s.sum + values.reduce((a, b) => a + b, 0),
    crits: s.crits + (crit ? 1 : 0),
    fumbles: s.fumbles + (fumble ? 1 : 0),
  };
}

/** Einzelner gewerteter W100 ohne Zuschlag: sein Ergebnis, sonst null. */
function percentile(r: RollResult): number | null {
  const [term, ...rest] = r.terms;
  if (rest.length > 0 || term?.type !== 'dice' || term.sides !== 100) return null;
  return singleDie(term);
}

function addSample(s: RollerStats, { roll, target }: Sample): RollerStats {
  const nat = naturalD20(roll);
  const pct = percentile(roll);
  const pctFumble =
    pct !== null && (target === null ? pct === 100 : percentileOutcome(pct, target) === 'fumble');
  return {
    ...s,
    rolls: s.rolls + 1,
    d20: addDice(s.d20, roll, 20, nat === 20, nat === 1),
    d100: addDice(s.d100, roll, 100, pct === 1, pctFumble),
  };
}

/** Statistik je Würfelndem; `names` = aktuelle Spielernamen (Vorrang vor dem Namen im Protokoll). */
export function rollStats(
  messages: readonly Message[],
  owners: RollOwners,
  names: ReadonlyMap<string, string>,
): RollerStats[] {
  const byId = new Map<string, RollerStats>();
  for (const m of messages)
    for (const x of samplesOf(m, owners)) {
      const prev = byId.get(x.id) ?? { id: x.id, name: '', rolls: 0, d20: NO_DICE, d100: NO_DICE };
      const name = names.get(x.id) ?? x.name ?? prev.name;
      byId.set(x.id, addSample({ ...prev, name }, x));
    }
  return [...byId.values()].sort(
    (a, b) =>
      Number(a.id === STATS_GM) - Number(b.id === STATS_GM) || a.name.localeCompare(b.name, 'de'),
  );
}

/** Durchschnitt mit einer Nachkommastelle; null = nie geworfen. */
export function dieAverage(s: DieStats): number | null {
  return s.count === 0 ? null : Math.round((s.sum / s.count) * 10) / 10;
}

/** Beute und Münzen für einzelne bzw. für die Gruppe (dann ohne `name`). */
const LOOT_KEYS = ['logRewardLoot', 'logLootItem', 'logRewardPartyLoot', 'logLootPartyItem'];
const COIN_KEYS = ['logRewardCoins', 'logLootCoins', 'logRewardPartyCoins', 'logLootPartyCoins'];
const LEVEL_KEYS: ReadonlySet<string> = new Set(['logLevelUpDone', 'logLevelUpSpellsDone']);

/** Kämpfe, Belohnungen und Aufstiege aus den Systemmeldungen (nur öffentliche übergeben!). */
export function sessionRecap(messages: readonly Message[], rolls: RollerStats[]): SessionRecap {
  const entries = messages.flatMap((m) => (m.i18n ? [m.i18n] : []));
  const of = (key: string) => entries.filter((e) => e.key === key).map((e) => e.params);
  const sum = (key: string, param: string) =>
    of(key).reduce((n, p) => n + (Number(p[param]) || 0), 0);

  const loot = new Map<string, SessionRecap['loot'][number]>();
  for (const p of LOOT_KEYS.flatMap(of)) {
    const [name, item] = [String(p.name ?? ''), String(p.item)];
    const key = JSON.stringify([name, item]);
    loot.set(key, { name, item, qty: (loot.get(key)?.qty ?? 0) + (Number(p.qty) || 0) });
  }
  const levels = new Map<string, number>();
  for (const { params: p } of entries.filter((e) => LEVEL_KEYS.has(e.key)))
    levels.set(String(p.name), Math.max(levels.get(String(p.name)) ?? 0, Number(p.level) || 0));

  return {
    combats: of('logCombatEnd').map((p) => Number(p.rounds) || 0),
    xp: sum('logRewardXp', 'xp'),
    coins: COIN_KEYS.reduce((n, key) => n + sum(key, 'coins'), 0),
    loot: [...loot.values()],
    levelUps: [...levels].map(([name, level]) => ({ name, level })),
    rolls,
  };
}
