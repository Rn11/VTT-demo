import { useState, type FormEvent } from 'react';
import {
  TIME_STEPS,
  clockText,
  dayPhase,
  gameSecondsOf,
  stepUnit,
  timeParts,
  type DayPhase,
  type GameTime,
} from '@vtt/shared';
import { send } from '../lib/socket';
import { useGame } from '../lib/store';
import { t } from '../i18n';
import { Icon } from './Icon';

const PHASE_ICON: Record<DayPhase, string> = { night: '🌙', dawn: '🌅', day: '☀', dusk: '🌇' };

/** Kurzform eines Schritts, z. B. „+8 Std.“. */
export function stepLabel(step: number): string {
  const { unit, n } = stepUnit(step);
  const key =
    unit === 'days' ? 'timeStepDays' : unit === 'hours' ? 'timeStepHours' : 'timeStepMinutes';
  return t(key, { n });
}

function SetTimeForm({ time, onDone }: { time: GameTime; onDone: () => void }) {
  const p = timeParts(time.seconds);
  const [day, setDay] = useState(p.day);
  const [clock, setClock] = useState(clockText(time.seconds));
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const [h, m] = clock.split(':').map(Number);
    if (!Number.isFinite(h) || !Number.isFinite(m) || day < 1) return;
    send({ type: 'time.set', seconds: gameSecondsOf({ day, hour: h!, minute: m! }) });
    onDone();
  };
  return (
    <form className="game-time-form" onSubmit={submit} aria-label={t('timeSet')}>
      <label>
        {t('timeDay')}{' '}
        <input
          type="number"
          className="narrow"
          min={1}
          max={99999}
          value={day}
          onChange={(e) => setDay(Math.trunc(Number(e.target.value)) || 1)}
        />
      </label>
      <label>
        {t('timeClock')}{' '}
        <input type="time" required value={clock} onChange={(e) => setClock(e.target.value)} />
      </label>
      <div className="row">
        <button type="submit">{t('save')}</button>
        <button type="button" className="secondary" onClick={onDone}>
          {t('cancel')}
        </button>
      </div>
    </form>
  );
}

/** Spielzeit in der Kopfleiste: alle sehen Tag und Uhrzeit, die SL stellt sie. */
export function GameTimeBar() {
  const time = useGame((s) => s.time);
  const isGm = useGame((s) => s.me?.role === 'gm');
  const [setting, setSetting] = useState(false);
  // Bedienknöpfe der SL eingeklappt, damit die Leiste die Initiative nicht verdeckt.
  const [open, setOpen] = useState(false);
  if (!time) return null;
  const { day } = timeParts(time.seconds);
  const phase = dayPhase(time.seconds);
  const label = t('timeNow', { day, clock: clockText(time.seconds) });
  return (
    <div className={`game-time${time.shown ? '' : ' clock-hidden'}`} data-testid="game-time">
      {isGm ? (
        <button
          type="button"
          className="game-time-now"
          title={`${t(`timePhase_${phase}`)} · ${t('timeControls')}`}
          aria-expanded={open}
          onClick={() => {
            setOpen(!open);
            setSetting(false);
          }}
        >
          <span aria-hidden="true">{PHASE_ICON[phase]}</span>{' '}
          <span aria-live="polite">{label}</span>
          {!time.shown && <span className="clock-badge">{t('clockHiddenBadge')}</span>}
        </button>
      ) : (
        <span className="game-time-now" title={t(`timePhase_${phase}`)} aria-live="polite">
          <span aria-hidden="true">{PHASE_ICON[phase]}</span> {label}
        </span>
      )}
      {isGm && open && !setting && (
        <span className="game-time-actions">
          {TIME_STEPS.map((step) => (
            <button
              key={step}
              type="button"
              className="secondary small"
              title={t('timeAdvance')}
              onClick={() => send({ type: 'time.advance', seconds: step })}
            >
              {stepLabel(step)}
            </button>
          ))}
          <button
            type="button"
            className="icon"
            title={t('timeSet')}
            aria-label={t('timeSet')}
            onClick={() => setSetting(true)}
          >
            ✎
          </button>
          <button
            type="button"
            className="icon"
            title={time.shown ? t('timeHide') : t('timeShow')}
            aria-label={t('timeVisible')}
            aria-pressed={time.shown}
            onClick={() => send({ type: 'time.show', shown: !time.shown })}
          >
            {time.shown ? <Icon name="eye" /> : <Icon name="eyeOff" />}
          </button>
        </span>
      )}
      {isGm && open && setting && <SetTimeForm time={time} onDone={() => setSetting(false)} />}
    </div>
  );
}
