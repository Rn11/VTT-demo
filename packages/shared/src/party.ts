import { z } from 'zod';
import type { Character, Condition } from './types';
import { passivePerception } from './standard';
import { spellSlots, type SpellSlot } from './uses';
import { hitDicePools, type HitDicePool } from './rest';
import { COIN_FIELD, sheetCount } from './rewards';
import { holdsLuck, luckOf, type LuckKind } from './luck';
import { bardicDie, type BardicDie } from './bardic';
import { exhaustionLevel } from './exhaustion';
import { hungerDays } from './hunger';
import { itemStatsSchema, statsField, type ItemStats } from './sheet-item';

/**
 * Gruppenübersicht (Roll20 Party Tools, Fantasy Grounds Party Sheet): alle Spielercharaktere auf
 * einen Blick, dazu Gruppenkasse und geteiltes Gruppeninventar je Abenteuer (`adventures.party`).
 * Alle am Tisch sehen und bearbeiten Kasse und Inventar; die Übersicht zeigt nur Spielerbögen.
 */

export const PARTY_ITEMS_MAX = 200;
export const PARTY_ITEM_NAME_MAX = 80;
export const PARTY_ITEM_NOTE_MAX = 1000;
export const PARTY_QTY_MAX = 99_999;
export const PARTY_COINS_MAX = 10_000_000;

export interface PartyItem {
  id: string;
  name: string;
  qty: number;
  note: string;
  /** Waffen-, Rüstungs-, Zauber- und Magiewerte; fehlt = einfacher Gegenstand. */
  stats?: ItemStats;
}

export interface PartyStash {
  /** Münzen in der Gruppenkasse (Einheit wie im Bogen: Gold bzw. Silber). */
  coins: number;
  items: PartyItem[];
}

export const EMPTY_PARTY: PartyStash = { coins: 0, items: [] };

const id = z.string().min(1).max(64);

export const partyItemSchema = z.object({
  /** Fehlt = neuer Gegenstand (Server vergibt die ID). */
  id: id.optional(),
  name: z.string().trim().min(1).max(PARTY_ITEM_NAME_MAX),
  qty: z.number().int().min(1).max(PARTY_QTY_MAX),
  note: z.string().trim().max(PARTY_ITEM_NOTE_MAX),
  stats: itemStatsSchema.optional(),
});
export type PartyItemInput = z.infer<typeof partyItemSchema>;

export const partyMessages = [
  /**
   * Münzen einzahlen (`delta` > 0) oder entnehmen (< 0). Mit `characterId` wandern sie vom bzw.
   * in den Bogen (Spieler nur eigene Charaktere).
   */
  z.object({
    type: z.literal('party.coins'),
    delta: z
      .number()
      .int()
      .min(-PARTY_COINS_MAX)
      .max(PARTY_COINS_MAX)
      .refine((n) => n !== 0),
    characterId: id.optional(),
  }),
  /** Nur SL: Kasse gleichmäßig auf alle Spielercharaktere verteilen. */
  z.object({ type: z.literal('party.split') }),
  z.object({ type: z.literal('party.item.save'), item: partyItemSchema }),
  z.object({ type: z.literal('party.item.remove'), id }),
  /** Gegenstand (ganz oder `qty` Stück) in den Bogen eines Charakters legen. */
  z.object({
    type: z.literal('party.item.give'),
    id,
    characterId: id,
    qty: z.number().int().min(1).max(PARTY_QTY_MAX).optional(),
  }),
] as const;

/** Gespeicherte Kasse lesen; Unbrauchbares fällt weg. */
export function normalizeParty(raw: unknown): PartyStash {
  const r = (raw ?? {}) as Partial<PartyStash>;
  const coins = sheetCount(r.coins);
  const items = Array.isArray(r.items)
    ? r.items
        .filter(
          (it): it is PartyItem =>
            !!it && typeof it.id === 'string' && typeof it.name === 'string' && it.name !== '',
        )
        .map((it) => ({
          id: it.id,
          name: it.name.slice(0, PARTY_ITEM_NAME_MAX),
          qty: Math.min(PARTY_QTY_MAX, Math.max(1, sheetCount(it.qty))),
          note: typeof it.note === 'string' ? it.note.slice(0, PARTY_ITEM_NOTE_MAX) : '',
          ...statsField(itemStatsSchema.safeParse(it.stats).data),
        }))
        .slice(0, PARTY_ITEMS_MAX)
    : [];
  return { coins: Math.min(PARTY_COINS_MAX, coins), items };
}

/** Münzfeld eines Bogens (null = System ohne Münzfeld). */
export function coinField(templateId: string): string | null {
  return COIN_FIELD[templateId] ?? null;
}

/** Eine Zeile der Gruppenübersicht. */
export interface PartyRow {
  id: string;
  name: string;
  templateId: string;
  hp: number | null;
  hpMax: number | null;
  hpTemp: number;
  ac: number | null;
  passive: number | null;
  conditions: Condition[];
  exhaustion: number;
  /** Tage ohne Essen. */
  hunger: number;
  slots: SpellSlot[];
  hitDice: HitDicePool[];
  coins: number | null;
  /** Inspiration bzw. Glücksmarke; null = System ohne Marke. */
  luck: { kind: LuckKind; held: boolean } | null;
  /** Gehaltener Würfel der Bardischen Inspiration. */
  bardic: BardicDie | null;
}

function num(v: unknown): number | null {
  if (v === '' || v === null || v === undefined) return null;
  const n = typeof v === 'number' ? v : Number(String(v).replace(',', '.'));
  return Number.isFinite(n) ? Math.trunc(n) : null;
}

/** Systeme mit Wahrnehmungs-Feld für die passive Wahrnehmung. */
const PASSIVE_TEMPLATES = new Set(['dnd5e']);

/** Werte eines Spielerbogens für die Übersicht. */
export function partyRow(c: Character): PartyRow {
  const v = c.values;
  const field = coinField(c.templateId);
  const kind = luckOf(c.templateId);
  // Omen vergibt nicht die SL, sie stehen als Zahl im Bogen.
  const luck = kind === 'omens' ? null : kind;
  return {
    id: c.id,
    name: c.name,
    templateId: c.templateId,
    luck: luck && { kind: luck, held: holdsLuck(c) },
    bardic: bardicDie(c),
    hp: num(v['hp']),
    hpMax: num(v['hpMax']),
    hpTemp: Math.max(0, num(v['hpTemp']) ?? 0),
    ac: num(v['ac']),
    passive: PASSIVE_TEMPLATES.has(c.templateId) ? passivePerception(c) : null,
    conditions: c.conditions,
    exhaustion: c.templateId === 'dnd5e' ? exhaustionLevel(v) : 0,
    hunger: hungerDays(v),
    slots: spellSlots(v),
    hitDice: hitDicePools(c),
    coins: field ? sheetCount(v[field]) : null,
  };
}

/** Spielercharaktere (ohne Begleiter) der Gruppe, nach Namen sortiert. */
export function partyMembers(characters: readonly Character[]): Character[] {
  return characters
    .filter((c) => c.ownerPlayerId !== null && !c.companionOf)
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** Gegenstand aus der Kasse nehmen: Rest bleibt, bei 0 fällt er weg. */
export function takePartyItem(items: readonly PartyItem[], id: string, qty: number): PartyItem[] {
  return items.flatMap((it) => {
    if (it.id !== id) return [it];
    const left = it.qty - qty;
    return left > 0 ? [{ ...it, qty: left }] : [];
  });
}
