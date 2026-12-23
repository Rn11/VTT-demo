import { useEffect, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import {
  BOUNDARIES_MAX,
  BOUNDARY_KINDS,
  BOUNDARY_TEXT_MAX,
  type Boundary,
  type BoundaryKind,
} from '@vtt/shared';
import { useSpectator } from '../lib/rights';
import { send } from '../lib/socket';
import { useGame } from '../lib/store';
import { t, type TextKey } from '../i18n';
import { Icon } from './Icon';
import { Modal, Section, confirmDelete } from './ui';

const KIND_LABEL: Record<BoundaryKind, TextKey> = { line: 'safetyLine', veil: 'safetyVeil' };
const GROUP_TITLE: Record<BoundaryKind, TextKey> = { line: 'safetyLines', veil: 'safetyVeils' };
const GROUP_HINT: Record<BoundaryKind, TextKey> = {
  line: 'safetyLinesHint',
  veil: 'safetyVeilsHint',
};

function BoundaryEditor({ entry }: { entry: Boundary }) {
  const [text, setText] = useState(entry.text);
  // Änderungen von außen übernehmen (zweites Fenster, weitere Spielleitung).
  useEffect(() => setText(entry.text), [entry.text]);
  const save = () => {
    const next = text.trim();
    if (!next) setText(entry.text);
    else if (next !== entry.text) send({ type: 'safety.set', id: entry.id, text: next });
  };
  return (
    <div className="row">
      <input
        className="grow"
        value={text}
        maxLength={BOUNDARY_TEXT_MAX}
        aria-label={`${t(KIND_LABEL[entry.kind])}: ${entry.text}`}
        onChange={(e) => setText(e.target.value)}
        onBlur={save}
        onKeyDown={(e) => e.key === 'Enter' && save()}
      />
      <button
        type="button"
        className="icon"
        aria-label={`${t('delete')}: ${entry.text}`}
        onClick={() => confirmDelete(entry.text) && send({ type: 'safety.remove', id: entry.id })}
      >
        ✕
      </button>
    </div>
  );
}

function AddBoundary() {
  const [kind, setKind] = useState<BoundaryKind>('line');
  const [text, setText] = useState('');
  const add = (e: FormEvent) => {
    e.preventDefault();
    const value = text.trim();
    if (value && send({ type: 'safety.add', kind, text: value })) setText('');
  };
  return (
    <form className="row wrap" onSubmit={add}>
      <select
        value={kind}
        aria-label={t('safetyKind')}
        onChange={(e) => setKind(e.target.value as BoundaryKind)}
      >
        {BOUNDARY_KINDS.map((k) => (
          <option key={k} value={k}>
            {t(KIND_LABEL[k])}
          </option>
        ))}
      </select>
      <input
        className="grow"
        value={text}
        maxLength={BOUNDARY_TEXT_MAX}
        placeholder={t('safetyPlaceholder')}
        aria-label={t('safetyNew')}
        onChange={(e) => setText(e.target.value)}
      />
      <button type="submit" className="small" disabled={!text.trim()}>
        {t('safetyAdd')}
      </button>
    </form>
  );
}

/** Linien und Schleier: alle lesen und ergänzen (ohne Namen), nur die SL ändert und löscht. */
function BoundaryLists() {
  const entries = useGame((s) => s.boundaries);
  const isGm = useGame((s) => s.me?.role === 'gm');
  const spectator = useSpectator();
  return (
    <div className="stack boundaries" data-testid="boundaries">
      {BOUNDARY_KINDS.map((kind) => {
        const list = entries.filter((b) => b.kind === kind);
        return (
          <div key={kind} className="stack">
            <h3 className="boundary-title">{t(GROUP_TITLE[kind])}</h3>
            <p className="muted small">{t(GROUP_HINT[kind])}</p>
            {list.length === 0 && <p className="small">{t('safetyNone')}</p>}
            <ul className={isGm ? 'boundary-list editing' : 'boundary-list'}>
              {list.map((b) => (
                <li key={b.id}>{isGm ? <BoundaryEditor entry={b} /> : b.text}</li>
              ))}
            </ul>
          </div>
        );
      })}
      {!spectator && entries.length < BOUNDARIES_MAX && (
        <>
          <AddBoundary />
          <p className="muted small">{t('safetyAddHint')}</p>
        </>
      )}
    </div>
  );
}

/** Reiter „Spieler“ der SL. */
export function BoundariesSection() {
  return (
    <Section title={t('safetyBoundaries')}>
      <BoundaryLists />
    </Section>
  );
}

function CardForm() {
  const [pause, setPause] = useState(false);
  const sent = useGame((s) => s.safetySent);
  const gmHere = useGame((s) => s.online.includes('gm'));
  const show = () => {
    // Jede Quittung neu melden, auch beim zweiten Mal.
    useGame.setState({ safetySent: false });
    send({ type: 'safety.card', pause });
  };
  return (
    <div className="stack">
      <p>{t('safetyCardHint')}</p>
      <label className="check safety-pause">
        <input type="checkbox" checked={pause} onChange={(e) => setPause(e.target.checked)} />{' '}
        {t('safetyCardPause')}
      </label>
      <button type="button" onClick={show}>
        <Icon name="xcard" /> {t('safetyCardShow')}
      </button>
      <p role="status" className="safety-sent">
        {sent && t(gmHere ? 'safetyCardSent' : 'safetyCardWaiting')}
      </p>
    </div>
  );
}

function SafetyDialog({ onClose }: { onClose: () => void }) {
  const spectator = useSpectator();
  return (
    <Modal title={t('safetyTitle')} onClose={onClose}>
      {!spectator && <CardForm />}
      <h2>{t('safetyBoundaries')}</h2>
      <BoundaryLists />
    </Modal>
  );
}

/** Kopfzeile der Spieler: X-Karte und Linien/Schleier. */
export function SafetyButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className="icon-btn"
        aria-label={t('safetyTitle')}
        title={t('safetyTitle')}
        onClick={() => {
          useGame.setState({ safetySent: false });
          setOpen(true);
        }}
      >
        <Icon name="xcard" size={20} />
      </button>
      {/* Aus der Kopfzeile heraus: Sonst lägen Pause und Kartenknöpfe über dem Dialog. */}
      {open && createPortal(<SafetyDialog onClose={() => setOpen(false)} />, document.body)}
    </>
  );
}

/** Leiste über dem Tisch: Jemand hat die X-Karte gezeigt. Nur bei der SL, auch in der Spieleransicht. */
export function SafetyBar() {
  const card = useGame((s) => s.safetyCard);
  const preview = useGame((s) => Boolean(s.me?.preview));
  const paused = useGame((s) => s.adventure?.paused === true);
  if (!card) return null;
  return (
    // Neuer Schlüssel je Karte: Vorleseprogramme melden auch die zweite.
    <div key={card.at} className="safety-bar" role="alert" data-testid="safety-bar">
      <Icon name="xcard" />
      <strong>{t('safetyBarTitle')}</strong>
      <span>{t(card.pause && paused ? 'safetyBarPaused' : 'safetyBarHint')}</span>
      {!preview && (
        <button type="button" className="small" onClick={() => send({ type: 'safety.clear' })}>
          {t('safetyBarDone')}
        </button>
      )}
    </div>
  );
}
