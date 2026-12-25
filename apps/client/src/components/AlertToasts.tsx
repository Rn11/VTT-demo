import { useEffect, useSyncExternalStore } from 'react';
import { useAlertToasts } from '../lib/alertCenter';
import { logEntryId, type Alert } from '../lib/alerts';
import { useGame } from '../lib/store';
import { jumpToOwnToken } from './MapView';

const ICON = {
  turn: '⚔',
  roll: '🎲',
  offer: '🎁',
  safety: '✕',
  scene: '🚪',
  return: '👋',
  note: '📝',
} as const;
const SHOW_MS = {
  turn: 6000,
  roll: 15_000,
  offer: 15_000,
  safety: 15_000,
  scene: 15_000,
  return: 15_000,
  note: 15_000,
} as const;

const onVisibility = (cb: () => void) => {
  document.addEventListener('visibilitychange', cb);
  return () => document.removeEventListener('visibilitychange', cb);
};

function AlertToast({ alert }: { alert: Alert }) {
  const dismiss = useAlertToasts((s) => s.dismiss);
  const setTab = useGame((s) => s.setSidebarTab);
  const { key, kind, text, messageId, sceneId, noteId } = alert;
  // Im Hintergrund läuft die Zeit nicht: Wer über die Meldung zurückkommt, findet den Hinweis noch.
  const hidden = useSyncExternalStore(onVisibility, () => document.hidden);
  useEffect(() => {
    if (hidden) return;
    const timer = setTimeout(() => dismiss(key), SHOW_MS[kind]);
    return () => clearTimeout(timer);
  }, [key, kind, dismiss, hidden]);
  const open = () => {
    dismiss(key);
    if (sceneId) return useGame.getState().setViewScene(sceneId);
    if (noteId) return useGame.getState().revealItem({ tab: 'notes', id: noteId });
    if (kind === 'offer') {
      setTab('party');
      requestAnimationFrame(() =>
        document.querySelector('.party-panel .item-offers')?.scrollIntoView({ block: 'center' }),
      );
      return;
    }
    if (kind === 'turn') {
      document.querySelector('.map')?.scrollIntoView({ block: 'nearest' });
      return jumpToOwnToken(false);
    }
    if (!messageId) return;
    // Gewürfelt wird im Protokoll; am Handy liegt es unter der Karte.
    setTab('log');
    requestAnimationFrame(() =>
      document.getElementById(logEntryId(messageId))?.scrollIntoView({ block: 'center' }),
    );
  };
  return (
    <button type="button" className="toast alert" onClick={open}>
      {ICON[kind]} {text}
    </button>
  );
}

/** „Du bist am Zug“, „Probe offen“: kurz eingeblendet, „Angebot“; Tippen führt zur eigenen Figur, zum Würfelknopf bzw. zur Gruppe. */
export function AlertToasts() {
  const items = useAlertToasts((s) => s.items);
  return (
    <div className="toasts alerts" role="status" data-testid="alerts">
      {items.map((a) => (
        <AlertToast key={a.key} alert={a} />
      ))}
    </div>
  );
}
