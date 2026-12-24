import { z } from 'zod';
import type { SheetItem, Token } from './types';
import { HOUR, MINUTE } from './gametime';
import { spellBaseName } from './buffs';

/**
 * Brennende Lichtquellen an Figuren (`tokens.burn`): Fackel, Laterne, Kerze mit Restzeit. Sie
 * brennen nach Spielzeit ab, in Shadowdark nach echter Zeit. `Token.light` folgt ihnen: an =
 * Radius der Quelle, aus = 0. Stellt die SL das Licht von Hand, endet das Abbrennen.
 * Licht-Zauber nutzen dieselbe Ablage; abgedeckt läuft ihre Dauer weiter.
 */
export const ITEM_LIGHTS = ['torch', 'lantern', 'candle'] as const;
export type ItemLight = (typeof ITEM_LIGHTS)[number];
export const SPELL_LIGHTS = [
  'light',
  'daylight',
  'continualFlame',
  'produceFlame',
  'fireShield',
  'sacredWeapon',
] as const;
export type SpellLight = (typeof SPELL_LIGHTS)[number];
/** Vom Bogen gewirkt; die Geheiligte Waffe entsteht nur über `caster.use`. */
export type CastLight = Exclude<SpellLight, 'sacredWeapon'>;
const CAST_LIGHTS = SPELL_LIGHTS.filter((s): s is CastLight => s !== 'sacredWeapon');
export const BURN_SOURCES = [...ITEM_LIGHTS, ...SPELL_LIGHTS] as const;
export type BurnSource = (typeof BURN_SOURCES)[number];
/** Spielzeit, echte Zeit (läuft nur am besetzten Tisch, nicht bei Pause) oder unbegrenzt. */
export const BURN_CLOCKS = ['game', 'real', 'never'] as const;
export type BurnClock = (typeof BURN_CLOCKS)[number];

export interface TokenBurn {
  source: BurnSource;
  clock: BurnClock;
  /** Restzeit in Sekunden. */
  left: number;
  /** Brennt gerade; `false` = gelöscht (Rest bleibt erhalten) bzw. Zauber abgedeckt. */
  lit: boolean;
  /** Licht-Zauber: Bogen- bzw. Figuren-ID des Wirkers (nur SL). */
  caster?: string;
}

const SPELL_LIGHT_SET: ReadonlySet<string> = new Set(SPELL_LIGHTS);
export const isSpellLight = (source: BurnSource): source is SpellLight =>
  SPELL_LIGHT_SET.has(source);

/** Längste Brenndauer (Laterne, 6 Stunden). */
export const BURN_MAX = 6 * HOUR;

export const tokenBurnSchema = z.object({
  source: z.enum(BURN_SOURCES),
  clock: z.enum(BURN_CLOCKS),
  left: z.number().positive().max(BURN_MAX),
  lit: z.boolean(),
  caster: z.string().min(1).max(64).optional(),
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
  light: { light: 4, seconds: HOUR },
  daylight: { light: 12, seconds: HOUR },
  // Hält unbegrenzt (Uhr `never`), die Dauer zählt nicht.
  continualFlame: { light: 4, seconds: HOUR },
  produceFlame: { light: 2, seconds: 10 * MINUTE },
  fireShield: { light: 2, seconds: 10 * MINUTE },
  sacredWeapon: { light: 4, seconds: MINUTE },
};
/** Shadowdark: „nah“ bzw. doppelt so weit, jede Füllung brennt eine Stunde. */
const SHADOWDARK_SPECS: typeof SPECS = {
  ...SPECS,
  torch: { light: 6, seconds: HOUR },
  lantern: { light: 12, seconds: HOUR },
  light: { light: 6, seconds: HOUR },
};

/** Zauber leuchtet nur am Wirker selbst. */
export const SELF_LIGHTS: ReadonlySet<SpellLight> = new Set([
  'produceFlame',
  'fireShield',
  'sacredWeapon',
]);
/** Erneutes Wirken beendet das vorige Licht desselben Wirkers. */
export const SINGLE_LIGHTS: ReadonlySet<SpellLight> = new Set([
  'light',
  'produceFlame',
  'fireShield',
  'sacredWeapon',
]);

const SPELL_NAMES: Readonly<Record<CastLight, RegExp>> = {
  light: /^(licht|light)$/,
  daylight: /^(tageslicht|daylight)$/,
  continualFlame: /^(dauerhafte flamme|ewige flamme|continual flame)$/,
  produceFlame: /^(flamme erzeugen|produce flame)$/,
  fireShield: /^(feuerschild|fire shield)$/,
};

/** Licht-Zauber zum Namen des Eintrags im Bogen; null = keiner oder anderes Regelsystem. */
export function lightForSpell(name: string, templateId: string): CastLight | null {
  const n = spellBaseName(name);
  if (isShadowdark(templateId)) return SPELL_NAMES.light.test(n) ? 'light' : null;
  if (templateId !== 'dnd5e') return null;
  return CAST_LIGHTS.find((s) => SPELL_NAMES[s].test(n)) ?? null;
}

const isShadowdark = (templateId: string | null): boolean => templateId === 'shadowdark';

/** Reichweite und Dauer nach Regelsystem (Bogen-Vorlage). */
export const burnSpec = (source: BurnSource, templateId: string | null): BurnSpec =>
  (isShadowdark(templateId) ? SHADOWDARK_SPECS : SPECS)[source];

/** Frisch angezündete Lichtquelle. */
export const freshBurn = (source: BurnSource, templateId: string | null): TokenBurn => ({
  source,
  clock: source === 'continualFlame' ? 'never' : isShadowdark(templateId) ? 'real' : 'game',
  left: burnSpec(source, templateId).seconds,
  lit: true,
});

const ITEM: Readonly<Record<ItemLight, RegExp>> = {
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
export function burnItemIndex(items: readonly SheetItem[], source: ItemLight): number {
  const tool = inStock(items, ITEM[source]);
  return source === 'lantern' && tool >= 0 ? inStock(items, FUEL) : tool;
}

/** Inventar nach dem Anzünden; `null` = nichts Passendes dabei. */
export function spendBurnItem(items: readonly SheetItem[], source: ItemLight): SheetItem[] | null {
  const index = burnItemIndex(items, source);
  if (index < 0) return null;
  return items.map((it, i) => (i === index ? { ...it, qty: it.qty - 1 } : it));
}

/** Ab dieser Restzeit warnt das Protokoll. */
export const BURN_WARN: Readonly<Record<Exclude<BurnClock, 'never'>, number>> = {
  game: 10 * MINUTE,
  real: 5 * MINUTE,
};

export interface BurnStep {
  /** `null` = abgebrannt. */
  burn: TokenBurn | null;
  /** Gerade unter die Warnschwelle gefallen. */
  warn: boolean;
}

/** `seconds` vergehen auf der Uhr `clock`; Gelöschtes (außer Zaubern) und andere Uhren bleiben stehen. */
export function elapseBurn(
  burn: TokenBurn,
  clock: Exclude<BurnClock, 'never'>,
  seconds: number,
): BurnStep {
  const running = burn.lit || isSpellLight(burn.source);
  if (!running || burn.clock !== clock || seconds <= 0) return { burn, warn: false };
  const left = burn.left - seconds;
  if (left <= 0) return { burn: null, warn: false };
  const limit = BURN_WARN[clock];
  return { burn: { ...burn, left }, warn: burn.left > limit && left <= limit };
}

/** Restzeit in angefangenen Minuten (Anzeige). */
export const burnMinutes = (burn: Pick<TokenBurn, 'left'>): number => Math.ceil(burn.left / MINUTE);

/** Symbol der Lichtquelle: Feuer oder Zauber. */
export const burnIcon = (burn: Pick<TokenBurn, 'source'>): string =>
  isSpellLight(burn.source) ? '✨' : '🔥';

/** Kurze Restzeit: „45 min“, „5:30 h“, „∞“. */
export function burnText(burn: Pick<TokenBurn, 'left' | 'clock'>): string {
  return burn.clock === 'never' ? '∞' : durationText(burn.left);
}

/** Dauer in angefangenen Minuten: „45 min“, „5:30 h“. */
export function durationText(seconds: number): string {
  const min = Math.ceil(seconds / MINUTE);
  if (min <= 60) return `${min} min`;
  return `${Math.floor(min / 60)}:${String(min % 60).padStart(2, '0')} h`;
}

/** Restzeit über der Figur (leer = brennt nichts). */
export const burnLabel = (tok: Pick<Token, 'burn'>): string =>
  tok.burn?.lit ? `${burnIcon(tok.burn)} ${burnText(tok.burn)}` : '';
