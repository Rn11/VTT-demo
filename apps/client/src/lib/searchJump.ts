import type { HitKind, SearchHit } from './search';
import { useGame, type SidebarTab } from './store';

const TAB_OF: Record<Exclude<HitKind, 'scene' | 'pin' | 'rule' | 'houseRule'>, SidebarTab> = {
  character: 'characters',
  handout: 'handouts',
  note: 'notes',
  quest: 'journal',
  journal: 'journal',
  lore: 'journal',
  playerNote: 'notes',
  table: 'tables',
  compendium: 'compendium',
};

function openPin(sceneId: string, id: string): void {
  const st = useGame.getState();
  if (st.me?.role === 'gm' && st.viewSceneId !== sceneId) st.setViewScene(sceneId);
  // Erst nach dem Szenenwechsel: der schließt offene Kartennotizen.
  requestAnimationFrame(() => {
    const now = useGame.getState();
    const pin = now.scenes[sceneId]?.pins.find((p) => p.id === id);
    if (!pin) return;
    now.openPin({ id });
    // Nur lokal: Karte auf die Nadel schieben und sie kurz markieren.
    const from = now.me?.role === 'gm' ? 'gm' : (now.me?.playerId ?? '');
    now.apply({ type: 'ping', from, sceneId, x: pin.x, y: pin.y, focus: true, zoom: null });
  });
}

let relay: ((hit: SearchHit) => void) | null = null;

/** Eigenes Fenster ohne Karte und Seitenleiste: Sprünge an den Spieltisch weiterreichen. */
export function setHitRelay(fn: ((hit: SearchHit) => void) | null): void {
  relay = fn;
}

const isRule = ({ kind }: SearchHit): boolean => kind === 'rule' || kind === 'houseRule';

/** Zum Treffer springen. */
export function openHit(hit: SearchHit): void {
  // Regeln zeigt jedes Fenster selbst.
  if (relay && !isRule(hit)) return relay(hit);
  const st = useGame.getState();
  if (hit.kind === 'pin') return openPin(hit.sceneId ?? '', hit.id);
  if (hit.kind === 'rule' || hit.kind === 'houseRule') {
    // Erst schließt die Suche und gibt den Fokus zurück, dann merkt ihn sich die Regelhilfe.
    requestAnimationFrame(() => st.openRules([hit.id]));
    return;
  }
  if (hit.kind === 'scene') {
    st.setViewScene(hit.id);
    st.setSidebarTab('scene');
    return;
  }
  st.revealItem({ tab: TAB_OF[hit.kind], id: hit.id });
}
