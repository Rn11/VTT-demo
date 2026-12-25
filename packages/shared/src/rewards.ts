import { z } from 'zod';
import type { Character, SheetItem } from './types';
import { crXp } from './encounters';
import { characterLevel } from './upcast';
import { hasCharges, itemStats, itemStatsSchema, sameStats, type ItemStats } from './sheet-item';

/**
 * Belohnung nach dem Kampf: Die Spielleitung verteilt Erfahrungspunkte und Münzen gleichmäßig
 * auf beteiligte Spielercharaktere und gibt Beutestücke gezielt einzelnen Charakteren. Cthulhu und
 * Delta Green kennen keine EP: Dort gewinnt jeder Stabilität (sanity.ts).
 */

export const MAX_REWARD_RECIPIENTS = 20;
export const MAX_REWARD_ITEMS = 30;
export const MAX_REWARD_TOTAL = 10_000_000;
export const MAX_REWARD_NOTE = 300;
/** Ziel „Gruppe“ statt eines Charakters: Gruppenkasse bzw. Gruppeninventar (siehe party.ts). */
export const PARTY_TARGET = 'party';
/** Längster Ausdruck für gewonnene Stabilität. */
export const SANITY_GAIN_MAX_LENGTH = 20;
const MAX_ITEM_QTY = 99_999;

/** EP-Feld je Bogenvorlage (Systeme ohne EP fehlen). */
export const XP_FIELD: Readonly<Record<string, string>> = { dnd5e: 'xp', shadowdark: 'xp' };
/** Münzfeld je Bogenvorlage; sonst landen Münzen als Gegenstand im Inventar. */
export const COIN_FIELD: Readonly<Record<string, string>> = {
  dnd5e: 'gold',
  shadowdark: 'gold',
  morkborg: 'silver',
};

const id = z.string().min(1).max(64);
const total = z.number().int().min(0).max(MAX_REWARD_TOTAL);

export const rewardItemSchema = z.object({
  /** Charakter oder `PARTY_TARGET`. */
  to: id,
  name: z.string().trim().min(1).max(80),
  qty: z.number().int().min(1).max(MAX_ITEM_QTY),
  note: z.string().trim().max(MAX_REWARD_NOTE),
  /** Werte, auch unerkannter Gegenstände (unidentified.ts). */
  stats: itemStatsSchema.optional(),
});
export type RewardItem = z.infer<typeof rewardItemSchema>;

export const rewardMessages = [
  /**
   * Nur SL: EP und Münzen gleichmäßig auf `recipients` teilen, Beute einzeln vergeben. Mit
   * `coinsToParty` gehen die Münzen ungeteilt in die Gruppenkasse.
   */
  z.object({
    type: z.literal('reward.grant'),
    recipients: z.array(id).min(1).max(MAX_REWARD_RECIPIENTS),
    xp: total,
    coins: total,
    coinsToParty: z.boolean().optional(),
    /** Gewonnene Stabilität je Kopf („1W6“), nur für Bögen mit Stabilität. */
    sanity: z.string().trim().max(SANITY_GAIN_MAX_LENGTH).optional(),
    items: z.array(rewardItemSchema).max(MAX_REWARD_ITEMS),
    lang: z.enum(['de', 'en']).optional(),
  }),
] as const;

/** `amount` auf `n` Anteile: Rest geht an die ersten Anteile (Münzen), sonst gleich. */
export function splitEvenly(amount: number, n: number): number[] {
  if (n <= 0) return [];
  const base = Math.floor(amount / n);
  const rest = amount - base * n;
  return Array.from({ length: n }, (_, i) => base + (i < rest ? 1 : 0));
}

/** EP-Schwellen D&D 5e (SRD 5.1) für Stufe 1–20. */
export const DND_LEVEL_XP = [
  0, 300, 900, 2700, 6500, 14000, 23000, 34000, 48000, 64000, 85000, 100000, 120000, 140000, 165000,
  195000, 225000, 265000, 305000, 355000,
] as const;

/** Stufe zu EP (D&D 5e). */
export function levelForXp(xp: number): number {
  return DND_LEVEL_XP.filter((t) => xp >= t).length || 1;
}

/** Ganze Zahl aus einem Bogenwert (leer/ungültig = 0). */
export function sheetCount(v: unknown): number {
  const n = typeof v === 'number' ? v : Number(String(v ?? '').trim());
  return Number.isFinite(n) ? Math.max(0, Math.trunc(n)) : 0;
}

/** Neue Stufe, wenn die EP (D&D 5e) für mehr als die eingetragene Stufe reichen; sonst null. */
export function levelUpTo(c: Pick<Character, 'templateId' | 'values'>): number | null {
  if (c.templateId !== 'dnd5e') return null;
  const reach = levelForXp(sheetCount(c.values['xp']));
  return reach > characterLevel(c.values) ? reach : null;
}

const CR_PREFIX = /^(?:HG|CR)\s+(\d+(?:\/\d+)?)\s*$/i;

/** EP eines Monsterbogens (D&D 5e, „HG 1/4“ im Feld Klasse); kein Monster = null. */
export function monsterXp(
  c: Pick<Character, 'templateId' | 'values' | 'ownerPlayerId'>,
): number | null {
  if (c.templateId !== 'dnd5e' || c.ownerPlayerId !== null) return null;
  const m = CR_PREFIX.exec(String(c.values['class'] ?? '').trim());
  return m ? crXp(m[1]!) : null;
}

/**
 * Einfacher Gegenstand, auf den `loot` gestapelt wird (-1 = keiner). Eine andere Notiz (z. B.
 * „verflucht“) ergibt eine eigene Zeile, damit sie nicht verloren geht. Mit `stats` (aus einem
 * Bogen) müssen auch die Werte gleich sein; ohne ist der Gegenstand nur dem Namen nach bekannt.
 */
export function stackIndex(
  items: readonly SheetItem[],
  loot: Pick<RewardItem, 'name' | 'note'> & { stats?: ItemStats },
): number {
  const { stats } = loot;
  if (hasCharges(stats)) return -1;
  const key = loot.name.toLocaleLowerCase();
  return items.findIndex(
    (it) =>
      it.kind === 'item' &&
      (stats
        ? !it.equipped && !it.attuned && sameStats(itemStats(it), stats)
        : !it.weapon && !it.secret) &&
      it.name.toLocaleLowerCase() === key &&
      ((loot.note === '' && !stats) || it.note === loot.note),
  );
}

/** Gegenstand ins Inventar: gleicher einfacher Gegenstand wird aufgestockt. */
export function addLoot(
  items: readonly SheetItem[],
  loot: Omit<RewardItem, 'to'> & { stats?: ItemStats },
): SheetItem[] {
  const i = stackIndex(items, loot);
  if (i >= 0)
    return items.map((it, j) =>
      j === i ? { ...it, qty: Math.min(MAX_ITEM_QTY, it.qty + loot.qty) } : it,
    );
  return [
    ...items,
    {
      kind: 'item',
      name: loot.name,
      qty: loot.qty,
      note: loot.note,
      roll: '',
      uses: null,
      usesMax: null,
      ...loot.stats,
    },
  ];
}
