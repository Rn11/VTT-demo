import type { WebSocket } from 'ws';
import type {
  AudioState,
  Combat,
  EntityKind,
  EntityMap,
  Message,
  ServerMessage,
} from '@vtt/shared';
import { audioForPlayer } from '@vtt/shared';
import type { Db } from './db';
import { getAdventure, getOne, loadAdventureData, toScene } from './repo';
import {
  buildSnapshot,
  visibleCombat,
  visibleEntity,
  visibleMessage,
  type Viewer,
  type VisibilityContext,
} from './visibility';

/** Höchstzahl gleichzeitiger Verbindungen einer Person (Tabs, Geräte) je Abenteuer. */
export const WS_MAX_PER_VIEWER = 10;

/** Schlüssel einer Person im Abenteuer: Spielleitung oder Spieler-ID. */
export const viewerKey = (v: Viewer): string => (v.role === 'gm' ? 'gm' : v.playerId);

export interface Conn {
  ws: WebSocket;
  viewer: Viewer;
  adventureId: string;
}

/** Verwaltet die offenen Verbindungen je Abenteuer und verteilt Änderungen gefiltert pro Empfänger. */
export class Rooms {
  private rooms = new Map<string, Set<Conn>>();

  constructor(private db: Db) {}

  join(conn: Conn): void {
    let set = this.rooms.get(conn.adventureId);
    if (!set) this.rooms.set(conn.adventureId, (set = new Set()));
    set.add(conn);
    this.sendSnapshot(conn);
    this.broadcastPresence(conn.adventureId);
  }

  leave(conn: Conn): void {
    const set = this.rooms.get(conn.adventureId);
    if (!set) return;
    set.delete(conn);
    if (set.size === 0) this.rooms.delete(conn.adventureId);
    else this.broadcastPresence(conn.adventureId);
  }

  /** Hat diese Person schon die Höchstzahl an Verbindungen offen? */
  isFull(adventureId: string, viewer: Viewer): boolean {
    const key = viewerKey(viewer);
    let n = 0;
    for (const c of this.rooms.get(adventureId) ?? []) if (viewerKey(c.viewer) === key) n++;
    return n >= WS_MAX_PER_VIEWER;
  }

  connections(adventureId: string): Conn[] {
    return [...(this.rooms.get(adventureId) ?? [])];
  }

  online(adventureId: string): string[] {
    const ids = new Set<string>();
    for (const c of this.connections(adventureId)) ids.add(viewerKey(c.viewer));
    return [...ids];
  }

  send(conn: Conn, msg: ServerMessage): void {
    if (conn.ws.readyState === conn.ws.OPEN) conn.ws.send(JSON.stringify(msg));
  }

  sendSnapshot(conn: Conn): void {
    const data = loadAdventureData(this.db, conn.adventureId);
    if (!data) {
      conn.ws.close(4404, 'Abenteuer nicht gefunden');
      return;
    }
    this.send(conn, {
      type: 'snapshot',
      state: buildSnapshot(data, conn.viewer, this.online(conn.adventureId), Date.now()),
    });
  }

  /** Neuer Gesamtzustand für alle Spieler (z. B. nach Szenenwechsel). */
  resyncPlayers(adventureId: string): void {
    for (const c of this.connections(adventureId))
      if (c.viewer.role === 'player') this.sendSnapshot(c);
  }

  /** Sendet je Empfänger entweder die (gefilterte) Fassung oder eine Entfernung. */
  private visibilityContext(adventureId: string): VisibilityContext {
    const activeSceneId = getAdventure(this.db, adventureId)?.activeSceneId ?? null;
    const active = activeSceneId
      ? getOne(this.db, 'scenes', toScene, activeSceneId, adventureId)
      : null;
    return { activeSceneId, activeFog: active?.fog ?? null };
  }

  broadcastEntity<K extends EntityKind>(adventureId: string, kind: K, item: EntityMap[K]): void {
    const ctx = this.visibilityContext(adventureId);
    for (const c of this.connections(adventureId)) {
      const v = visibleEntity(c.viewer, kind, item, ctx);
      if (v) this.send(c, { type: 'upsert', kind, item: v } as ServerMessage);
      else this.send(c, { type: 'remove', kind, id: item.id });
    }
  }

  /**
   * Geändertes Objekt: `upsert` an alle, die es jetzt sehen; `remove` nur an die, die es vorher
   * sahen. Wer es nie sah, bekommt nichts (verrät keine Existenz oder Aktivität).
   */
  broadcastChanged<K extends EntityKind>(
    adventureId: string,
    kind: K,
    before: EntityMap[K],
    after: EntityMap[K],
  ): void {
    const ctx = this.visibilityContext(adventureId);
    for (const c of this.connections(adventureId)) {
      const v = visibleEntity(c.viewer, kind, after, ctx);
      if (v) this.send(c, { type: 'upsert', kind, item: v } as ServerMessage);
      else if (visibleEntity(c.viewer, kind, before, ctx))
        this.send(c, { type: 'remove', kind, id: after.id });
    }
  }

  /** Neues Objekt nur an Empfänger, die es sehen (kein `remove` an andere: verrät keine Existenz). */
  broadcastCreated<K extends EntityKind>(adventureId: string, kind: K, item: EntityMap[K]): void {
    const ctx = this.visibilityContext(adventureId);
    for (const c of this.connections(adventureId)) {
      const v = visibleEntity(c.viewer, kind, item, ctx);
      if (v) this.send(c, { type: 'upsert', kind, item: v } as ServerMessage);
    }
  }

  /** Entfernung nur an Empfänger, die das Objekt sehen durften (verrät keine Geheimnisse). */
  broadcastRemoveVisible<K extends EntityKind>(
    adventureId: string,
    kind: K,
    item: EntityMap[K],
  ): void {
    const ctx = this.visibilityContext(adventureId);
    for (const c of this.connections(adventureId))
      if (visibleEntity(c.viewer, kind, item, ctx))
        this.send(c, { type: 'remove', kind, id: item.id });
  }

  broadcastRemove(adventureId: string, kind: EntityKind, id: string): void {
    for (const c of this.connections(adventureId)) this.send(c, { type: 'remove', kind, id });
  }

  broadcastMessage(adventureId: string, message: Message): void {
    for (const c of this.connections(adventureId)) {
      const v = visibleMessage(c.viewer, message);
      if (v) this.send(c, { type: 'message', item: v });
    }
  }

  broadcastAudio(adventureId: string, state: AudioState): void {
    const forPlayers = audioForPlayer(state);
    for (const c of this.connections(adventureId)) {
      const visible = c.viewer.role === 'gm' ? state : forPlayers;
      this.send(c, { type: 'audio', state: visible, serverTime: Date.now() });
    }
  }

  broadcastCombat(adventureId: string, combat: Combat): void {
    for (const c of this.connections(adventureId))
      this.send(c, { type: 'combat', state: visibleCombat(c.viewer, combat) });
  }

  broadcastSfx(adventureId: string, assetId: string, volume: number): void {
    for (const c of this.connections(adventureId)) this.send(c, { type: 'sfx', assetId, volume });
  }

  broadcastPresence(adventureId: string): void {
    const online = this.online(adventureId);
    for (const c of this.connections(adventureId)) this.send(c, { type: 'presence', online });
  }

  /** Schließt Verbindungen, z. B. wenn ein Abenteuer gelöscht oder der Einladungslink erneuert wurde. */
  closeWhere(adventureId: string, pred: (c: Conn) => boolean, code: number, reason: string): void {
    for (const c of this.connections(adventureId)) if (pred(c)) c.ws.close(code, reason);
  }
}
