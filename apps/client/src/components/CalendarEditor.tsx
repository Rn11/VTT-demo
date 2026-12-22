import { useState, type FormEvent } from 'react';
import {
  CALENDAR_MOONS_MAX,
  CALENDAR_NAME_MAX,
  CALENDAR_SUFFIX_MAX,
  CALENDAR_YEAR_MAX,
  LEAP_RULES,
  MOON_CYCLE_MAX,
  MOON_CYCLE_MIN,
  calendarSchema,
  type Calendar,
  type LeapRule,
  type Moon,
} from '@vtt/shared';
import {
  earthCalendar,
  earthSky,
  fantasyCalendar,
  isEarth,
  monthsText,
  parseMonths,
  parseWeekdays,
} from '../lib/calendar';
import { send } from '../lib/socket';
import { t } from '../i18n';
import { Icon } from './Icon';

const LEAP_TEXT = { every4: 'calLeapEvery4', gregorian: 'calLeapGregorian' } as const;

/** Felder des Formulars: Monate und Wochentage als Text (eine Zeile je Eintrag). */
interface Draft extends Omit<Calendar, 'months' | 'weekdays'> {
  months: string;
  weekdays: string;
}

const draftOf = (c: Calendar): Draft => ({
  ...c,
  months: monthsText(c.months),
  weekdays: c.weekdays.join('\n'),
});

/** Auswahl der Vorlage für einen neuen Kalender. */
export function CalendarPresets({ onPick }: { onPick: (c: Calendar) => void }) {
  return (
    <div className="cal-presets">
      <p>{t('calIntro')}</p>
      <div className="row wrap">
        <button type="button" onClick={() => onPick(earthCalendar(new Date().getFullYear()))}>
          {t('calPresetEarth')}
        </button>
        <button type="button" onClick={() => onPick(fantasyCalendar())}>
          {t('calPresetFantasy')}
        </button>
      </div>
    </div>
  );
}

function MoonRows({ moons, onChange }: { moons: Moon[]; onChange: (m: Moon[]) => void }) {
  const patch = (at: number, part: Partial<Moon>) =>
    onChange(moons.map((m, i) => (i === at ? { ...m, ...part } : m)));
  return (
    <fieldset>
      <legend>{t('calMoons')}</legend>
      {moons.map((m, i) => (
        // Zeilen haben keine eigene ID; Felder sind kontrolliert, daher reicht die Position.
        <div className="row wrap" key={i}>
          <label>
            {t('calMoonName')}
            <input
              required
              maxLength={CALENDAR_NAME_MAX}
              value={m.name}
              onChange={(e) => patch(i, { name: e.target.value })}
            />
          </label>
          <label>
            {t('calMoonCycle')}
            <input
              type="number"
              required
              min={MOON_CYCLE_MIN}
              max={MOON_CYCLE_MAX}
              step="any"
              value={m.cycle}
              onChange={(e) => patch(i, { cycle: Number(e.target.value) })}
            />
          </label>
          <label>
            {t('calMoonAge')}
            <input
              type="number"
              required
              min={0}
              max={MOON_CYCLE_MAX}
              step="any"
              value={m.age}
              onChange={(e) => patch(i, { age: Number(e.target.value) })}
            />
          </label>
          <button
            type="button"
            className="icon"
            aria-label={`${t('delete')}: ${m.name}`}
            title={t('delete')}
            onClick={() => onChange(moons.filter((_, at) => at !== i))}
          >
            <Icon name="trash" />
          </button>
        </div>
      ))}
      {moons.length < CALENDAR_MOONS_MAX && (
        <button
          type="button"
          className="secondary small"
          onClick={() => onChange([...moons, { name: t('calMoonDefault'), cycle: 28, age: 0 }])}
        >
          {t('calMoonAdd')}
        </button>
      )}
    </fieldset>
  );
}

/** Kalender einrichten oder ändern (nur SL). */
export function CalendarEditor({
  initial,
  existing,
  onDone,
}: {
  initial: Calendar;
  /** Schon gespeichert (dann entfernbar)? */
  existing: boolean;
  onDone: () => void;
}) {
  const [draft, setDraft] = useState(() => draftOf(initial));
  const patch = (part: Partial<Draft>) => setDraft((d) => ({ ...d, ...part }));
  const { months, bad } = parseMonths(draft.months);
  const weekdays = parseWeekdays(draft.weekdays);

  // Gekürzte Listen: Auswahl zeigt sonst auf einen Eintrag, den es nicht mehr gibt.
  const within = (at: number, length: number) => Math.max(0, Math.min(at, length - 1));
  const start = {
    ...draft.start,
    month: within(draft.start.month, months.length),
    weekday: within(draft.start.weekday, weekdays.length),
  };
  const leap = draft.leap && { ...draft.leap, month: within(draft.leap.month, months.length) };

  // Beim echten Kalender folgen Wochentag und erster Mond dem Datum.
  const setStart = (part: Partial<Calendar['start']>) => {
    const next = { ...start, ...part };
    if (!isEarth({ months, weekdays, leap })) return patch({ start: next });
    const { weekday, age } = earthSky(next.year, next.month, next.day);
    patch({
      start: { ...next, weekday },
      moons: draft.moons.map((m, i) => (i === 0 ? { ...m, age } : m)),
    });
  };

  const parsed = calendarSchema.safeParse({ ...draft, months, weekdays, start, leap });
  const valid = bad === null && parsed.success;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (bad !== null || !parsed.success) return;
    send({ type: 'calendar.set', calendar: parsed.data });
    onDone();
  };
  const remove = () => {
    if (!window.confirm(t('calRemoveConfirm'))) return;
    send({ type: 'calendar.set', calendar: null });
    onDone();
  };
  const monthOptions = months.map((m, i) => (
    <option key={i} value={i}>
      {m.name}
    </option>
  ));

  return (
    <form className="cal-editor" onSubmit={submit}>
      <div className="cal-editor-lists">
        <label>
          {t('calMonths')}
          <textarea
            rows={8}
            value={draft.months}
            onChange={(e) => patch({ months: e.target.value })}
          />
        </label>
        <label>
          {t('calWeekdays')}
          <textarea
            rows={8}
            value={draft.weekdays}
            onChange={(e) => patch({ weekdays: e.target.value })}
          />
        </label>
      </div>
      <fieldset>
        <legend>{t('calStart')}</legend>
        <div className="row wrap">
          <label>
            {t('timeDay')}
            <input
              type="number"
              required
              min={1}
              value={start.day}
              onChange={(e) => setStart({ day: Math.trunc(Number(e.target.value)) })}
            />
          </label>
          <label>
            {t('calMonth')}
            <select
              value={start.month}
              onChange={(e) => setStart({ month: Number(e.target.value) })}
            >
              {monthOptions}
            </select>
          </label>
          <label>
            {t('calYear')}
            <input
              type="number"
              required
              min={1}
              max={CALENDAR_YEAR_MAX}
              value={start.year}
              onChange={(e) => setStart({ year: Math.trunc(Number(e.target.value)) })}
            />
          </label>
          <label>
            {t('calSuffix')}
            <input
              maxLength={CALENDAR_SUFFIX_MAX}
              value={draft.suffix}
              onChange={(e) => patch({ suffix: e.target.value })}
            />
          </label>
          {weekdays.length > 0 && (
            <label>
              {t('calWeekday')}
              <select
                value={start.weekday}
                onChange={(e) => patch({ start: { ...start, weekday: Number(e.target.value) } })}
              >
                {weekdays.map((w, i) => (
                  <option key={i} value={i}>
                    {w}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
      </fieldset>
      <fieldset>
        <legend>{t('calLeap')}</legend>
        <div className="row wrap">
          <select
            aria-label={t('calLeap')}
            value={leap?.rule ?? ''}
            onChange={(e) => {
              const rule = e.target.value as LeapRule | '';
              patch({ leap: rule ? { month: leap?.month ?? 0, rule } : null });
            }}
          >
            <option value="">{t('calLeapNone')}</option>
            {LEAP_RULES.map((r) => (
              <option key={r} value={r}>
                {t(LEAP_TEXT[r])}
              </option>
            ))}
          </select>
          {leap && (
            <label>
              {t('calLeapMonth')}
              <select
                value={leap.month}
                onChange={(e) => patch({ leap: { ...leap, month: Number(e.target.value) } })}
              >
                {monthOptions}
              </select>
            </label>
          )}
        </div>
      </fieldset>
      <MoonRows moons={draft.moons} onChange={(moons) => patch({ moons })} />
      {!valid && (
        <p className="error-text" role="alert">
          {bad !== null ? t('calBadMonth', { line: bad }) : t('calInvalid')}
        </p>
      )}
      {existing && <p className="hint">{t('calChangeHint')}</p>}
      <div className="row wrap">
        <button type="submit" disabled={!valid}>
          {t('calSave')}
        </button>
        <button type="button" className="secondary" onClick={onDone}>
          {t('cancel')}
        </button>
        {existing && (
          <button type="button" className="secondary" onClick={remove}>
            {t('calRemove')}
          </button>
        )}
      </div>
    </form>
  );
}
