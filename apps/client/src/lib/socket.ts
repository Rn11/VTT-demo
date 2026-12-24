import type { ClientMessage, ServerMessage } from '@vtt/shared';
import { t } from '../i18n';
import { useGame } from './store';
import { parseServer } from './unknownName';
import { debugMessage } from './debug';
import { askForDice } from './handDice';

/** Wer so lange im Hintergrund war (Handy gesperrt, Tab schlief), verbindet sich neu. */
const STALE_AFTER_HIDDEN_MS = 20_000;
/** Hängt der Aufbau so lange (totes Netz), wird abgebrochen und neu versucht. */
const CONNECT_TIMEOUT_MS = 10_000;
const MAX_RETRY_DELAY_MS = 10_000;
/** Schließcodes des Servers, nach denen kein neuer Versuch hilft. */
const FINAL_CLOSE: Record<number, 'denied' | 'gone' | 'kicked' | 'full'> = {
  4401: 'denied',
  4404: 'gone',
  4403: 'kicked',
  4429: 'full',
};

/** Nur die Spieleransicht ist zu Ende (Spieler entfernt, zu viele offen), nicht der Tisch. */
const PREVIEW_LOST = new Set([4401, 4403, 4429]);

/** Hält die WebSocket-Verbindung zum Spieltisch und verbindet sich bei Abbrüchen neu. */
class GameSocket {
  private ws: WebSocket | null = null;
  private adventureId: string | null = null;
  /** Spieleransicht der SL: durch wessen Augen (Spieler-ID). */
  private as: string | null = null;
  private retry = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private hiddenSince: number | null = null;
  /** Endgültig beendet (kein Zugang, entfernt, gelöscht): nicht mehr neu verbinden. */
  private finished = false;

  connect(adventureId: string): void {
    this.disconnect();
    this.adventureId = adventureId;
    this.as = null;
    this.finished = false;
    window.addEventListener('online', this.onOnline);
    document.addEventListener('visibilitychange', this.onVisibility);
    this.open();
  }

  /** Spieleransicht zeigen (Spieler-ID) oder beenden (null): neue Verbindung mit dessen Filter. */
  viewAs(playerId: string | null): void {
    if (!this.adventureId || playerId === this.as) return;
    useGame.getState().switchView(playerId !== null);
    this.as = playerId;
    this.reconnectNow();
  }

  private open(): void {
    if (!this.adventureId) return;
    const store = useGame.getState();
    store.setStatus(store.me ? 'offline' : 'connecting');
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    const query = new URLSearchParams({ adventure: this.adventureId });
    if (this.as) query.set('as', this.as);
    const ws = new WebSocket(`${proto}://${location.host}/ws?${query}`);
    this.ws = ws;
    // Zeitgeber je Verbindung: Das späte onclose einer ersetzten Verbindung trifft ihn nicht.
    const connectTimer = setTimeout(() => {
      if (ws.readyState === WebSocket.CONNECTING) ws.close();
    }, CONNECT_TIMEOUT_MS);
    ws.onopen = () => clearTimeout(connectTimer);
    ws.onmessage = (ev) => {
      if (this.ws !== ws) return;
      this.retry = 0;
      const msg = parseServer(String(ev.data)) as ServerMessage;
      debugMessage('in', msg);
      useGame.getState().apply(msg);
    };
    ws.onclose = (ev) => {
      clearTimeout(connectTimer);
      if (this.ws !== ws) return;
      this.ws = null;
      if (this.as && PREVIEW_LOST.has(ev.code)) {
        this.viewAs(null);
        return useGame.getState().pushError(t('previewLost'));
      }
      const final = FINAL_CLOSE[ev.code];
      if (final) {
        this.finished = true;
        return useGame.getState().setStatus(final);
      }
      useGame.getState().setStatus('offline');
      const delay = Math.min(MAX_RETRY_DELAY_MS, 500 * 2 ** this.retry++);
      this.timer = setTimeout(() => this.open(), delay);
    };
  }

  /** Sofort neu verbinden statt auf den nächsten Versuch zu warten. */
  private reconnectNow(): void {
    if (!this.adventureId) return;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.retry = 0;
    const old = this.ws;
    this.ws = null;
    old?.close();
    this.open();
  }

  /** Wartet gerade nur auf den nächsten Versuch (keine offene oder entstehende Verbindung)? */
  private get waiting(): boolean {
    return this.ws === null && this.adventureId !== null && !this.finished;
  }

  private onOnline = () => {
    if (this.waiting) this.reconnectNow();
  };

  private onVisibility = () => {
    if (document.hidden) {
      this.hiddenSince = Date.now();
      return;
    }
    const away = this.hiddenSince === null ? 0 : Date.now() - this.hiddenSince;
    this.hiddenSince = null;
    // Nach dem Aufwachen wirkt die alte Verbindung oft noch offen, ist aber tot.
    if (this.waiting || away > STALE_AFTER_HIDDEN_MS) this.reconnectNow();
  };

  /** Liefert false (und meldet es), wenn gerade keine Verbindung besteht. */
  send(plain: ClientMessage): boolean {
    if (this.as) return this.refuse(t('previewReadOnly'));
    const msg = askForDice(plain, useGame.getState().me?.role === 'gm');
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(msg));
      debugMessage('out', msg);
      return true;
    }
    // Ein Hinweis genügt, auch wenn z. B. beim Ziehen viele Aktionen ins Leere gehen.
    return this.refuse(t('notSentOffline'));
  }

  private refuse(text: string): false {
    const store = useGame.getState();
    if (store.errors.at(-1)?.text !== text) store.pushError(text);
    return false;
  }

  disconnect(): void {
    window.removeEventListener('online', this.onOnline);
    document.removeEventListener('visibilitychange', this.onVisibility);
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    const ws = this.ws;
    this.ws = null;
    this.adventureId = null;
    ws?.close();
  }
}

export const socket = new GameSocket();
export const send = (msg: ClientMessage): boolean => socket.send(msg);
