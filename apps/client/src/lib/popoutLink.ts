import type { SearchHit } from './search';
import { openHit, setHitRelay } from './searchJump';
import { useGame, type GameState } from './store';

/*
 * Verbindung zwischen Spieltisch und eigenen Fenstern desselben Browsers (BroadcastChannel).
 * Tisch → Fenster: gezeigte Szene, ausgewählte Figuren und Deckung, damit Angriffe und Zauber aus
 * dem Fenster dieselben Ziele treffen. Fenster → Tisch: was eine Karte oder Seitenleiste braucht.
 */

const VIEW_KEYS = ['viewSceneId', 'selectedTokenId', 'selectedTokenIds', 'attackCover'] as const;
type View = Pick<GameState, (typeof VIEW_KEYS)[number]>;
type Tool = Pick<GameState, 'mapTool' | 'areaDraft' | 'areaMoveId'>;

type LinkMessage =
  /** Neues Fenster fragt nach dem Stand; die Antwort (`to`) gilt nur ihm. */
  | { type: 'hello'; from: string }
  | { type: 'view'; view: Partial<View>; to?: string }
  /** Zuletzt benutzter Spieltisch: Nur er übernimmt Aufgaben, sonst wirkten zwei Tabs doppelt. */
  | { type: 'lead' }
  | { type: 'bye' }
  | { type: 'hit'; n: string; hit: SearchHit }
  | { type: 'tool'; n: string; tool: Tool }
  | { type: 'done'; n: string };

type Task = { type: 'hit'; hit: SearchHit } | { type: 'tool'; tool: Tool };

/** So lange wartet ein Fenster, ob ein Spieltisch die Aufgabe übernimmt. */
const ANSWER_MS = 1000;

const newId = () => `${Date.now()}-${Math.random()}`;

const channelFor = (adventureId: string) => new BroadcastChannel(`vtt.table.${adventureId}`);

/** Nur Geändertes melden: Eine im Fenster gewählte Deckung bleibt, wenn am Tisch die Auswahl wechselt. */
const viewOf = (s: GameState, prev?: GameState): Partial<View> =>
  Object.fromEntries(VIEW_KEYS.filter((k) => s[k] !== prev?.[k]).map((k) => [k, s[k]]));

/** Am Spieltisch: Auswahl an die Fenster melden, ihre Aufgaben übernehmen. */
export function startPopoutHost(adventureId: string): () => void {
  const channel = channelFor(adventureId);
  const post = (msg: LinkMessage) => channel.postMessage(msg);
  // In der Spieleransicht zeigt der Tisch eine fremde Sicht: weder melden noch übernehmen.
  const ready = (s: GameState) => s.me !== null && !s.me.preview;
  let leading = true;
  const lead = () => {
    leading = true;
    post({ type: 'lead' });
  };
  // Ohne Tisch gibt es keine Auswahl mehr: Fenster sollen nicht unbemerkt alte Ziele treffen.
  const bye = () => {
    if (!leading) return;
    post({ type: 'view', view: { selectedTokenId: null, selectedTokenIds: [] } });
    post({ type: 'bye' });
  };
  channel.onmessage = (e: MessageEvent<LinkMessage>) => {
    const msg = e.data;
    if (msg.type === 'lead') {
      leading = false;
      return;
    }
    if (msg.type === 'bye') {
      leading = true;
      return;
    }
    const s = useGame.getState();
    if (!leading || !ready(s)) return;
    if (msg.type === 'hello') return post({ type: 'view', view: viewOf(s), to: msg.from });
    if (msg.type !== 'hit' && msg.type !== 'tool') return;
    post({ type: 'done', n: msg.n });
    if (msg.type === 'hit') return openHit(msg.hit);
    s.setMapTool(msg.tool.mapTool);
    useGame.setState({ areaDraft: msg.tool.areaDraft, areaMoveId: msg.tool.areaMoveId });
  };
  const off = useGame.subscribe((s, prev) => {
    if (!leading || !ready(s)) return;
    const view = viewOf(s, ready(prev) ? prev : undefined);
    if (Object.keys(view).length > 0) post({ type: 'view', view });
  });
  lead();
  globalThis.window?.addEventListener('focus', lead);
  globalThis.window?.addEventListener('pagehide', bye);
  return () => {
    off();
    globalThis.window?.removeEventListener('focus', lead);
    globalThis.window?.removeEventListener('pagehide', bye);
    bye();
    channel.close();
  };
}

/** Im eigenen Fenster; `onTask` meldet, ob ein Spieltisch die Aufgabe übernommen hat. */
export function startPopoutGuest(
  adventureId: string,
  onTask: (taken: boolean) => void,
): () => void {
  const channel = channelFor(adventureId);
  const self = newId();
  const waiting = new Map<string, ReturnType<typeof setTimeout>>();
  const post = (msg: LinkMessage) => channel.postMessage(msg);
  const hand = (task: Task) => {
    const n = newId();
    const timer = setTimeout(() => {
      waiting.delete(n);
      onTask(false);
    }, ANSWER_MS);
    waiting.set(n, timer);
    post({ ...task, n });
  };
  channel.onmessage = (e: MessageEvent<LinkMessage>) => {
    const msg = e.data;
    if (msg.type === 'view') {
      if (!msg.to || msg.to === self) useGame.setState(usableView(msg.view, useGame.getState()));
      return;
    }
    if (msg.type !== 'done') return;
    const timer = waiting.get(msg.n);
    if (timer === undefined) return;
    clearTimeout(timer);
    waiting.delete(msg.n);
    onTask(true);
  };
  setHitRelay((hit) => hand({ type: 'hit', hit }));
  const off = useGame.subscribe((s, prev) => {
    if (s.me && !prev.me) post({ type: 'hello', from: self });
    // Kartenwerkzeug gewählt (Zauberfläche, Kegel …): Hier gibt es keine Karte.
    if (s.mapTool === 'pan' || s.mapTool === prev.mapTool) return;
    const { mapTool, areaDraft, areaMoveId } = s;
    s.setMapTool('pan');
    hand({ type: 'tool', tool: { mapTool, areaDraft, areaMoveId } });
  });
  return () => {
    off();
    setHitRelay(null);
    waiting.forEach((timer) => clearTimeout(timer));
    channel.close();
  };
}

/**
 * Szene nur für die SL und nur, wenn bekannt. Figuren ungeprüft: Die Auswahl kann vor der Figur
 * eintreffen (zwei Leitungen), und wer sie nutzt, prüft ohnehin gegen die bekannten Figuren.
 */
function usableView({ viewSceneId, ...rest }: Partial<View>, s: GameState): Partial<View> {
  const known = s.me?.role === 'gm' && viewSceneId && s.scenes[viewSceneId];
  return known ? { ...rest, viewSceneId } : rest;
}
