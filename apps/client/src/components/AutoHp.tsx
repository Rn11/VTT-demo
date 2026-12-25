import { AUTO_HP_MODES, type AutoHpMode, type Message } from '@vtt/shared';
import { t, type TextKey } from '../i18n';
import { booksItself } from '../lib/hpLog';
import { isReacting } from '../lib/mob';
import { send } from '../lib/socket';
import { useGame } from '../lib/store';
import { Section } from './ui';

const MODES: Record<AutoHpMode, TextKey> = {
  off: 'autoHpOff',
  foes: 'autoHpFoes',
  all: 'autoHpAll',
};

/** Schaden und Heilung von selbst buchen (nur SL). */
export function AutoHpSection() {
  const mode = useGame((s) => s.adventure?.autoHp ?? 'off');
  return (
    <Section title={t('autoHpTitle')}>
      <p className="muted small">{t('autoHpHint')}</p>
      <select
        aria-label={t('autoHpTitle')}
        data-testid="auto-hp"
        value={mode}
        onChange={(e) => send({ type: 'autoHp.set', mode: e.target.value as AutoHpMode })}
      >
        {AUTO_HP_MODES.map((m) => (
          <option key={m} value={m}>
            {t(MODES[m])}
          </option>
        ))}
      </select>
    </Section>
  );
}

/** Schon von selbst gebucht: statt der Knöpfe, sonst träfe ein Klick doppelt. */
export const AutoBooked = () => (
  <span className="muted small" data-testid="auto-booked">
    ✓ {t('autoHpDone')}
  </span>
);

/** Der Server bucht erst, wenn niemand mehr reagieren kann. */
export function AutoHpWait({ m }: { m: Message }) {
  const waits = useGame((s) => s.me?.role === 'gm' && booksItself(s, m) && isReacting(m, s.combat));
  if (!waits) return null;
  return (
    <span className="muted small" data-testid="auto-hp-wait">
      ⏳ {t('autoHpWait')}
    </span>
  );
}
