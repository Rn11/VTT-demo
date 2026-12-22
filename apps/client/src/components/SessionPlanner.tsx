import { useState, type FormEvent } from 'react';
import {
  SESSION_ANSWERS,
  SESSION_REPEAT_WEEKS,
  sessionIcs,
  sessionOver,
  upcomingSession,
  type Session,
  type SessionRepeatWeeks,
} from '@vtt/shared';
import { send } from '../lib/socket';
import { watching } from '../lib/rights';
import { useGame } from '../lib/store';
import { downloadText, safeFileName } from '../lib/logExport';
import { fromLocalInput, suggestStart, toLocalInput } from '../lib/schedule';
import { t, type TextKey } from '../i18n';
import { ANSWER_ICON, ANSWER_TEXT, whenText } from './sessionText';
import { SessionDetailsFields, useSessionDetails } from './SessionDetailsFields';
import { SessionPollPanel } from './SessionPollPanel';
import { Section } from './ui';

/** Terminplanung (#102, #131): nächste Sitzung oder Serie, Zu-/Absagen, Kalenderdatei, Abstimmung. */

/** Zeitzone des Geräts; die Serie behält damit ihre Uhrzeit über die Zeitumstellung. */
const deviceZone = (): string => Intl.DateTimeFormat().resolvedOptions().timeZone;

const REPEAT_TEXT: Record<SessionRepeatWeeks, TextKey> = {
  1: 'sessionRepeat1',
  2: 'sessionRepeat2',
};

function SessionForm({ current, onDone }: { current: Session | null; onDone: () => void }) {
  const [start, setStart] = useState(() => toLocalInput(current?.at ?? suggestStart(Date.now())));
  const [weeks, setWeeks] = useState<SessionRepeatWeeks | null>(current?.repeat?.weeks ?? null);
  const [once, setOnce] = useState(true);
  const details = useSessionDetails(current);
  // Unveränderte Eingabe behält den genauen Zeitpunkt, sonst gälte der Termin als verschoben.
  const at = current && start === toLocalInput(current.at) ? current.at : fromLocalInput(start);
  const moved = current !== null && at !== current.at;
  const mayMoveOnce = moved && current.repeat !== null && weeks === current.repeat.weeks;
  const valid = at !== null && details.value !== null;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (at === null || !details.value) return;
    send({
      type: 'schedule.set',
      session: { ...details.value, at, repeat: weeks && { weeks, tz: deviceZone() } },
      once: mayMoveOnce && once,
    });
    onDone();
  };
  return (
    <form className="session-form" onSubmit={submit}>
      <label>
        {t('sessionStart')}
        <input
          type="datetime-local"
          required
          // Laufende Sitzung bleibt änderbar: ihr Beginn liegt schon zurück.
          min={toLocalInput(Math.min(Date.now(), current?.at ?? Infinity))}
          value={start}
          onChange={(e) => setStart(e.target.value)}
        />
      </label>
      <label>
        {t('sessionRepeat')}
        <select
          value={weeks ?? ''}
          onChange={(e) =>
            setWeeks(SESSION_REPEAT_WEEKS.find((w) => String(w) === e.target.value) ?? null)
          }
        >
          <option value="">{t('sessionRepeatNone')}</option>
          {SESSION_REPEAT_WEEKS.map((w) => (
            <option key={w} value={w}>
              {t(REPEAT_TEXT[w])}
            </option>
          ))}
        </select>
      </label>
      {mayMoveOnce && (
        <label className="check">
          <input type="checkbox" checked={once} onChange={(e) => setOnce(e.target.checked)} />
          {t('sessionOnce')}
        </label>
      )}
      <SessionDetailsFields form={details} />
      {moved && <p className="hint">{t('sessionResetHint')}</p>}
      <div className="row wrap">
        <button type="submit" className="small" disabled={!valid}>
          {t('sessionSave')}
        </button>
        <button type="button" className="secondary small" onClick={onDone}>
          {t('sessionCancelEdit')}
        </button>
      </div>
    </form>
  );
}

function AnswerButtons({ s, playerId }: { s: Session; playerId: string }) {
  const mine = s.answers[playerId];
  return (
    <div className="row wrap" role="group" aria-label={t('sessionAnswerLabel')}>
      <span className="small">{t('sessionAnswerLabel')}</span>
      {SESSION_ANSWERS.map((a) => (
        <button
          key={a}
          type="button"
          className={`small${mine === a ? '' : ' secondary'}`}
          aria-pressed={mine === a}
          onClick={() => send({ type: 'schedule.answer', at: s.at, answer: a })}
        >
          {t(ANSWER_TEXT[a])}
        </button>
      ))}
    </div>
  );
}

function Answers({ s }: { s: Session }) {
  // Zuschauer können nicht antworten und zählen nicht mit.
  const players = Object.values(useGame((g) => g.players)).filter((p) => !p.spectator);
  if (players.length === 0) return null;
  const yes = players.filter((p) => s.answers[p.id] === 'yes').length;
  return (
    <>
      <p className="small session-count">{t('sessionCount', { yes, all: players.length })}</p>
      <ul className="session-answers" aria-label={t('sessionAnswers')}>
        {players.map((p) => {
          const a = s.answers[p.id];
          return (
            <li key={p.id} className={`chip ${a ?? 'open'}`} data-testid="session-answer">
              <span aria-hidden="true">{a ? ANSWER_ICON[a] : '…'}</span> {p.name}:{' '}
              {t(a ? ANSWER_TEXT[a] : 'sessionOpen')}
            </li>
          );
        })}
      </ul>
    </>
  );
}

function SessionView({ s, over }: { s: Session; over: boolean }) {
  const me = useGame((g) => g.me);
  const adventure = useGame((g) => g.adventure?.name ?? '');
  const save = () => {
    const summary = s.title || t('sessionIcsName', { name: adventure });
    downloadText(
      `${safeFileName(summary, 'termin')}.ics`,
      sessionIcs(s, summary, Date.now()),
      'text/calendar',
    );
  };
  return (
    <div className="session-card" data-testid="session">
      {s.title && <strong>{s.title}</strong>}
      <p className="session-when">
        <time dateTime={new Date(s.at).toISOString()}>{whenText(s.at)}</time>{' '}
        <span className="muted small nowrap">
          ({(s.minutes / 60).toLocaleString(t('timeLocale'), { maximumFractionDigits: 2 })} h)
        </span>
        {over && <span className="badge">{t('sessionOver')}</span>}{' '}
        {s.repeat && <span className="tag">{t(REPEAT_TEXT[s.repeat.weeks])}</span>}
      </p>
      {s.note && <p className="small session-note">{s.note}</p>}
      {!over && me?.role === 'player' && me.playerId && !watching(me) && (
        <AnswerButtons s={s} playerId={me.playerId} />
      )}
      <Answers s={s} />
      {!over && (
        <div className="row">
          <button type="button" className="secondary small" onClick={save}>
            {t('sessionIcs')}
          </button>
        </div>
      )}
    </div>
  );
}

export function SessionPlanner() {
  const stored = useGame((g) => g.schedule);
  const isGm = useGame((g) => g.me?.role === 'gm');
  const [editing, setEditing] = useState(false);
  const now = Date.now();
  const s = upcomingSession(stored, now);
  const over = s !== null && sessionOver(s, now);
  const clear = () =>
    (over || window.confirm(t(s?.repeat ? 'sessionClearSeriesConfirm' : 'sessionClearConfirm'))) &&
    send({ type: 'schedule.clear' });
  const clearText = over ? 'sessionRemove' : s?.repeat ? 'sessionClearSeries' : 'sessionClear';
  return (
    <Section title={t('sessionTitle')}>
      {s ? (
        <SessionView s={s} over={over} />
      ) : (
        !editing && <p className="muted small">{t('sessionNone')}</p>
      )}
      {isGm && editing && (
        <SessionForm
          // Verschiebt sich der Termin währenddessen, beginnt das Formular mit dem neuen Stand.
          key={s ? `${s.id}@${s.at}` : ''}
          current={over ? null : s}
          onDone={() => setEditing(false)}
        />
      )}
      {isGm && !editing && (
        <div className="row wrap">
          <button type="button" className="small" onClick={() => setEditing(true)}>
            {t(s && !over ? 'sessionEdit' : 'sessionPlan')}
          </button>
          {s?.repeat && !over && (
            <button
              type="button"
              className="secondary small"
              onClick={() =>
                window.confirm(t('sessionSkipConfirm')) && send({ type: 'schedule.skip', at: s.at })
              }
            >
              {t('sessionSkip')}
            </button>
          )}
          {s && (
            <button type="button" className="secondary small danger" onClick={clear}>
              {t(clearText)}
            </button>
          )}
        </div>
      )}
      <SessionPollPanel planned={over ? null : s} />
    </Section>
  );
}
