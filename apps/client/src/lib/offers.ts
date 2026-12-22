import type { ItemOffer } from '@vtt/shared';
import { actorId } from './rights';
import type { GameState } from './store';

type OfferState = Pick<GameState, 'me' | 'characters' | 'offers'>;

/** Angebote, auf die dieser Spieler antworten soll (Zuschauer und Spieleransicht: keine). */
export function incomingOffers(s: OfferState): ItemOffer[] {
  if (s.me?.role !== 'player' || s.me.spectator) return [];
  const me = actorId(s.me);
  return me ? s.offers.filter((o) => s.characters[o.toId]?.ownerPlayerId === me) : [];
}

/** „2× Heiltrank“, bei einem Stück nur der Name. */
export const offerLabel = (o: Pick<ItemOffer, 'name' | 'qty'>): string =>
  o.qty > 1 ? `${o.qty}× ${o.name}` : o.name;
