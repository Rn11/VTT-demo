import { useState, type FormEvent } from 'react';
import {
  POLL_OPTIONS_MAX,
  POLL_OPTIONS_MIN,
  SESSION_ANSWERS,
  bestPollOption,
  type PollOption,
  type Session,
  type SessionPoll,
} from '@vtt/shared';
import { send } from '../lib/socket';
import { watching } from '../lib/rights';
import { useGame } from '../lib/store';
import { fromLocalInput, nextDayInput, suggestStart, toLocalInput } from '../lib/schedule';
import { t } from '../i18n';
import { SessionDetailsFields, useSessionDetails } from './SessionDetailsFields';
import { ANSWER_ICON, ANSWER_TEXT, whenText } from './sessionText';

/** Terminabstimmung (#131): SL schlägt bis zu fünf Zeitpunkte vor, Spieler stimmen ab. */

interface Row {
  /** Fester React-Schlüssel, Zeilen lassen sich entfernen. */
  key: number;
  value: string;
}

function initialRows(poll: SessionPoll | null): Row[] {
  const first = toLocalInput(suggestStart(Date.now()));
  const values = poll?.options.map((o) => toLocalInput(o.at)) ?? [first, nextDayInput(first)];
  return values.map((value, key) => ({ key, value }));
}

function PollForm({
  current,
  planned,
  onDone,
}: {
  current: SessionPoll | null;
  planned: Session | null;
  onDone: () => void;
}) {
  const [rows, setRows] = useState(() => initialRows(current));
  // Der übernommene Vorschlag ersetzt den Termin: dessen Dauer, Titel und Hinweis vorschlagen.
  const details = useSessionDetails(current ?? planned);
  // Unveränderte Zeilen behalten den genauen Zeitpunkt und damit ihre Stimmen.
  const times = rows.map(
    (r) =>
      current?.options.find((o) => toLocalInput(o.at) === r.value)?.at ?? fromLocalInput(r.value),
  );
  const options = times.filter((at) => at !== null);
  const duplicate = new Set(options).size < options.length;
  const now = Date.now();
  const past = options.some((at) => at <= now && !current?.options.some((o) => o.at === at));
  const valid = options.length === rows.length && !duplicate && !past && details.value !== null;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!valid || !details.value) return;
    send({ type: 'schedule.poll.set', poll: { ...details.value, options } });
    onDone();
  };
  const add = () =>
    setRows((all) => [
      ...all,
      {
        key: Math.max(...all.map((r) => r.key)) + 1,
        value: nextDayInput(all.at(-1)?.value ?? ''),
      },
    ]);
  return (
    <form className="session-form" onSubmit={submit}>
      {rows.map((r, i) => (
        <div key={r.key} className="row session-poll-row">
          <label>
            {t('sessionPollOption', { n: i + 1 })}
            <input
              type="datetime-local"
              required
              value={r.value}
              onChange={(e) =>
                setRows((all) =>
                  all.map((x) => (x.key === r.key ? { ...x, value: e.target.value } : x)),
                )
              }
            />
          </label>
          {rows.length > POLL_OPTIONS_MIN && (
            <button
              type="button"
              className="secondary small"
              aria-label={t('sessionPollRemove', { n: i + 1 })}
              onClick={() => setRows((all) => all.filter((x) => x.key !== r.key))}
            >
              ✕
            </button>
          )}
        </div>
      ))}
      {rows.length < POLL_OPTIONS_MAX && (
        <div className="row">
          <button type="button" className="secondary small" onClick={add}>
            {t('sessionPollAdd')}
          </button>
        </div>
      )}
      {past && <p className="hint">{t('sessionPollPast')}</p>}
      {duplicate && <p className="hint">{t('sessionPollDuplicate')}</p>}
      <SessionDetailsFields form={details} />
      <div className="row wrap">
        <button type="submit" className="small" disabled={!valid}>
          {t('sessionPollSave')}
        </button>
        <button type="button" className="secondary small" onClick={onDone}>
          {t('sessionCancelEdit')}
        </button>
      </div>
    </form>
  );
}

function VoteButtons({ o, playerId }: { o: PollOption; playerId: string }) {
  const mine = o.answers[playerId];
  return (
    <div
      className="row wrap"
      role="group"
      aria-label={t('sessionPollVoteLabel', { date: whenText(o.at) })}
    >
      {SESSION_ANSWERS.map((a) => (
        <button
          key={a}
          type="button"
          className={`small${mine === a ? '' : ' secondary'}`}
          aria-pressed={mine === a}
          onClick={() => send({ type: 'schedule.poll.vote', at: o.at, answer: a })}
        >
          {t(ANSWER_TEXT[a])}
        </button>
      ))}
    </div>
  );
}

function PollView({ poll, replaces }: { poll: SessionPoll; replaces: boolean }) {
  const me = useGame((g) => g.me);
  const players = Object.values(useGame((g) => g.players)).filter((p) => !p.spectator);
  const now = Date.now();
  const best = bestPollOption(
    poll,
    players.map((p) => p.id),
    now,
  );
  const pick = (at: number) =>
    (!replaces || window.confirm(t('sessionPollPickConfirm'))) &&
    send({ type: 'schedule.poll.pick', at });
  return (
    <div className="session-card" data-testid="session-poll">
      {poll.title && <strong>{poll.title}</strong>}
      {poll.note && <p className="small session-note">{poll.note}</p>}
      <ul className="session-poll">
        {poll.options.map((o) => {
          const past = o.at <= now;
          const yes = players.filter((p) => o.answers[p.id] === 'yes').length;
          return (
            <li key={o.at} data-testid="session-poll-option">
              <p>
                <time dateTime={new Date(o.at).toISOString()}>{whenText(o.at)}</time>{' '}
                {past && <span className="badge">{t('sessionOver')}</span>}
                {best?.at === o.at && <span className="tag">{t('sessionPollBest')}</span>}
              </p>
              {players.length > 0 && (
                <>
                  <p className="small">{t('sessionCount', { yes, all: players.length })}</p>
                  <ul className="session-answers" aria-label={t('sessionAnswers')}>
                    {players.map((p) => {
                      const a = o.answers[p.id];
                      return (
                        <li key={p.id} className={`chip ${a ?? 'open'}`}>
                          <span aria-hidden="true">{a ? ANSWER_ICON[a] : '…'}</span> {p.name}
                          <span className="sr-only">: {t(a ? ANSWER_TEXT[a] : 'sessionOpen')}</span>
                        </li>
                      );
                    })}
                  </ul>
                </>
              )}
              {!past && me?.role === 'player' && me.playerId && !watching(me) && (
                <VoteButtons o={o} playerId={me.playerId} />
              )}
              {!past && me?.role === 'gm' && (
                <div className="row">
                  <button
                    type="button"
                    className={`small${best?.at === o.at ? '' : ' secondary'}`}
                    onClick={() => pick(o.at)}
                  >
                    {t('sessionPollPick')}
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** `planned`: anstehender Termin, den ein übernommener Vorschlag ersetzt. */
export function SessionPollPanel({ planned }: { planned: Session | null }) {
  const poll = useGame((g) => g.sessionPoll);
  const isGm = useGame((g) => g.me?.role === 'gm');
  const [editing, setEditing] = useState(false);
  if (!poll && !isGm) return null;
  return (
    <div className="session-poll-panel">
      {(poll || editing) && <h4>{t('sessionPollTitle')}</h4>}
      {isGm && editing ? (
        <PollForm current={poll} planned={planned} onDone={() => setEditing(false)} />
      ) : (
        poll && <PollView poll={poll} replaces={planned !== null} />
      )}
      {isGm && !editing && (
        <div className="row wrap">
          <button type="button" className="secondary small" onClick={() => setEditing(true)}>
            {t(poll ? 'sessionPollEdit' : 'sessionPollStart')}
          </button>
          {poll && (
            <button
              type="button"
              className="secondary small danger"
              onClick={() =>
                window.confirm(t('sessionPollClearConfirm')) &&
                send({ type: 'schedule.poll.clear' })
              }
            >
              {t('sessionPollClear')}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
