import { create } from 'zustand';
import { alertsTouched, groupMoved, openAlerts, type Alert } from './alerts';
import { deviceSwitch } from './deviceSetting';
import { clearAlerts, showAlert } from './notify';
import { sound } from './sfx';
import { useGame, type GameState } from './store';

/** Pro Gerät: Ton und Vibration, wenn der Tisch auf mich wartet. */
export const useAlertSignal = deviceSwitch('vtt.alert', () => true);

/** Eingeblendete Hinweise (neueste zuletzt). */
export const useAlertToasts = create<{ items: Alert[]; dismiss(key: string): void }>((set) => ({
  items: [],
  dismiss: (key) => set((s) => ({ items: s.items.filter((a) => a.key !== key) })),
}));

const MAX_TOASTS = 3;
const VIBRATION_MS = [120, 80, 120];
/** Nach der Zugglocke, die bei jedem Wechsel klingt. */
const AFTER_BELL_S = 0.35;

function signal(alerts: readonly Alert[]): void {
  if (!useAlertSignal.getState().on) return;
  sound('alert', 1, alerts.some((a) => a.kind === 'turn') ? AFTER_BELL_S : 0);
  if (!document.hidden) navigator.vibrate?.(VIBRATION_MS);
}

/** Meldungen sind Beiwerk: Lehnt der Browser sie ab, spielt der Tisch normal weiter. */
const ignoreRefusal = (e: unknown) => console.warn('Browser-Meldung nicht möglich', e);

function announce(fresh: readonly Alert[], path: string): void {
  if (fresh.length === 0) return;
  // X-Karte und Rückkehrer haben eigene Leisten (SafetyBar, ReturnBar).
  const toasts = fresh.filter((a) => a.kind !== 'safety' && a.kind !== 'return');
  useAlertToasts.setState((s) => ({ items: [...s.items, ...toasts].slice(-MAX_TOASTS) }));
  signal(fresh);
  if (!document.hidden) return;
  const vibrate = useAlertSignal.getState().on;
  for (const a of fresh) showAlert(a, path, vibrate).catch(ignoreRefusal);
}

/** Höchstens ein Szenenhinweis; er verschwindet, sobald die SL dort ist. */
function followGroup(prev: GameState, s: GameState): void {
  const moved = groupMoved(prev, s);
  useAlertToasts.setState((x) => {
    const rest = x.items.filter(
      (a) => a.kind !== 'scene' || (!moved && a.sceneId !== s.viewSceneId),
    );
    if (!moved) return rest.length === x.items.length ? x : { items: rest };
    return { items: [...rest, moved].slice(-MAX_TOASTS) };
  });
}

/** Einmal beim Betreten des Spieltischs aufrufen; liefert das Aufräumen. */
export function startAlerts(): () => void {
  const path = location.pathname;
  /** Offene Anlässe beim letzten Stand; null = noch kein Stand geladen (dann still übernehmen). */
  let known: ReadonlySet<string> | null = null;
  const tidy = (open: ReadonlySet<string>) => void clearAlerts(open, path).catch(ignoreRefusal);

  const update = (s: GameState) => {
    if (!s.me) return;
    const open = openAlerts(s);
    const keys = new Set(open.map((a) => a.key));
    const before = known;
    known = keys;
    if (!before) return;
    if ([...before].some((k) => !keys.has(k))) {
      useAlertToasts.setState((x) => ({
        // Geteilte Notiz: Im offenen Reiter gilt sie sofort als gesehen, steht aber weit unten.
        items: x.items.filter(
          (a) =>
            a.kind === 'scene' ||
            (a.noteId !== undefined && s.playerNotes[a.noteId] !== undefined) ||
            keys.has(a.key),
        ),
      }));
      tidy(keys);
    }
    announce(
      open.filter((a) => !before.has(a.key)),
      path,
    );
  };

  const onVisible = () => {
    if (!document.hidden) tidy(new Set());
  };
  update(useGame.getState());
  const unsub = useGame.subscribe((s, prev) => {
    if (alertsTouched(prev, s)) update(s);
    if (
      s.viewSceneId !== prev.viewSceneId ||
      s.adventure !== prev.adventure ||
      s.players !== prev.players
    )
      followGroup(prev, s);
  });
  document.addEventListener('visibilitychange', onVisible);
  return () => {
    unsub();
    document.removeEventListener('visibilitychange', onVisible);
    useAlertToasts.setState({ items: [] });
    tidy(new Set());
  };
}
