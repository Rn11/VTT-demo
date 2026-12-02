import { randomInt } from 'node:crypto';
import { MAX_DECKS, WHISPER_GM, type ClientMessage } from '@vtt/shared';
import type { Db } from './db';
import { newId } from './db';
import { getOne, toDeck, toDeckRow } from './repo';
import type { Rooms } from './rooms';
import type { Viewer } from './visibility';
import { ActionError, type NewMessage } from './actions';

export type DeckMessage = Extract<ClientMessage, { type: `deck.${string}` }>;

export interface DeckCtx {
  db: Db;
  rooms: Rooms;
  advId: string;
  viewer: Viewer;
  post: (m: NewMessage) => void;
}

/** Fisher-Yates mit kryptografischem Zufall: Kartenindizes 0…n-1 gemischt. */
export function shuffledPile(n: number): number[] {
  const pile = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [pile[i], pile[j]] = [pile[j]!, pile[i]!];
  }
  return pile;
}

const deckEvent = (key: string, deck: string, card?: string): NewMessage => ({
  kind: 'chat',
  text:
    key === 'logDeckShuffled'
      ? `mischt den Stapel „${deck}“.`
      : `zieht aus „${deck}“: ${card ?? ''}`,
  i18n: { key, params: card === undefined ? { deck } : { deck, card } },
  roll: null,
  hidden: false,
  characterName: null,
  target: null,
});

export function handleDeck(ctx: DeckCtx, msg: DeckMessage): void {
  const { db, rooms, advId, viewer } = ctx;
  const isGm = viewer.role === 'gm';
  const row = (id: string) => {
    const r = getOne(db, 'decks', toDeckRow, id, advId);
    // Verdeckte Stapel gibt es für Spieler nicht (verrät keine Existenz).
    if (!r || (!isGm && !r.deck.visible)) throw new ActionError('notFound', { what: 'deck' });
    return r;
  };
  const deck = (id: string) => getOne(db, 'decks', toDeck, id, advId)!;
  if (!isGm && msg.type !== 'deck.draw') throw new ActionError('forbidden');

  switch (msg.type) {
    case 'deck.create': {
      const count = db
        .prepare('SELECT COUNT(*) AS n FROM decks WHERE adventure_id = ?')
        .get(advId) as { n: number };
      if (Number(count.n) >= MAX_DECKS) throw new ActionError('tooManyDecks');
      const id = newId();
      db.prepare(
        'INSERT INTO decks (id, adventure_id, name, cards, pile, visible, players_can_draw, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      ).run(
        id,
        advId,
        msg.name,
        JSON.stringify(msg.cards),
        JSON.stringify(shuffledPile(msg.cards.length)),
        msg.visible ? 1 : 0,
        msg.playersCanDraw ? 1 : 0,
        Date.now(),
      );
      rooms.broadcastCreated(advId, 'deck', deck(id));
      return;
    }
    case 'deck.update': {
      const { deck: d } = row(msg.id);
      db.prepare('UPDATE decks SET name = ?, visible = ?, players_can_draw = ? WHERE id = ?').run(
        msg.name ?? d.name,
        (msg.visible ?? d.visible) ? 1 : 0,
        (msg.playersCanDraw ?? d.playersCanDraw) ? 1 : 0,
        msg.id,
      );
      rooms.broadcastChanged(advId, 'deck', d, deck(msg.id));
      return;
    }
    case 'deck.shuffle': {
      const r = row(msg.id);
      db.prepare('UPDATE decks SET pile = ? WHERE id = ?').run(
        JSON.stringify(shuffledPile(r.cards.length)),
        msg.id,
      );
      rooms.broadcastChanged(advId, 'deck', r.deck, deck(msg.id));
      ctx.post({ ...deckEvent('logDeckShuffled', r.deck.name), hidden: !r.deck.visible });
      return;
    }
    case 'deck.draw': {
      const r = row(msg.id);
      if (!isGm && !r.deck.playersCanDraw) throw new ActionError('forbidden');
      const top = r.pile.at(-1);
      if (top === undefined) throw new ActionError('deckEmpty');
      db.prepare('UPDATE decks SET pile = ? WHERE id = ?').run(
        JSON.stringify(r.pile.slice(0, -1)),
        msg.id,
      );
      rooms.broadcastChanged(advId, 'deck', r.deck, deck(msg.id));
      const event = deckEvent('logDeckDrew', r.deck.name, r.cards[top] ?? '?');
      // Verdeckt: SL-Zug nur für die SL, Spielerzug nur für Spieler und SL.
      const secret = msg.hidden || !r.deck.visible;
      if (!secret) ctx.post(event);
      else if (isGm) ctx.post({ ...event, hidden: true });
      else ctx.post({ ...event, whisperTo: [WHISPER_GM] });
      return;
    }
    case 'deck.delete': {
      const { deck: d } = row(msg.id);
      db.prepare('DELETE FROM decks WHERE id = ?').run(msg.id);
      rooms.broadcastRemoveVisible(advId, 'deck', d);
      return;
    }
  }
}
