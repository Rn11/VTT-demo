import { z } from 'zod';

/** Kartenstapel (z. B. Spielkarten für Initiative, Tarot, eigene Ereigniskarten). */
export interface Deck {
  id: string;
  name: string;
  /** Karten insgesamt. */
  size: number;
  /** Noch im Stapel (Reihenfolge kennt nur der Server). */
  remaining: number;
  /** Für Spieler sichtbar? Sonst nur Spielleitung. */
  visible: boolean;
  /** Dürfen Spieler ziehen? */
  playersCanDraw: boolean;
  createdAt: number;
}

export const MAX_DECKS = 20;
export const MAX_DECK_CARDS = 200;
export const DECK_CARD_MAX_LENGTH = 80;

const SUITS = ['♠', '♥', '♦', '♣'];
const RANKS = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'B', 'D', 'K', 'A'];

/** Vorlagen für neue Stapel. Bild-/Damenkürzel deutsch (B, D, K). */
export const DECK_PRESETS = {
  poker: SUITS.flatMap((s) => RANKS.map((r) => `${r}${s}`)),
  pokerJokers: [...SUITS.flatMap((s) => RANKS.map((r) => `${r}${s}`)), 'Joker', 'Joker'],
} as const satisfies Record<string, readonly string[]>;

export type DeckPreset = keyof typeof DECK_PRESETS;

const id = z.string().min(1).max(64);
const name = z.string().trim().min(1).max(80);
const card = z.string().trim().min(1).max(DECK_CARD_MAX_LENGTH);

export const deckMessages = [
  z.object({
    type: z.literal('deck.create'),
    name,
    cards: z.array(card).min(1).max(MAX_DECK_CARDS),
    visible: z.boolean(),
    playersCanDraw: z.boolean().optional(),
  }),
  z.object({
    type: z.literal('deck.update'),
    id,
    name: name.optional(),
    visible: z.boolean().optional(),
    playersCanDraw: z.boolean().optional(),
  }),
  /** Alle Karten zurück und neu mischen. */
  z.object({ type: z.literal('deck.shuffle'), id }),
  /** Oberste Karte ziehen; `hidden`: nur Ziehende(r) und Spielleitung sehen sie. */
  z.object({ type: z.literal('deck.draw'), id, hidden: z.boolean().optional() }),
  z.object({ type: z.literal('deck.delete'), id }),
] as const;
