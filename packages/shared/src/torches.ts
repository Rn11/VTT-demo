import { z } from 'zod';
import type { SheetItem, Token } from './types';
import { HOUR, MINUTE } from './gametime';

/**
 * Brennende Lichtquellen an Figuren (`tokens.burn`): Fackel, Laterne, Kerze mit Restzeit. Sie
 * brennen nach Spielzeit ab, in Shadowdark nach echter Zeit. `Token.light` folgt ihnen: an =
 * Radius der Quelle, aus = 0. Stellt die SL das Licht von Hand, endet das Abbrennen.
 */
export const BURN_SOURCES = ['torch', 'lantern', 'candle'] as const;
export type BurnSource = (typeof BURN_SOURCES)[number];
/** Spielzeit oder echte Zeit (läuft nur am besetzten Tisch, nicht bei Pause). */
export const BURN_CLOCKS = ['game', 'real'] as const;
export type BurnClock = (typeof BURN_CLOCKS)[number];

export interface TokenBurn {
  source: BurnSource;
  clock: BurnClock;
  /** Restzeit in Sekunden. */
  left: number;
  /** Brennt gerade; `false` = gelöscht, Rest bleibt erhalten. */
  lit: boolean;
}

/** Längste Brenndauer (Laterne, 6 Stunden). */
export const BURN_MAX = 6 * HOUR;

export const tokenBurnSchema = z.object({
  source: z.enum(BURN_SOURCES),
  clock: z.enum(BURN_CLOCKS),
  left: z.number().positive().max(BURN_MAX),
  lit: z.boolean(),
});

const tokenId = z.string().min(1).max(64);

export const torchMessages = [
  /** Anzünden: gelöschten Rest derselben Quelle weiterbrennen, sonst eine neue aus dem Inventar. */
  z.object({ type: z.literal('torch.light'), id: tokenId, source: z.enum(BURN_SOURCES) }),
  /** Löschen: Restzeit bleibt. */
  z.object({ type: z.literal('torch.out'), id: tokenId }),
] as const;

export interface BurnSpec {
  /** Helles Licht in Feldern (wie `Token.light`). */
  light: number;
  seconds: number;
}

const SPECS: Readonly<Record<BurnSource, BurnSpec>> = {
  torch: { light: 4, seconds: HOUR },
  lantern: { light: 6, seconds: 6 * HOUR },
  candle: { light: 1, seconds: HOUR },
};
/** Shadowdark: „nah“ bzw. doppelt so weit, jede Füllung brennt eine Stunde. */
const SHADOWDARK_SPECS: typeof SPECS = {
  ...SPECS,
  torch: { light: 6, seconds: HOUR },
  lantern: { light: 12, seconds: HOUR },
};

const isShadowdark = (templateId: string | null): boolean => templateId === 'shadowdark';

/** Reichweite und Dauer nach Regelsystem (Bogen-Vorlage). */
export const burnSpec = (source: BurnSource, templateId: string | null): BurnSpec =>
  (isShadowdark(templateId) ? SHADOWDARK_SPECS : SPECS)[source];

/** Frisch angezündete Lichtquelle. */
export const freshBurn = (source: BurnSource, templateId: string | null): TokenBurn => ({
  source,
  clock: isShadowdark(templateId) ? 'real' : 'game',
  left: burnSpec(source, templateId).seconds,
  lit: true,
});

const ITEM: Readonly<Record<BurnSource, RegExp>> = {
  torch: /\bfackeln?\b|\btorch(es)?\b/i,
  lantern: /laternen?\b|\blanterns?\b/i,
  candle: /\bkerzen?\b|\bcandles?\b/i,
};
/** Brennstoff der Laterne; „Öl der Schärfe“ und andere magische Öle zählen nicht. */
const FUEL =
  /^(flaschen? |flask of |lamp )?(lampenöl|öl|oil|petroleum|kerosene)( flasks?)?(\s*\(.*\))?$/i;

const inStock = (items: readonly SheetItem[], re: RegExp): number =>
  items.findIndex((it) => it.kind === 'item' && it.qty > 0 && re.test(it.name.trim()));

/** Index dessen, was beim Anzünden verbraucht wird (Laterne: Öl); -1 = nichts Passendes dabei. */
export function burnItemIndex(items: readonly SheetItem[], source: BurnSource): number {
  const tool = inStock(items, ITEM[source]);
  return source === 'lantern' && tool >= 0 ? inStock(items, FUEL) : tool;
}

/** Inventar nach dem Anzünden; `null` = nichts Passendes dabei. */
export function spendBurnItem(items: readonly SheetItem[], source: BurnSource): SheetItem[] | null {
  const index = burnItemIndex(items, source);
  if (index < 0) return null;
  return items.map((it, i) => (i === index ? { ...it, qty: it.qty - 1 } : it));
}

/** Ab dieser Restzeit warnt das Protokoll. */
export const BURN_WARN: Readonly<Record<BurnClock, number>> = {
  game: 10 * MINUTE,
  real: 5 * MINUTE,
};

export interface BurnStep {
  /** `null` = abgebrannt. */
  burn: TokenBurn | null;
  /** Gerade unter die Warnschwelle gefallen. */
  warn: boolean;
}

/** `seconds` vergehen auf der Uhr `clock`; Gelöschtes und andere Uhren bleiben stehen. */
export function elapseBurn(burn: TokenBurn, clock: BurnClock, seconds: number): BurnStep {
  if (!burn.lit || burn.clock !== clock || seconds <= 0) return { burn, warn: false };
  const left = burn.left - seconds;
  if (left <= 0) return { burn: null, warn: false };
  const limit = BURN_WARN[clock];
  return { burn: { ...burn, left }, warn: burn.left > limit && left <= limit };
}

/** Restzeit in angefangenen Minuten (Anzeige). */
export const burnMinutes = (burn: Pick<TokenBurn, 'left'>): number => Math.ceil(burn.left / MINUTE);

/** Kurze Restzeit: „45 min“, „5:30 h“. */
export function burnText(burn: Pick<TokenBurn, 'left'>): string {
  const min = burnMinutes(burn);
  if (min <= 60) return `${min} min`;
  return `${Math.floor(min / 60)}:${String(min % 60).padStart(2, '0')} h`;
}

/** Restzeit über der Figur (leer = brennt nichts). */
export const burnLabel = (tok: Pick<Token, 'burn'>): string =>
  tok.burn?.lit ? `🔥 ${burnText(tok.burn)}` : '';
