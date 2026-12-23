import { useContext, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import {
  CALENDAR_EVENT_TEXT_MAX,
  CALENDAR_EVENT_TITLE_MAX,
  DAY,
  MAX_GAME_DAY,
  dateOfDay,
  dayOfDate,
  eventsBetween,
  monthDays,
  moonPhase,
  moonTurn,
  timeParts,
  weekdayOf,
  yearText,
  type Calendar,
  type CalendarEvent,
} from '@vtt/shared';
import { longDate, moonIcon, moonLabel } from '../lib/calendar';
import { send } from '../lib/socket';
import { useGame } from '../lib/store';
import { t } from '../i18n';
import { CalendarEditor, CalendarPresets } from './CalendarEditor';
import { FormattedText } from './FormattedText';
import { TextRefContext } from './TextRef';
import { Icon } from './Icon';
import { Modal, confirmDelete } from './ui';

/** Spalten im Monatsblatt, wenn der Kalender keine Wochen kennt. */
const COLUMNS_WITHOUT_WEEKS = 7;

interface MonthAt {
  year: number;
  month: number;
}

function EventForm({
  day,
  event,
  onDone,
}: {
  day: number;
  event: CalendarEvent | null;
  onDone: () => void;
}) {
  const [title, setTitle] = useState(event?.title ?? '');
  const [text, setText] = useState(event?.text ?? '');
  const [yearly, setYearly] = useState(event?.yearly ?? false);
  const [shown, setShown] = useState(event?.shown ?? false);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    send({
      type: 'calendar.saveEvent',
      ...(event && { id: event.id }),
      // Ein jährlicher Eintrag behält seinen ersten Tag, auch wenn er später geöffnet wurde.
      event: { day: event?.day ?? day, title: title.trim(), text: text.trim(), yearly, shown },
    });
    onDone();
  };
  return (
    <form className="cal-event-form" onSubmit={submit}>
      <label>
        {t('calEventTitle')}
        <input
          autoFocus
          required
          maxLength={CALENDAR_EVENT_TITLE_MAX}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
      </label>
      <label>
        {t('calEventText')}
        <textarea
          rows={3}
          maxLength={CALENDAR_EVENT_TEXT_MAX}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
      </label>
      <label className="check">
        <input type="checkbox" checked={yearly} onChange={(e) => setYearly(e.target.checked)} />{' '}
        {t('calEventYearly')}
      </label>
      <label className="check">
        <input type="checkbox" checked={shown} onChange={(e) => setShown(e.target.checked)} />{' '}
        {t('calEventShown')}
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

function EventItem({
  event,
  isGm,
  onEdit,
}: {
  event: CalendarEvent;
  isGm: boolean;
  onEdit: () => void;
}) {
  const scope = useContext(TextRefContext);
  const timeShown = useGame((s) => s.time?.shown === true);
  return (
    <li data-testid="cal-event">
      <div className="row">
        <strong>{event.title}</strong>
        {event.yearly && <span className="muted small">{t('calYearlyBadge')}</span>}
        {isGm && !event.shown && <span className="clock-badge">{t('clockHiddenBadge')}</span>}
        <span className="grow" />
        {isGm && (
          <>
            <button
              type="button"
              className="icon"
              title={t('edit')}
              aria-label={`${t('edit')}: ${event.title}`}
              onClick={onEdit}
            >
              ✎
            </button>
            <button
              type="button"
              className="icon"
              title={t('delete')}
              aria-label={`${t('delete')}: ${event.title}`}
              onClick={() =>
                confirmDelete(event.title) && send({ type: 'calendar.deleteEvent', id: event.id })
              }
            >
              <Icon name="trash" />
            </button>
          </>
        )}
      </div>
      {event.text && (
        <TextRefContext value={{ ...scope, secret: !event.shown || !timeShown }}>
          <FormattedText text={event.text} />
        </TextRefContext>
      )}
    </li>
  );
}

function DayButton({
  calendar,
  day,
  number,
  events,
  today,
  selected,
  onSelect,
}: {
  calendar: Calendar;
  day: number;
  number: number;
  events: CalendarEvent[];
  today: boolean;
  selected: boolean;
  onSelect: () => void;
}) {
  const turns = calendar.moons.flatMap((moon) => {
    const phase = moonTurn(moon, day);
    return phase === null ? [] : [{ moon, phase }];
  });
  const label = [
    longDate(calendar, day),
    ...(today ? [t('calToday')] : []),
    ...turns.map(({ moon, phase }) => moonLabel(moon, phase)),
    ...events.map((e) => e.title),
  ].join(', ');
  return (
    <button
      type="button"
      className={`cal-day${today ? ' today' : ''}`}
      aria-label={label}
      aria-pressed={selected}
      aria-current={today ? 'date' : undefined}
      title={label}
      onClick={onSelect}
    >
      <span>{number}</span>
      <span className="cal-moons">{turns.map(({ phase }) => moonIcon(phase)).join('')}</span>
      {events.length > 0 && (
        <span className={`cal-dot${events.some((e) => e.shown) ? '' : ' secret'}`} />
      )}
    </button>
  );
}

function MonthGrid({
  calendar,
  events,
  at,
  today,
  selected,
  onSelect,
}: {
  calendar: Calendar;
  events: CalendarEvent[];
  at: MonthAt;
  today: number;
  selected: number;
  onSelect: (day: number) => void;
}) {
  const first = dayOfDate(calendar, { ...at, day: 1 }) ?? 1;
  const count = monthDays(calendar, at.year, at.month);
  const byDay = eventsBetween(calendar, events, Math.max(1, first), first + count - 1);
  const columns = calendar.weekdays.length || COLUMNS_WITHOUT_WEEKS;
  return (
    <div
      className="cal-grid"
      style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
      data-testid="cal-grid"
    >
      {calendar.weekdays.map((w, i) => (
        <abbr key={`w${i}`} title={w} aria-hidden="true">
          {Array.from(w).slice(0, 2).join('')}
        </abbr>
      ))}
      {Array.from({ length: weekdayOf(calendar, first) }, (_, i) => (
        <span key={`leer${i}`} />
      ))}
      {Array.from({ length: count }, (_, i) => {
        const day = first + i;
        // Vor Spieltag 1 beginnt die Spielzeit nicht.
        if (day < 1 || day > MAX_GAME_DAY)
          return (
            <span key={day} className="cal-day off">
              {i + 1}
            </span>
          );
        return (
          <DayButton
            key={day}
            calendar={calendar}
            day={day}
            number={i + 1}
            events={byDay.get(day) ?? []}
            today={day === today}
            selected={day === selected}
            onSelect={() => onSelect(day)}
          />
        );
      })}
    </div>
  );
}

function DayDetails({
  calendar,
  events,
  day,
  seconds,
  isGm,
}: {
  calendar: Calendar;
  events: CalendarEvent[];
  day: number;
  seconds: number;
  isGm: boolean;
}) {
  const [editing, setEditing] = useState<CalendarEvent | 'new' | null>(null);
  const list = eventsBetween(calendar, events, day, day).get(day) ?? [];
  const today = timeParts(seconds).day;
  return (
    <section className="cal-details" aria-label={longDate(calendar, day)}>
      <h3>{longDate(calendar, day)}</h3>
      <p className="muted small">
        {[
          t('calGameDay', { day }),
          ...calendar.moons.map((m) => {
            const phase = moonPhase(m, day);
            return `${moonIcon(phase)} ${moonLabel(m, phase)}`;
          }),
        ].join(' · ')}
      </p>
      {editing ? (
        <EventForm
          day={day}
          event={editing === 'new' ? null : editing}
          onDone={() => setEditing(null)}
        />
      ) : (
        <>
          {list.length === 0 && <p className="muted">{t('calNoEvents')}</p>}
          <ul className="cal-events">
            {list.map((e) => (
              <EventItem key={e.id} event={e} isGm={isGm} onEdit={() => setEditing(e)} />
            ))}
          </ul>
          {isGm && (
            <div className="row wrap">
              <button type="button" className="small" onClick={() => setEditing('new')}>
                {t('calEventAdd')}
              </button>
              {day !== today && (
                <button
                  type="button"
                  className="secondary small"
                  title={t('calGoHint')}
                  onClick={() =>
                    send({ type: 'time.set', seconds: (day - 1) * DAY + (seconds % DAY) })
                  }
                >
                  {t('calGo')}
                </button>
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
}

function CalendarView({
  calendar,
  events,
  seconds,
  isGm,
}: {
  calendar: Calendar;
  events: CalendarEvent[];
  seconds: number;
  isGm: boolean;
}) {
  const today = timeParts(seconds).day;
  const [selected, setSelected] = useState(today);
  const [at, setAt] = useState<MonthAt>(() => dateOfDay(calendar, today));
  const count = calendar.months.length;
  const step = (by: number) => {
    const n = at.year * count + at.month + by;
    setAt({ year: Math.floor(n / count), month: n % count });
  };
  const { start } = calendar;
  const isFirst = at.year === start.year && at.month === start.month;
  const lastDay = dayOfDate(calendar, { ...at, day: monthDays(calendar, at.year, at.month) });
  return (
    <div className="cal-view">
      <div>
        <div className="row cal-nav">
          <button
            type="button"
            className="icon"
            aria-label={t('calPrev')}
            title={t('calPrev')}
            disabled={isFirst}
            onClick={() => step(-1)}
          >
            ‹
          </button>
          <strong aria-live="polite">
            {calendar.months[at.month]?.name} {yearText(calendar, at.year)}
          </strong>
          <button
            type="button"
            className="icon"
            aria-label={t('calNext')}
            title={t('calNext')}
            disabled={lastDay === null || lastDay >= MAX_GAME_DAY}
            onClick={() => step(1)}
          >
            ›
          </button>
          <button
            type="button"
            className="secondary small"
            onClick={() => {
              setSelected(today);
              setAt(dateOfDay(calendar, today));
            }}
          >
            {t('calToday')}
          </button>
        </div>
        <MonthGrid
          calendar={calendar}
          events={events}
          at={at}
          today={today}
          selected={selected}
          onSelect={setSelected}
        />
      </div>
      <DayDetails
        key={selected}
        calendar={calendar}
        events={events}
        day={selected}
        seconds={seconds}
        isGm={isGm}
      />
    </div>
  );
}

/** Kalender der Spielwelt als Fenster: Monatsblatt mit Monden und Einträgen, SL richtet ihn ein. */
export function CalendarDialog({ onClose }: { onClose: () => void }) {
  const data = useGame((s) => s.calendar);
  const time = useGame((s) => s.time);
  const isGm = useGame((s) => s.me?.role === 'gm');
  const [draft, setDraft] = useState<Calendar | null>(null);
  if (!data || !time) return null;
  const { calendar, events } = data;
  const body = () => {
    if (isGm && draft)
      return (
        <CalendarEditor
          initial={draft}
          existing={calendar !== null}
          onDone={() => setDraft(null)}
        />
      );
    if (!calendar) return isGm ? <CalendarPresets onPick={setDraft} /> : null;
    return (
      <>
        <CalendarView
          // Neuer Aufbau (Monate, Start): Blatt frisch beim heutigen Tag öffnen.
          key={JSON.stringify([calendar.months, calendar.start])}
          calendar={calendar}
          events={events}
          seconds={time.seconds}
          isGm={isGm}
        />
        {isGm && (
          <div className="row wrap cal-footer">
            <button type="button" className="secondary small" onClick={() => setDraft(calendar)}>
              {t('calEdit')}
            </button>
            {!time.shown && <span className="hint">{t('calHiddenHint')}</span>}
          </div>
        )}
      </>
    );
  };
  return createPortal(
    <Modal title={t('calendar')} onClose={onClose}>
      <TextRefContext value={{ onFollow: onClose }}>{body()}</TextRefContext>
    </Modal>,
    document.body,
  );
}
