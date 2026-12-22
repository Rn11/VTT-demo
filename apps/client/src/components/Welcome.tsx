import { useEffect, useRef, useState } from 'react';
import { t, type TextKey } from '../i18n';
import { useGame } from '../lib/store';

const KEY = 'vtt.welcomed';

const PLAYER_TIPS: TextKey[] = [
  'welcomeTipMove',
  'welcomeTipDice',
  'welcomeTipPing',
  'welcomeTipTabs',
  'welcomeTipKeys',
];
const GM_TIPS: TextKey[] = [
  'welcomeTipInvite',
  'welcomeTipScene',
  'welcomeTipFog',
  'welcomeTipSecret',
  'welcomeTipKeys',
];

function seen(role: string): boolean {
  try {
    return (localStorage.getItem(KEY) ?? '').split(',').includes(role);
  } catch {
    return false;
  }
}

function markSeen(role: string): void {
  try {
    const list = (localStorage.getItem(KEY) ?? '').split(',').filter(Boolean);
    localStorage.setItem(KEY, [...new Set([...list, role])].join(','));
  } catch {
    /* gilt dann nur bis zum Neuladen */
  }
}

/** Kurze Einführung beim ersten Besuch am Tisch (je Gerät und Rolle), danach weg. */
export function Welcome({
  forceOpen = false,
  onClose,
}: {
  forceOpen?: boolean;
  onClose?: () => void;
}) {
  const role = useGame((s) => s.me?.role ?? null);
  const name = useGame((s) => s.me?.name ?? '');
  const coGm = useGame((s) => s.me?.coGm === true);
  const [dismissed, setDismissed] = useState(false);
  const ref = useRef<HTMLElement>(null);
  // Über die Hilfe neu geöffnet: Fokus auf die Karte, damit man sie bemerkt.
  useEffect(() => {
    if (forceOpen) ref.current?.focus();
  }, [forceOpen]);
  if (!role) return null;
  const open = forceOpen || (!dismissed && !seen(role));
  if (!open) return null;
  const close = () => {
    markSeen(role);
    setDismissed(true);
    onClose?.();
    // Karte verschwindet: Fokus nicht auf <body> fallen lassen.
    document.getElementById('tab-panel')?.focus();
  };
  // Einladen kann nur der Besitzer des Abenteuers.
  const gmTips = coGm ? GM_TIPS.filter((k) => k !== 'welcomeTipInvite') : GM_TIPS;
  const tips = role === 'gm' ? gmTips : PLAYER_TIPS;
  return (
    <section ref={ref} tabIndex={-1} className="welcome" aria-labelledby="welcome-title">
      <h2 id="welcome-title">{t('welcomeTitle', { name })}</h2>
      <ul>
        {tips.map((k) => (
          <li key={k}>{t(k)}</li>
        ))}
      </ul>
      <button type="button" className="small" onClick={close}>
        {t('welcomeDone')}
      </button>
    </section>
  );
}
