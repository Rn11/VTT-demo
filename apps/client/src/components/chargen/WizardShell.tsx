import { useState, type FormEvent, type ReactNode } from 'react';
import { useGame } from '../../lib/store';
import { t } from '../../i18n';
import './chargen.css';

export interface WizardStep {
  key: string;
  title: string;
  /** Schritt vollständig, es darf weitergehen. */
  done: boolean;
  view: ReactNode;
}

/** Rahmen der Assistenten: Schrittleiste, Vor/Zurück, im letzten Schritt Name und Besitzer. */
export function WizardShell({
  steps,
  note,
  onCreate,
  onCancel,
  busy = false,
}: {
  steps: readonly WizardStep[];
  note: string;
  onCreate: (name: string, ownerPlayerId: string | null) => void;
  onCancel: () => void;
  /** Schon abgeschickt. */
  busy?: boolean;
}) {
  const me = useGame((s) => s.me);
  const players = useGame((s) => s.players);
  const [at, setAt] = useState(0);
  const [name, setName] = useState(me?.role === 'player' ? me.name : '');
  const [owner, setOwner] = useState('');
  const index = Math.min(at, steps.length - 1);
  const step = steps[index]!;
  const last = index === steps.length - 1;
  const reachable = (i: number) => steps.slice(0, i).every((s) => s.done);
  const done = reachable(index + 1);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!done) return;
    if (!last) setAt(index + 1);
    else if (name.trim() && !busy) onCreate(name.trim(), owner || null);
  };

  return (
    <form className="stack chargen" onSubmit={submit} data-testid="chargen">
      <ol className="chargen-steps">
        {steps.map((s, i) => (
          <li key={s.key} className={i === index ? 'active' : i < index ? 'done' : ''}>
            <button
              type="button"
              className="link"
              disabled={i > index && !reachable(i)}
              onClick={() => setAt(i)}
            >
              {s.title}
            </button>
          </li>
        ))}
      </ol>
      <h3>{step.title}</h3>
      {last && (
        <>
          <label className="field">
            <span>{t('name')}</span>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              maxLength={120}
              autoFocus
            />
          </label>
          {me?.role === 'gm' && (
            <label className="field">
              <span>{t('owner')}</span>
              <select value={owner} onChange={(e) => setOwner(e.target.value)}>
                <option value="">{t('npc')}</option>
                {Object.values(players).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
          )}
        </>
      )}
      {step.view}
      <p className="muted small chargen-srd">{note}</p>
      <div className="row end modal-foot">
        <button
          type="button"
          className="secondary"
          onClick={() => (index === 0 ? onCancel() : setAt(index - 1))}
        >
          {t(index === 0 ? 'cancel' : 'chargenBack')}
        </button>
        <button type="submit" disabled={!done || (last && (!name.trim() || busy))}>
          {t(last ? 'chargenCreate' : 'chargenNext')}
        </button>
      </div>
    </form>
  );
}
