import { z } from 'zod';
import type { Scene } from './types';

/**
 * Erkundungsrunden: Zugfolge ohne Kampf. Jede Figur kommt einmal dran, danach rückt die Spielzeit
 * vor und der Server würfelt, ob eine Begegnung aus der Tabelle der Szene dazwischenkommt.
 * Während eines Kampfes ruht die Runde und läuft danach an derselben Stelle weiter.
 */

/** Einstellungen je Szene (`scenes.crawl`); alles davon ist SL-Wissen. */
export interface CrawlRules {
  /** Spielzeit je Runde. */
  minutes: number;
  /** Zufallstabelle für Begegnungen. */
  tableId: string | null;
  /** Chance auf eine Begegnung je Probe in Prozent. */
  chance: number;
  /** Probe alle so viele Runden. */
  every: number;
}

/** 17 % entspricht „1 auf W6“. */
export const DEFAULT_CRAWL: CrawlRules = { minutes: 10, tableId: null, chance: 17, every: 1 };

export const CRAWL_MAX_MINUTES = 24 * 60;
export const CRAWL_MAX_EVERY = 20;
export const CRAWL_MAX_MEMBERS = 50;

/** Gespeicherter Stand (`adventures.crawl`). Dran ist die erste Figur, die noch nicht dran war. */
export interface CrawlState {
  round: number;
  /** Figuren in Zugfolge. */
  order: string[];
  /** Wer diese Runde schon dran war, in der Reihenfolge des Abschlusses. */
  done: string[];
}

export interface CrawlMember {
  tokenId: string;
  name: string;
  done: boolean;
}

/** Stand für die Oberfläche, je Empfänger gefiltert. */
export interface Crawl {
  round: number;
  members: CrawlMember[];
  /** Figur am Zug; null = alle waren dran oder die Figur ist für den Betrachter verborgen. */
  currentId: string | null;
}

const id = z.string().min(1).max(64);
const minutes = z.number().int().min(1).max(CRAWL_MAX_MINUTES);
const chance = z.number().int().min(0).max(100);
const every = z.number().int().min(1).max(CRAWL_MAX_EVERY);

export const crawlRulesSchema = z.object({ minutes, tableId: id.nullable(), chance, every });

const crawlStateSchema = z.object({
  round: z.number().int().min(1),
  order: z.array(id),
  done: z.array(id),
});

export const crawlMessages = [
  /** Runden beginnen oder die Zugfolge ändern (SL); Runde und Erledigte bleiben dabei stehen. */
  z.object({ type: z.literal('crawl.set'), ids: z.array(id).min(1).max(CRAWL_MAX_MEMBERS) }),
  /** Zugfolge über Initiative auswürfeln (SL). */
  z.object({ type: z.literal('crawl.roll') }),
  /** Zug beenden: Spieler nur den eigenen. Runde und Figur (`from`) gegen doppelte Klicks. */
  z.object({
    type: z.literal('crawl.next'),
    round: z.number().int().min(1),
    from: id.nullable(),
  }),
  /** Einen Zug zurück (SL), über den Rundenwechsel hinweg samt Uhr. */
  z.object({ type: z.literal('crawl.back') }),
  z.object({ type: z.literal('crawl.stop') }),
  /** Einstellungen der Szene (SL). */
  z.object({
    type: z.literal('crawl.update'),
    sceneId: id,
    minutes: minutes.optional(),
    tableId: id.nullable().optional(),
    chance: chance.optional(),
    every: every.optional(),
  }),
] as const;

export const crawlRulesOf = (scene: Pick<Scene, 'crawl'>): CrawlRules =>
  scene.crawl ?? DEFAULT_CRAWL;

/** Gespeicherten Stand lesen (fehlend/kaputt = keine Erkundungsrunden). */
export function normalizeCrawl(raw: unknown): CrawlState | null {
  const state = crawlStateSchema.safeParse(raw);
  return state.success ? state.data : null;
}

/** Figur am Zug; null = alle waren dran. */
export const crawlCurrent = (s: Pick<CrawlState, 'order' | 'done'>): string | null =>
  s.order.find((x) => !s.done.includes(x)) ?? null;

/** Gelöschte Figuren fallen aus der Zugfolge. */
export function pruneCrawl(s: CrawlState, exists: (tokenId: string) => boolean): CrawlState {
  const order = s.order.filter(exists);
  return { ...s, order, done: s.done.filter((x) => order.includes(x)) };
}

/** Neue Zugfolge; wer schon dran war, bleibt es. */
export function reorderCrawl(s: CrawlState | null, ids: readonly string[]): CrawlState {
  const order = [...new Set(ids)];
  if (!s) return { round: 1, order, done: [] };
  return { ...s, order, done: s.done.filter((x) => order.includes(x)) };
}

/** Zug der Figur beenden; `wrapped`: Damit ist die Runde vorbei und die nächste beginnt. */
export function advanceCrawl(s: CrawlState): { state: CrawlState; wrapped: boolean } {
  const current = crawlCurrent(s);
  const done = current ? [...s.done, current] : s.done;
  const next = { ...s, done };
  if (crawlCurrent(next) !== null) return { state: next, wrapped: false };
  return { state: { ...s, round: s.round + 1, done: [] }, wrapped: true };
}

/** Ist nach dieser Runde eine Begegnungsprobe fällig? */
export const encounterDue = (rules: CrawlRules, round: number): boolean =>
  rules.tableId !== null && rules.chance > 0 && round % rules.every === 0;
