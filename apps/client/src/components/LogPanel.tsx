import { useEffect, useRef, useState, type FormEvent } from 'react';
import { applyAdvantage, type Advantage, type Message, type RolledTerm } from '@vtt/shared';
import { naturalD20, percentileOutcome, type SuccessLevel } from '@vtt/shared/dice';
import { send } from '../lib/socket';
import { setSpeaker, speakerOptions, useSpeaker } from '../lib/speaker';
import { shownSceneId, useGame } from '../lib/store';
import { describeDice, diceExpr, t, type TextKey } from '../i18n';
import { DieIcon, RolledDie } from './DieIcon';
import { Dice3DToggle } from './Dice3D';

const QUICK = [4, 6, 8, 10, 12, 20, 100];

const ADVANTAGE: { mode: Advantage; key: TextKey }[] = [
  { mode: 'normal', key: 'advNormal' },
  { mode: 'advantage', key: 'advAdvantage' },
  { mode: 'disadvantage', key: 'advDisadvantage' },
];

/** Denselben Wurf noch einmal: gleicher Ausdruck, gleiche Bezeichnung, gleiche Sichtbarkeit. */
function reroll(m: Message): void {
  const s = useGame.getState();
  const me = s.me;
  const char = speakerOptions(s.characters, s.tokens, shownSceneId(s), me?.role, me?.playerId).find(
    (c) => c.name === m.characterName,
  );
  send({
    type: 'dice.roll',
    expression: m.roll!.expression,
    label: m.text || undefined,
    hidden: m.hidden,
    as: char?.id ?? null,
    ...(m.target !== null ? { target: m.target } : {}),
  });
}

const OUTCOME: Record<SuccessLevel, { key: TextKey; cls: string }> = {
  extreme: { key: 'outcomeExtreme', cls: 'success' },
  hard: { key: 'outcomeHard', cls: 'success' },
  regular: { key: 'outcomeRegular', cls: 'success' },
  failure: { key: 'outcomeFailure', cls: 'failure' },
  fumble: { key: 'outcomeFumble', cls: 'failure' },
};

/** Ein Teil der Rechnung: Würfel mit Augen oder eine feste Zahl. */
function Term({ term, first }: { term: RolledTerm; first: boolean }) {
  const sign = term.sign === -1 ? '−' : first ? '' : '+';
  if (term.type === 'number') {
    return (
      <span className="term">
        {sign && <span className="op">{sign}</span>}
        <span className="num">{term.value}</span>
      </span>
    );
  }
  return (
    <span className="term" title={describeDice(term)}>
      {sign && <span className="op">{sign}</span>}
      {term.rolls.map((d, i) => (
        <RolledDie key={i} sides={term.sides} value={d.value} kept={d.kept} />
      ))}
    </span>
  );
}

function RollBody({ m }: { m: Message }) {
  const r = m.roll!;
  const dice = r.terms.filter((x): x is Extract<RolledTerm, { type: 'dice' }> => x.type === 'dice');
  const keepNote = dice.filter((d) => d.keep).map(describeDice);
  const nat = naturalD20(r);
  const outcome = m.target !== null ? percentileOutcome(r.total, m.target) : null;
  const simple = r.terms.length === 1 && dice.length === 1 && dice[0]!.count === 1;

  return (
    <div className="roll">
      <div className="roll-what">
        {t('rolls')} <strong>{m.text || diceExpr(r.expression)}</strong>
        {m.text && <span className="expr"> · {diceExpr(r.expression)}</span>}
      </div>
      {keepNote.length > 0 && <div className="roll-note">{keepNote.join(' · ')}</div>}
      <div className="roll-line">
        {!simple && (
          <span className="roll-terms">
            {r.terms.map((term, i) => (
              <Term key={i} term={term} first={i === 0} />
            ))}
            <span className="op">=</span>
          </span>
        )}
        {simple && <DieIcon sides={dice[0]!.sides} size={22} />}
        <span className="roll-total" data-testid="roll-total" title={t('total')}>
          {r.total}
        </span>
      </div>
      {(outcome || nat) && (
        <div className="roll-outcome">
          {outcome && (
            <>
              <span className="muted">{t('against', { target: m.target! })}</span>{' '}
              <span className={`outcome ${OUTCOME[outcome].cls}`} data-testid="roll-outcome">
                {t(OUTCOME[outcome].key)}
              </span>
            </>
          )}
          {nat === 20 && <span className="outcome success">{t('nat20')}</span>}
          {nat === 1 && <span className="outcome failure">{t('nat1')}</span>}
        </div>
      )}
    </div>
  );
}

function MessageItem({ m, color }: { m: Message; color: string | undefined }) {
  const time = new Date(m.createdAt).toLocaleTimeString(t('timeLocale'), {
    hour: '2-digit',
    minute: '2-digit',
  });
  const author = m.authorId === 'gm' ? t('asGm') : m.authorName;
  const mine = useGame((s) =>
    s.me?.role === 'gm' ? m.authorId === 'gm' : m.authorId === s.me?.playerId,
  );
  return (
    <li className={`msg msg-${m.kind}${m.hidden ? ' msg-hidden' : ''}`} data-testid="log-entry">
      <div className="msg-head">
        <span className="speaker" data-testid="log-speaker">
          {m.characterName ? (
            <>
              <strong className="char-name">{m.characterName}</strong>{' '}
              <span className="player-name" style={{ color }}>
                ({author})
              </span>
            </>
          ) : (
            <strong style={{ color }}>{author}</strong>
          )}
        </span>
        <time>{time}</time>
        {mine && m.kind === 'roll' && m.roll && (
          <button
            type="button"
            className="icon reroll"
            title={t('reroll')}
            aria-label={t('reroll')}
            onClick={() => reroll(m)}
          >
            ↻
          </button>
        )}
      </div>
      {m.kind === 'roll' && m.roll ? <RollBody m={m} /> : <div className="msg-text">{m.text}</div>}
      {m.hidden && <div className="hidden-note">🔒 {t('hiddenRollInfo')}</div>}
    </li>
  );
}

function SpeakerSelect() {
  const adventureId = useGame((s) => s.adventure?.id);
  const characters = useGame((s) => s.characters);
  const tokens = useGame((s) => s.tokens);
  const sceneId = useGame(shownSceneId);
  const me = useGame((s) => s.me);
  const current = useSpeaker();
  const options = speakerOptions(characters, tokens, sceneId, me?.role, me?.playerId);
  const chars = options.filter((o) => o.kind === 'character');
  const figures = options.filter((o) => o.kind === 'token');
  if (!adventureId || !me) return null;
  return (
    <label className="inline speaker-select">
      {t('speakingAs')}
      <select
        aria-label={t('speakingAs')}
        value={current ?? ''}
        onChange={(e) => setSpeaker(adventureId, e.target.value || null)}
      >
        <option value="">{me.role === 'gm' ? t('asGm') : t('asMyself', { name: me.name })}</option>
        {chars.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
        {figures.length > 0 && (
          <optgroup label={t('speakerFigures')}>
            {figures.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </optgroup>
        )}
      </select>
    </label>
  );
}

export function LogPanel() {
  const messages = useGame((s) => s.messages);
  const players = useGame((s) => s.players);
  const speaker = useSpeaker();
  const [expr, setExpr] = useState('');
  const [label, setLabel] = useState('');
  const [hidden, setHidden] = useState(false);
  const [advantage, setAdvantage] = useState<Advantage>('normal');
  const quickRolls = useGame((s) => (speaker ? s.characters[speaker]?.quickRolls : undefined));
  const [chat, setChat] = useState('');
  const list = useRef<HTMLOListElement>(null);

  useEffect(() => {
    const el = list.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages.length]);

  const roll = (expression: string, fixedLabel?: string) => {
    if (!expression.trim()) return;
    send({
      type: 'dice.roll',
      expression: applyAdvantage(expression, advantage),
      label: fixedLabel ?? (label.trim() || undefined),
      hidden,
      as: speaker,
    });
    setLabel('');
    setAdvantage('normal');
  };

  const onRoll = (e: FormEvent) => {
    e.preventDefault();
    roll(expr);
  };

  const onChat = (e: FormEvent) => {
    e.preventDefault();
    if (!chat.trim()) return;
    send({ type: 'chat.send', text: chat.trim(), as: speaker });
    setChat('');
  };

  return (
    <div className="log-panel">
      <ol className="log" ref={list}>
        {messages.length === 0 && <li className="empty">{t('emptyLog')}</li>}
        {messages.map((m) => (
          <MessageItem
            key={m.id}
            m={m}
            color={m.authorId === 'gm' ? 'var(--gm-ink)' : players[m.authorId]?.color}
          />
        ))}
      </ol>
      <div className="dice-box">
        <SpeakerSelect />
        {quickRolls && quickRolls.length > 0 && (
          <div className="quick-rolls" data-testid="quick-rolls">
            {quickRolls.map((q, i) => (
              <button
                key={i}
                type="button"
                className="small secondary"
                title={q.expression}
                onClick={() => roll(q.expression, q.label)}
              >
                🎲 {q.label}
              </button>
            ))}
          </div>
        )}
        <div className="advantage" role="group" title={t('advHint')}>
          {ADVANTAGE.map((a) => (
            <button
              key={a.mode}
              type="button"
              className={`small ${advantage === a.mode ? '' : 'secondary'}`}
              aria-pressed={advantage === a.mode}
              onClick={() => setAdvantage(a.mode)}
            >
              {t(a.key)}
            </button>
          ))}
        </div>
        <div className="quick-dice">
          {QUICK.map((s) => (
            <button
              key={s}
              type="button"
              className="die-btn"
              onClick={() => roll(`d${s}`)}
              title={`${t('diceLetter')}${s}`}
              aria-label={`${t('diceLetter')}${s}`}
            >
              <DieIcon sides={s} size={20} />
              <span>
                {t('diceLetter')}
                {s}
              </span>
            </button>
          ))}
        </div>
        <form className="row" onSubmit={onRoll}>
          <input
            aria-label={t('roll')}
            placeholder={t('rollPlaceholder')}
            value={expr}
            onChange={(e) => setExpr(e.target.value)}
          />
          <button type="submit">{t('roll')}</button>
        </form>
        <div className="row">
          <input
            aria-label={t('rollLabel')}
            placeholder={t('rollLabel')}
            value={label}
            onChange={(e) => setLabel(e.target.value)}
          />
          <label className="check" title={t('hiddenRollHint')}>
            <input type="checkbox" checked={hidden} onChange={(e) => setHidden(e.target.checked)} />{' '}
            {t('hiddenRoll')}
          </label>
          <Dice3DToggle />
        </div>
        <form className="row" onSubmit={onChat}>
          <input
            aria-label={t('chatPlaceholder')}
            placeholder={t('chatPlaceholder')}
            value={chat}
            onChange={(e) => setChat(e.target.value)}
            maxLength={2000}
          />
          <button type="submit" className="secondary">
            {t('send')}
          </button>
        </form>
      </div>
    </div>
  );
}
