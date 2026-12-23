import { useRef, useState, type FormEvent, type MouseEvent } from 'react';
import { CLOCK_MAX_SEGMENTS, CLOCK_MIN_SEGMENTS, type Clock } from '@vtt/shared';
import { send } from '../lib/socket';
import { useGame } from '../lib/store';
import { usePanelHeight } from '../lib/panelHeight';
import { useSpectator } from '../lib/rights';
import { t } from '../i18n';
import { confirmDelete } from './ui';
import { DeckItems, NewDeckForm } from './DecksBar';
import { Icon } from './Icon';

const SIZE = 44;
const R = SIZE / 2 - 3;

/** Kuchen-Uhr als SVG: gefüllte Segmente dunkel, Rest hell. */
function ClockFace({ clock }: { clock: Clock }) {
  const c = SIZE / 2;
  const n = clock.segments;
  const point = (i: number) => {
    const a = (i / n) * 2 * Math.PI - Math.PI / 2;
    return `${c + R * Math.cos(a)},${c + R * Math.sin(a)}`;
  };
  return (
    <svg width={SIZE} height={SIZE} viewBox={`0 0 ${SIZE} ${SIZE}`} aria-hidden="true">
      {Array.from({ length: n }, (_, i) => (
        <path
          key={i}
          d={`M${c},${c} L${point(i)} A${R},${R} 0 0 1 ${point(i + 1)} Z`}
          className={i < clock.filled ? 'seg filled' : 'seg'}
        />
      ))}
    </svg>
  );
}

function ClockItem({ clock, isGm }: { clock: Clock; isGm: boolean }) {
  const spectator = useSpectator();
  const canTick = isGm || (clock.playersCanEdit && !spectator);
  const tick = (delta: number) => send({ type: 'clock.tick', id: clock.id, delta });
  const onClick = (e: MouseEvent) => tick(e.shiftKey ? -1 : 1);
  const onContext = (e: MouseEvent) => {
    e.preventDefault();
    tick(-1);
  };
  const label = t('clockState', {
    name: clock.name,
    filled: clock.filled,
    segments: clock.segments,
  });
  return (
    <li className={`clock${clock.visible ? '' : ' clock-hidden'}`} data-testid="clock">
      {canTick ? (
        <button
          type="button"
          className="clock-face"
          title={`${label}\n${t('clockTickHint')}`}
          aria-label={`${label}. ${t('clockTickHint')}`}
          onClick={onClick}
          onContextMenu={onContext}
        >
          <ClockFace clock={clock} />
        </button>
      ) : (
        <span className="clock-face" role="img" aria-label={label} title={label}>
          <ClockFace clock={clock} />
        </span>
      )}
      {canTick && (
        <button
          type="button"
          className="icon clock-minus"
          title={t('clockClear')}
          aria-label={`${t('clockClear')}: ${clock.name}`}
          disabled={clock.filled === 0}
          onClick={() => tick(-1)}
        >
          −
        </button>
      )}
      <span className="clock-name">
        {clock.name}
        {!clock.visible && <span className="clock-badge">{t('clockHiddenBadge')}</span>}
        <small>
          {clock.filled}/{clock.segments}
        </small>
      </span>
      {isGm && (
        <span className="clock-actions">
          <button
            type="button"
            className="icon"
            title={clock.visible ? t('clockHide') : t('clockShow')}
            aria-label={t('clockVisible')}
            aria-pressed={clock.visible}
            onClick={() => send({ type: 'clock.update', id: clock.id, visible: !clock.visible })}
          >
            {clock.visible ? <Icon name="eye" /> : <Icon name="eyeOff" />}
          </button>
          <button
            type="button"
            className="icon"
            title={t('delete')}
            aria-label={`${t('delete')}: ${clock.name}`}
            onClick={() =>
              confirmDelete(clock.name) && send({ type: 'clock.delete', id: clock.id })
            }
          >
            ✕
          </button>
        </span>
      )}
    </li>
  );
}

function NewClockForm({ onDone }: { onDone: () => void }) {
  const [name, setName] = useState('');
  const [segments, setSegments] = useState(6);
  const [visible, setVisible] = useState(true);
  const [playersCanEdit, setPlayersCanEdit] = useState(false);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    send({ type: 'clock.create', name: name.trim(), segments, visible, playersCanEdit });
    onDone();
  };
  return (
    <form className="clock-form" onSubmit={submit}>
      <input
        autoFocus
        aria-label={t('clockName')}
        placeholder={t('clockName')}
        value={name}
        maxLength={80}
        onChange={(e) => setName(e.target.value)}
      />
      <label>
        {t('clockSegments')}{' '}
        <select value={segments} onChange={(e) => setSegments(Number(e.target.value))}>
          {Array.from({ length: CLOCK_MAX_SEGMENTS - CLOCK_MIN_SEGMENTS + 1 }, (_, i) => {
            const n = i + CLOCK_MIN_SEGMENTS;
            return (
              <option key={n} value={n}>
                {n}
              </option>
            );
          })}
        </select>
      </label>
      <label className="check">
        <input type="checkbox" checked={visible} onChange={(e) => setVisible(e.target.checked)} />{' '}
        {t('clockVisible')}
      </label>
      <label className="check">
        <input
          type="checkbox"
          checked={playersCanEdit}
          onChange={(e) => setPlayersCanEdit(e.target.checked)}
        />{' '}
        {t('clockPlayersEdit')}
      </label>
      <div className="row">
        <button type="submit">{t('create')}</button>
        <button type="button" className="secondary" onClick={onDone}>
          {t('cancel')}
        </button>
      </div>
    </form>
  );
}

/** Fortschrittsuhren oben links über der Karte. */
export function ClocksBar() {
  const clocks = useGame((s) => s.clocks);
  const deckMap = useGame((s) => s.decks);
  const isGm = useGame((s) => s.me?.role === 'gm');
  const [adding, setAdding] = useState<'clock' | 'deck' | null>(null);
  const addRef = useRef<HTMLButtonElement>(null);
  const deckRef = useRef<HTMLButtonElement>(null);
  const closeForm = () => {
    const ref = adding === 'deck' ? deckRef : addRef;
    setAdding(null);
    requestAnimationFrame(() => ref.current?.focus());
  };
  const list = Object.values(clocks).sort((a, b) => a.createdAt - b.createdAt);
  const decks = Object.values(deckMap).sort((a, b) => a.createdAt - b.createdAt);
  const shown = list.length > 0 || decks.length > 0 || isGm;
  const barRef = useRef<HTMLElement>(null);
  usePanelHeight(barRef, '--clocks-height', '.table-main', shown);
  if (!shown) return null;
  return (
    <section ref={barRef} className="clocks-bar" aria-label={t('clocksAndDecks')}>
      {list.length + decks.length > 0 && (
        <ul>
          {list.map((c) => (
            <ClockItem key={c.id} clock={c} isGm={isGm} />
          ))}
          <DeckItems decks={decks} isGm={isGm} />
        </ul>
      )}
      {isGm && adding === 'clock' && <NewClockForm onDone={closeForm} />}
      {isGm && adding === 'deck' && <NewDeckForm onDone={closeForm} />}
      {isGm && !adding && (
        <div className="row">
          <button
            ref={addRef}
            type="button"
            className="secondary small clock-add"
            onClick={() => setAdding('clock')}
            title={t('clockAddHint')}
          >
            <Icon name="hourglass" /> {t('clockAdd')}
          </button>
          <button
            ref={deckRef}
            type="button"
            className="secondary small clock-add"
            onClick={() => setAdding('deck')}
            title={t('deckAddHint')}
          >
            🂠 {t('deckAdd')}
          </button>
        </div>
      )}
    </section>
  );
}
