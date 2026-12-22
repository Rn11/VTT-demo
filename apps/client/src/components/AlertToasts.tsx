import { useEffect } from 'react';
import { useAlertToasts } from '../lib/alertCenter';
import { logEntryId, type Alert } from '../lib/alerts';
import { useGame } from '../lib/store';

const SHOW_MS = { turn: 6000, roll: 15_000 } as const;

function AlertToast({ alert }: { alert: Alert }) {
  const dismiss = useAlertToasts((s) => s.dismiss);
  const setTab = useGame((s) => s.setSidebarTab);
  const { key, kind, text, messageId } = alert;
  useEffect(() => {
    const timer = setTimeout(() => dismiss(key), SHOW_MS[kind]);
    return () => clearTimeout(timer);
  }, [key, kind, dismiss]);
  const open = () => {
    dismiss(key);
    if (!messageId) return;
    // Gewürfelt wird im Protokoll; am Handy liegt es unter der Karte.
    setTab('log');
    requestAnimationFrame(() =>
      document.getElementById(logEntryId(messageId))?.scrollIntoView({ block: 'center' }),
    );
  };
  return (
    <button type="button" className="toast alert" onClick={open}>
      {kind === 'roll' ? '🎲' : '⚔'} {text}
    </button>
  );
}

/** „Du bist am Zug“, „Probe offen“: kurz eingeblendet, Tippen führt zum Würfelknopf. */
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
