import { useEffect, useState } from 'react';
import { useGame } from '../lib/store';
import { clock, turnTimeLeft } from '../lib/turnTimer';
import { t } from '../i18n';

const TICK_MS = 500;

/** Restzeit des laufenden Zugs (nur Anzeige, nichts läuft automatisch ab). */
export function TurnTimer() {
  const seconds = useGame((s) => s.combat.turnSeconds);
  const startedAt = useGame((s) => (s.combat.active ? s.combat.turnStartedAt : undefined));
  const offset = useGame((s) => s.serverOffset);
  const [now, setNow] = useState(() => Date.now());
  const running = !!seconds && startedAt !== undefined;
  useEffect(() => {
    if (!running) return;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), TICK_MS);
    return () => clearInterval(id);
  }, [running, startedAt]);
  if (!running) return null;
  const left = turnTimeLeft(startedAt, seconds, now + offset);
  return (
    <span
      className={`turn-timer${left <= 0 ? ' over' : ''}`}
      role="timer"
      data-testid="turn-timer"
      title={t(left <= 0 ? 'turnTimerOver' : 'turnTimerLeft')}
    >
      ⏱ {clock(left)}
    </span>
  );
}
