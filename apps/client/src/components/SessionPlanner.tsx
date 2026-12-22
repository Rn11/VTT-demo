import { useState, type FormEvent } from 'react';
import {
  SESSION_ANSWERS,
  SESSION_MINUTES_DEFAULT,
  SESSION_MINUTES_MAX,
  SESSION_MINUTES_MIN,
  SESSION_NOTE_MAX,
  SESSION_TITLE_MAX,
  sessionIcs,
  sessionOver,
  type Session,
  type SessionAnswer,
} from '@vtt/shared';
import { send } from '../lib/socket';
import { watching } from '../lib/rights';
import { useGame } from '../lib/store';
import { downloadText, safeFileName } from '../lib/logExport';
import { fromLocalInput, suggestStart, toLocalInput } from '../lib/schedule';
import { t, type TextKey } from '../i18n';
import { Section } from './ui';

/** Terminplanung (#102): nächste Sitzung, Zu-/Absagen, Kalenderdatei. */

const ANSWER_TEXT: Record<SessionAnswer, TextKey> = {
  yes: 'sessionYes',
  maybe: 'sessionMaybe',
  no: 'sessionNo',
};
const ANSWER_ICON: Record<SessionAnswer, string> = { yes: '✓', maybe: '?', no: '✗' };

function whenText(at: number): string {
  return new Date(at).toLocaleString(t('timeLocale'), {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function SessionForm({ current, onDone }: { current: Session | null; onDone: () => void }) {
  const [start, setStart] = useState(() => toLocalInput(current?.at ?? suggestStart(Date.now())));
  const [hours, setHours] = useState(String((current?.minutes ?? SESSION_MINUTES_DEFAULT) / 60));
  const [title, setTitle] = useState(current?.title ?? '');
  const [note, setNote] = useState(current?.note ?? '');
  // Unveränderte Eingabe behält den genauen Zeitpunkt, sonst gälte der Termin als verschoben.
  const at = current && start === toLocalInput(current.at) ? current.at : fromLocalInput(start);
  const minutes = Math.round(Number(hours) * 60);
  const valid = at !== null && minutes >= SESSION_MINUTES_MIN && minutes <= SESSION_MINUTES_MAX;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (at === null || !valid) return;
    send({
      type: 'schedule.set',
      session: { at, minutes, title: title.trim(), note: note.trim() },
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
        {t('sessionHours')}
        <input
          type="number"
          required
          min={SESSION_MINUTES_MIN / 60}
          max={SESSION_MINUTES_MAX / 60}
          step={0.25}
          value={hours}
          onChange={(e) => setHours(e.target.value)}
        />
      </label>
      <label>
        {t('sessionName')}
        <input
          maxLength={SESSION_TITLE_MAX}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
      </label>
      <label>
        {t('sessionNote')}
        <textarea
          rows={2}
          maxLength={SESSION_NOTE_MAX}
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
      </label>
      {current && at !== current.at && <p className="hint">{t('sessionResetHint')}</p>}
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
        <span className="muted small">
          ({(s.minutes / 60).toLocaleString(t('timeLocale'), { maximumFractionDigits: 2 })} h)
        </span>
        {over && <span className="badge">{t('sessionOver')}</span>}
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
  const s = useGame((g) => g.schedule);
  const isGm = useGame((g) => g.me?.role === 'gm');
  const [editing, setEditing] = useState(false);
  const over = s !== null && sessionOver(s, Date.now());
  const clear = () =>
    (over || window.confirm(t('sessionClearConfirm'))) && send({ type: 'schedule.clear' });
  return (
    <Section title={t('sessionTitle')}>
      {s ? (
        <SessionView s={s} over={over} />
      ) : (
        !editing && <p className="muted small">{t('sessionNone')}</p>
      )}
      {isGm && editing && (
        <SessionForm current={over ? null : s} onDone={() => setEditing(false)} />
      )}
      {isGm && !editing && (
        <div className="row wrap">
          <button type="button" className="small" onClick={() => setEditing(true)}>
            {t(s && !over ? 'sessionEdit' : 'sessionPlan')}
          </button>
          {s && (
            <button type="button" className="secondary small danger" onClick={clear}>
              {t(over ? 'sessionRemove' : 'sessionClear')}
            </button>
          )}
        </div>
      )}
    </Section>
  );
}
