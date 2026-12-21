import { useState, type FormEvent } from 'react';
import {
  DECK_CARD_MAX_LENGTH,
  DECK_PRESETS,
  MAX_DECK_CARDS,
  type Deck,
  type DeckPreset,
} from '@vtt/shared';
import { parseCards } from '../lib/decks';
import { send } from '../lib/socket';
import { useSpectator } from '../lib/rights';
import { t, type TextKey } from '../i18n';
import { confirmDelete } from './ui';
import { Icon } from './Icon';

type Source = DeckPreset | 'custom';

const SOURCES: { id: Source; label: TextKey }[] = [
  { id: 'poker', label: 'deckPoker' },
  { id: 'pokerJokers', label: 'deckPokerJokers' },
  { id: 'custom', label: 'deckCustom' },
];

function DeckItem({ deck, isGm }: { deck: Deck; isGm: boolean }) {
  const spectator = useSpectator();
  const canDraw = isGm || (deck.playersCanDraw && !spectator);
  const empty = deck.remaining === 0;
  const label = t('deckState', { name: deck.name, remaining: deck.remaining, size: deck.size });
  // aria-disabled statt disabled: Fokus bleibt beim letzten Zug auf dem Knopf.
  const draw = (hidden: boolean) => !empty && send({ type: 'deck.draw', id: deck.id, hidden });
  return (
    <li className={`clock deck${deck.visible ? '' : ' clock-hidden'}`} data-testid="deck">
      <span className="deck-back" aria-hidden="true">
        🂠
      </span>
      <span className="clock-name">
        {deck.name}
        {!deck.visible && <span className="clock-badge">{t('clockHiddenBadge')}</span>}
        <small>
          <span aria-hidden="true">
            {deck.remaining}/{deck.size}
          </span>
          <span className="sr-only">{label}</span>
        </small>
      </span>
      {canDraw && (
        <span className="clock-actions">
          <button
            type="button"
            className="icon"
            title={t('deckDraw')}
            aria-label={`${t('deckDraw')}: ${deck.name}`}
            aria-disabled={empty}
            onClick={() => draw(false)}
          >
            ⤴
          </button>
          <button
            type="button"
            className="icon"
            title={t('deckDrawHidden')}
            aria-label={`${t('deckDrawHidden')}: ${deck.name}`}
            aria-disabled={empty}
            onClick={() => draw(true)}
          >
            <Icon name="whisper" />
          </button>
        </span>
      )}
      {isGm && (
        <span className="clock-actions">
          <button
            type="button"
            className="icon"
            title={t('deckShuffle')}
            aria-label={`${t('deckShuffle')}: ${deck.name}`}
            onClick={() => send({ type: 'deck.shuffle', id: deck.id })}
          >
            <Icon name="shuffle" />
          </button>
          <button
            type="button"
            className="icon"
            title={t('deckPlayersDraw')}
            aria-label={`${t('deckPlayersDraw')}: ${deck.name}`}
            aria-pressed={deck.playersCanDraw}
            onClick={() =>
              send({ type: 'deck.update', id: deck.id, playersCanDraw: !deck.playersCanDraw })
            }
          >
            <Icon name="card" />
          </button>
          <button
            type="button"
            className="icon"
            title={deck.visible ? t('clockHide') : t('clockShow')}
            aria-label={`${t('clockVisible')}: ${deck.name}`}
            aria-pressed={deck.visible}
            onClick={() => send({ type: 'deck.update', id: deck.id, visible: !deck.visible })}
          >
            {deck.visible ? <Icon name="eye" /> : <Icon name="eyeOff" />}
          </button>
          <button
            type="button"
            className="icon"
            title={t('delete')}
            aria-label={`${t('delete')}: ${deck.name}`}
            onClick={() => confirmDelete(deck.name) && send({ type: 'deck.delete', id: deck.id })}
          >
            ✕
          </button>
        </span>
      )}
    </li>
  );
}

export function DeckItems({ decks, isGm }: { decks: Deck[]; isGm: boolean }) {
  return (
    <>
      {decks.map((d) => (
        <DeckItem key={d.id} deck={d} isGm={isGm} />
      ))}
    </>
  );
}

export function NewDeckForm({ onDone }: { onDone: () => void }) {
  const [name, setName] = useState('');
  const [source, setSource] = useState<Source>('poker');
  const [custom, setCustom] = useState('');
  const [visible, setVisible] = useState(true);
  const [playersCanDraw, setPlayersCanDraw] = useState(false);
  const cards = source === 'custom' ? parseCards(custom) : [...DECK_PRESETS[source]];
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim() || cards.length === 0) return;
    send({ type: 'deck.create', name: name.trim(), cards, visible, playersCanDraw });
    onDone();
  };
  return (
    <form className="clock-form" onSubmit={submit}>
      <input
        autoFocus
        aria-label={t('deckName')}
        placeholder={t('deckName')}
        value={name}
        maxLength={80}
        onChange={(e) => setName(e.target.value)}
      />
      <label>
        {t('deckCards')}{' '}
        <select value={source} onChange={(e) => setSource(e.target.value as Source)}>
          {SOURCES.map((s) => (
            <option key={s.id} value={s.id}>
              {t(s.label)}
            </option>
          ))}
        </select>
      </label>
      {source === 'custom' && (
        <textarea
          maxLength={MAX_DECK_CARDS * (DECK_CARD_MAX_LENGTH + 1)}
          aria-label={t('deckCustomHint')}
          placeholder={t('deckCustomHint')}
          rows={5}
          value={custom}
          onChange={(e) => setCustom(e.target.value)}
        />
      )}
      <label className="check">
        <input type="checkbox" checked={visible} onChange={(e) => setVisible(e.target.checked)} />{' '}
        {t('clockVisible')}
      </label>
      <label className="check">
        <input
          type="checkbox"
          checked={playersCanDraw}
          onChange={(e) => setPlayersCanDraw(e.target.checked)}
        />{' '}
        {t('deckPlayersDraw')}
      </label>
      <div className="row">
        <button type="submit" disabled={!name.trim() || cards.length === 0}>
          {t('create')} ({t('deckCardCount', { n: cards.length })})
        </button>
        <button type="button" className="secondary" onClick={onDone}>
          {t('cancel')}
        </button>
      </div>
    </form>
  );
}
