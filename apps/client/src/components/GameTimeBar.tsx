import { useState, type FormEvent } from 'react';
import {
  TIME_STEPS,
  clockText,
  daylightAt,
  gameSecondsOf,
  stepUnit,
  timeParts,
  MAX_GAME_DAY,
  dateOfDay,
  dayOfDate,
  monthDays,
  type Calendar,
  type CalendarDate,
  type DayPhase,
  type GameTime,
} from '@vtt/shared';
import { dateHint, shortDate } from '../lib/calendar';
import { send } from '../lib/socket';
import { useGame } from '../lib/store';
import { t } from '../i18n';
import { CalendarDialog } from './CalendarDialog';
import { Icon } from './Icon';

const PHASE_ICON: Record<DayPhase, string> = { night: '🌙', dawn: '🌅', day: '☀', dusk: '🌇' };

/** Kurzform eines Schritts, z. B. „+8 Std.“. */
export function stepLabel(step: number): string {
  const { unit, n } = stepUnit(step);
  const key =
    unit === 'days' ? 'timeStepDays' : unit === 'hours' ? 'timeStepHours' : 'timeStepMinutes';
  return t(key, { n });
}

/** Datum im Kalender statt gezählter Tage; meldet den Spieltag (null = gibt es nicht). */
function DateFields({
  calendar,
  day,
  onChange,
}: {
  calendar: Calendar;
  day: number;
  onChange: (day: number | null) => void;
}) {
  const [date, setDate] = useState<CalendarDate>(() => dateOfDay(calendar, day));
  const change = (part: Partial<CalendarDate>) => {
    const next = { ...date, ...part };
    setDate(next);
    onChange(dayOfDate(calendar, next));
  };
  return (
    <>
      <label>
        {t('timeDay')}{' '}
        <input
          type="number"
          className="narrow"
          min={1}
          max={monthDays(calendar, date.year, date.month)}
          value={date.day}
          onChange={(e) => change({ day: Math.trunc(Number(e.target.value)) })}
        />
      </label>
      <label>
        {t('calMonth')}{' '}
        <select value={date.month} onChange={(e) => change({ month: Number(e.target.value) })}>
          {calendar.months.map((m, i) => (
            <option key={i} value={i}>
              {m.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        {t('calYear')}{' '}
        <input
          type="number"
          className="narrow"
          min={calendar.start.year}
          value={date.year}
          onChange={(e) => change({ year: Math.trunc(Number(e.target.value)) })}
        />
      </label>
    </>
  );
}

function SetTimeForm({
  time,
  calendar,
  onDone,
}: {
  time: GameTime;
  calendar: Calendar | null;
  onDone: () => void;
}) {
  const p = timeParts(time.seconds);
  const [day, setDay] = useState<number | null>(p.day);
  const [clock, setClock] = useState(clockText(time.seconds));
  const valid = day !== null && day >= 1 && day <= MAX_GAME_DAY;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const [h, m] = clock.split(':').map(Number);
    if (!Number.isFinite(h) || !Number.isFinite(m) || !valid) return;
    send({ type: 'time.set', seconds: gameSecondsOf({ day, hour: h!, minute: m! }) });
    onDone();
  };
  return (
    <form className="game-time-form" onSubmit={submit} aria-label={t('timeSet')}>
      {calendar ? (
        <DateFields calendar={calendar} day={p.day} onChange={setDay} />
      ) : (
        <label>
          {t('timeDay')}{' '}
          <input
            type="number"
            className="narrow"
            min={1}
            max={MAX_GAME_DAY}
            value={day ?? 1}
            onChange={(e) => setDay(Math.trunc(Number(e.target.value)) || 1)}
          />
        </label>
      )}
      <label>
        {t('timeClock')}{' '}
        <input type="time" required value={clock} onChange={(e) => setClock(e.target.value)} />
      </label>
      {!valid && (
        <span className="error-text" role="alert">
          {t('calNoSuchDate')}
        </span>
      )}
      <div className="row">
        <button type="submit" disabled={!valid}>
          {t('save')}
        </button>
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
  const calendar = useGame((s) => s.calendar?.calendar ?? null);
  const isGm = useGame((s) => s.me?.role === 'gm');
  const [setting, setSetting] = useState(false);
  // Bedienknöpfe der SL eingeklappt, damit die Leiste die Initiative nicht verdeckt.
  const [open, setOpen] = useState(false);
  const [showCalendar, setShowCalendar] = useState(false);
  // Verdeckt oder entfernt: Fenster schließen, damit es beim Einblenden nicht von selbst aufgeht.
  const available = time !== null && (isGm || calendar !== null);
  if (showCalendar && !available) setShowCalendar(false);
  if (!time) return null;
  const { day } = timeParts(time.seconds);
  const phase = daylightAt(time.seconds, calendar).phase;
  const clock = clockText(time.seconds);
  const label = calendar ? `${shortDate(calendar, day)} · ${clock}` : t('timeNow', { day, clock });
  const phaseText = t(`timePhase_${phase}`);
  const hint = calendar ? `${dateHint(calendar, day)} · ${phaseText}` : phaseText;
  return (
    <div className={`game-time${time.shown ? '' : ' clock-hidden'}`} data-testid="game-time">
      {isGm ? (
        <button
          type="button"
          className="game-time-now"
          title={`${hint} · ${t('timeControls')}`}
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
      ) : calendar ? (
        <button
          type="button"
          className="game-time-now"
          title={`${hint} · ${t('calOpen')}`}
          onClick={() => setShowCalendar(true)}
        >
          <span aria-hidden="true">{PHASE_ICON[phase]}</span>{' '}
          <span aria-live="polite">{label}</span>
        </button>
      ) : (
        <span className="game-time-now" title={hint} aria-live="polite">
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
            className="secondary small"
            title={t('calOpen')}
            onClick={() => setShowCalendar(true)}
          >
            <span aria-hidden="true">📅</span> {t('calendar')}
          </button>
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
            title={t(time.meals ? 'mealsOff' : 'mealsOn')}
            aria-label={t('mealsDaily')}
            aria-pressed={time.meals === true}
            onClick={() => send({ type: 'time.meals', on: !time.meals })}
          >
            <span aria-hidden="true">🍞</span>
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
      {isGm && open && setting && (
        <SetTimeForm time={time} calendar={calendar} onDone={() => setSetting(false)} />
      )}
      {showCalendar && <CalendarDialog onClose={() => setShowCalendar(false)} />}
    </div>
  );
}
