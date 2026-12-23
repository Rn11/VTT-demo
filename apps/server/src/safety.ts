import { BOUNDARIES_MAX, type Boundary, type ClientMessage, type SafetyCard } from '@vtt/shared';
import { ActionError } from './actions';
import { newId, type Db } from './db';
import { getAdventure, toAdventure, type AdventureRow } from './repo';
import type { Conn, Rooms } from './rooms';

/** X-Karte und Linien/Schleier (shared/safety.ts). Nichts hier speichert oder verschickt den Absender. */

export type SafetyMessage = Extract<ClientMessage, { type: `safety.${string}` }>;

interface SafetyCtx {
  db: Db;
  rooms: Rooms;
  conn: Conn;
  adv: AdventureRow;
}

function saveCard({ db, rooms, adv }: SafetyCtx, card: SafetyCard | null): void {
  db.prepare('UPDATE adventures SET safety_card = ? WHERE id = ?').run(
    JSON.stringify(card),
    adv.id,
  );
  rooms.sendSafetyCard(adv.id, card);
}

function saveBoundaries({ db, rooms, adv }: SafetyCtx, list: Boundary[]): void {
  db.prepare('UPDATE adventures SET boundaries = ? WHERE id = ?').run(JSON.stringify(list), adv.id);
  rooms.broadcastBoundaries(adv.id, list);
}

/** So lange gilt eine weitere X-Karte als dieselbe: kein neuer Alarm. Bewusst nicht je Spieler gezählt. */
const SAME_CARD_MS = 10_000;

/** Hält auf Wunsch an. Die Pause sieht aus wie jede andere: Die Mitspieler erfahren nichts von der Karte. */
function showCard(ctx: SafetyCtx, wantsPause: boolean): void {
  const { db, rooms, conn } = ctx;
  // Frisch lesen: `ctx.adv` trägt bei geteilter Gruppe die Szene des Spielers.
  const stored = getAdventure(db, ctx.adv.id);
  if (!stored) return;
  const before = stored.safetyCard;
  const now = Date.now();
  // Ohne SL am Tisch könnte eine Pause nur von der Karte kommen und verriete sie.
  const pause = wantsPause && rooms.online(stored.id).includes('gm');
  const repeated = before !== null && now - before.at < SAME_CARD_MS && (before.pause || !pause);
  if (!repeated) {
    if (pause && !stored.paused) {
      db.prepare('UPDATE adventures SET paused = 1 WHERE id = ?').run(stored.id);
      rooms.broadcastEntity(stored.id, 'adventure', toAdventure({ ...stored, paused: true }));
    }
    saveCard(ctx, { at: now, pause: pause || before?.pause === true });
  }
  rooms.send(conn, { type: 'safety.sent' });
}

export function handleSafety(ctx: SafetyCtx, msg: SafetyMessage): void {
  const isGm = ctx.conn.viewer.role === 'gm';
  const list = ctx.adv.boundaries;
  if (msg.type === 'safety.card') {
    // Die SL hält einfach selbst an.
    if (isGm) throw new ActionError('forbidden');
    return showCard(ctx, msg.pause);
  }
  if (msg.type === 'safety.add') {
    if (list.length >= BOUNDARIES_MAX) throw new ActionError('tooManyBoundaries');
    return saveBoundaries(ctx, [...list, { id: newId(), kind: msg.kind, text: msg.text }]);
  }
  if (!isGm) throw new ActionError('forbidden');
  if (msg.type === 'safety.clear') return saveCard(ctx, null);
  const entry = list.find((b) => b.id === msg.id);
  if (!entry) throw new ActionError('notFound', { what: 'boundary' });
  if (msg.type === 'safety.remove')
    return saveBoundaries(
      ctx,
      list.filter((b) => b.id !== entry.id),
    );
  saveBoundaries(
    ctx,
    list.map((b) => (b.id === entry.id ? { ...entry, text: msg.text } : b)),
  );
}
