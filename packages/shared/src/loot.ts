import { z } from 'zod';
import { handShape } from './hand-schema';
import type { Character } from './types';
import {
  PARTY_COINS_MAX,
  PARTY_ITEM_NAME_MAX,
  PARTY_QTY_MAX,
  coinField,
  partyItemSchema,
  type PartyItem,
} from './party';
import { regionTrapSchema, type RegionTrap } from './regions';
import { sheetCount } from './rewards';
import { itemStats, statsField } from './sheet-item';
import { publicGoods } from './unidentified';
import { DOOR_WAYS, doorDcSchema, type DoorWay } from './walls';

/**
 * Beute auf der Karte (Owlbear „Loot!“): Truhe, Sack oder besiegter NSC mit Münzen und
 * Gegenständen (`scenes.loot`). Die SL füllt und gibt frei, Spieler nehmen in den eigenen Bogen
 * oder in die Gruppenkasse. Nicht im Rückgängig-Verlauf: sonst käme Genommenes doppelt zurück.
 */

export const LOOT_ICONS = ['chest', 'sack', 'body'] as const;
export type LootIcon = (typeof LOOT_ICONS)[number];

/** Verborgen (nur SL) → verschlossen (Spieler sehen nur den Behälter) → offen (Inhalt nehmbar). */
export const LOOT_STATES = ['hidden', 'closed', 'open'] as const;
export type LootState = (typeof LOOT_STATES)[number];

export const LOOT_MAX = 100;
export const LOOT_ITEMS_MAX = 50;
export const LOOT_TITLE_MAX = 60;
/** Kürzer als im Bogen (ganze Beute in einer Nachricht), lang genug für jeden SRD-Gegenstand. */
export const LOOT_NOTE_MAX = 600;

export interface LootPile {
  id: string;
  x: number;
  y: number;
  title: string;
  icon: LootIcon;
  state: LootState;
  coins: number;
  items: PartyItem[];
  /** Zählt bei jeder Inhaltsänderung hoch: veraltete Bearbeitung der SL fällt auf. */
  rev: number;
  /** SG, um Verschlossenes zu knacken bzw. aufzubrechen (nur SL; fehlt = geht nicht). */
  pickDc?: number;
  forceDc?: number;
  /** Eingebaute Falle (nur SL): trifft, wer die verschlossene Beute knackt oder aufbricht. */
  trap?: RegionTrap;
  /** Die Falle ist entdeckt; Spieler bekommen stattdessen `trapped`. */
  found?: boolean;
  /** Nur für Spieler: was sie an der verschlossenen Beute versuchen können. */
  ways?: DoorWay[];
  /** Nur für Spieler: entdeckte, noch scharfe Falle; `disarm` = sie lässt sich entschärfen. */
  trapped?: true;
  disarm?: true;
}

const COORD_MAX = 100_000;
const coord = z.number().finite().min(-COORD_MAX).max(COORD_MAX);
const id = z.string().min(1).max(64);

export const lootSchema = z.object({
  /** Fehlt = neue Beute (Server vergibt die ID). */
  id: id.optional(),
  x: coord,
  y: coord,
  title: z.string().trim().max(LOOT_TITLE_MAX),
  icon: z.enum(LOOT_ICONS),
  state: z.enum(LOOT_STATES),
  coins: z.number().int().min(0).max(PARTY_COINS_MAX),
  items: z.array(partyItemSchema).max(LOOT_ITEMS_MAX),
  /** Stand, auf dem die Bearbeitung beruht (nur bei vorhandener Beute). */
  rev: z.number().int().min(0).optional(),
  pickDc: doorDcSchema.optional(),
  forceDc: doorDcSchema.optional(),
  trap: regionTrapSchema.optional(),
  found: z.boolean().optional(),
});
export type LootInput = z.infer<typeof lootSchema>;

export const lootMessages = [
  /** Beute anlegen oder ersetzen (nur SL). */
  z.object({ type: z.literal('loot.save'), sceneId: id, pile: lootSchema }),
  /** Verschieben oder freigeben, ohne den Inhalt anzufassen (nur SL). */
  z.object({
    type: z.literal('loot.set'),
    sceneId: id,
    id,
    x: coord.optional(),
    y: coord.optional(),
    state: z.enum(LOOT_STATES).optional(),
  }),
  z.object({ type: z.literal('loot.remove'), sceneId: id, id }),
  /** Verschlossenes mit einer eigenen Figur daneben knacken oder aufbrechen (nur Spieler). */
  z.object({
    type: z.literal('chest.try'),
    sceneId: id,
    id,
    way: z.enum(DOOR_WAYS),
    tokenId: id.optional(),
    advantage: z.enum(['normal', 'advantage', 'disadvantage']).optional(),
    ...handShape,
  }),
  /** Aus offener Beute nehmen: in einen Bogen (Spieler nur eigene) oder zur Gruppe (`party`). */
  z.object({
    type: z.literal('loot.take'),
    sceneId: id,
    id,
    to: id,
    what: z.discriminatedUnion('kind', [
      z.object({ kind: z.literal('all') }),
      z.object({ kind: z.literal('coins'), n: z.number().int().min(1).max(PARTY_COINS_MAX) }),
      z.object({
        kind: z.literal('item'),
        id,
        qty: z.number().int().min(1).max(PARTY_QTY_MAX).optional(),
      }),
    ]),
  }),
] as const;

/** Neue, verborgene Beute an einer Kartenstelle. */
export function newLootInput(x: number, y: number): LootInput {
  return {
    x: Math.round(x),
    y: Math.round(y),
    title: '',
    icon: 'chest',
    state: 'hidden',
    coins: 0,
    items: [],
  };
}

/** Münzen und Gegenstände eines NSC-Bogens als Beute (Fähigkeiten und Zauber nicht). */
export function lootFromSheet(
  c: Pick<Character, 'templateId' | 'values' | 'items'>,
): Pick<LootInput, 'coins' | 'items'> {
  const field = coinField(c.templateId);
  return {
    coins: field ? Math.min(PARTY_COINS_MAX, sheetCount(c.values[field])) : 0,
    items: c.items
      .filter((it) => it.kind === 'item' && it.qty > 0 && it.name.trim())
      .slice(0, LOOT_ITEMS_MAX)
      .map((it) => ({
        name: it.name.trim().slice(0, PARTY_ITEM_NAME_MAX).trim(),
        qty: Math.max(1, Math.min(PARTY_QTY_MAX, Math.trunc(it.qty))),
        note: it.note.trim().slice(0, LOOT_NOTE_MAX).trim(),
        ...statsField(itemStats(it)),
      })),
  };
}

export const lootIsEmpty = (p: Pick<LootPile, 'coins' | 'items'>): boolean =>
  p.coins === 0 && p.items.length === 0;

/** Was sich an verschlossener Beute per Wurf versuchen lässt. */
export function lootWays(p: LootPile): DoorWay[] {
  if (p.state !== 'closed') return [];
  return [
    ...(p.pickDc === undefined ? [] : (['pick'] as const)),
    ...(p.forceDc === undefined ? [] : (['force'] as const)),
  ];
}

/** Verschlossen mit scharfer Falle darin? */
export const hasArmedTrap = (p: LootPile): boolean => p.state === 'closed' && !!p.trap?.armed;

/** Entdeckte, noch scharfe Falle, für die die SL das Entschärfen erlaubt. */
export const canDisarmLoot = (p: LootPile): boolean =>
  hasArmedTrap(p) && !!p.found && p.trap?.disarmDc !== undefined;

/** Beute für Spieler: verborgene fehlt, verschlossene kommt ohne Inhalt, SG und Falle nie. */
export function playerLoot(piles: readonly LootPile[]): LootPile[] {
  return piles
    .filter((p) => p.state !== 'hidden')
    .map((pile) => {
      const { pickDc: _pick, forceDc: _force, ways: _ways, trap: _trap, ...open } = pile;
      const { found: _found, trapped: _trapped, disarm: _disarm, ...p } = open;
      if (p.state !== 'closed') return { ...p, items: p.items.map(publicGoods) };
      const ways = lootWays(pile);
      return {
        ...{ ...p, coins: 0, items: [], rev: 0 },
        ...(ways.length ? { ways } : {}),
        ...(hasArmedTrap(pile) && pile.found ? { trapped: true as const } : {}),
        ...(canDisarmLoot(pile) ? { disarm: true as const } : {}),
      };
    });
}
