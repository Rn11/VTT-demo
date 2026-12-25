import { useMemo, useState, type FormEvent } from 'react';
import { SRD_ATTRIBUTION, SRD_ATTRIBUTION_EN } from '@vtt/shared';
import { send } from '../../lib/socket';
import { useGame } from '../../lib/store';
import { editionOf } from '../../lib/edition';
import { useBook } from '../../lib/book';
import { lang, t, type TextKey } from '../../i18n';
import {
  initialDraft,
  normalize,
  stepDone,
  stepsFor,
  toChoice,
  type Draft,
  type Step,
} from './draft';
import { StepBackground, StepClass, StepSpecies, type StepProps } from './StepsBasics';
import { StepAbilities } from './StepAbilities';
import { StepEquipment, StepSkills, StepSpells, SummaryCard, preview } from './StepsChoices';
import './chargen.css';

const TITLES: Record<Step, TextKey> = {
  species: 'chargenStepSpecies',
  class: 'chargenStepClass',
  background: 'chargenStepBackground',
  abilities: 'chargenStepAbilities',
  skills: 'chargenStepSkills',
  equipment: 'chargenStepEquipment',
  spells: 'chargenStepSpells',
  summary: 'chargenStepSummary',
};

const VIEWS: Partial<Record<Step, (p: StepProps) => React.JSX.Element>> = {
  species: StepSpecies,
  class: StepClass,
  background: StepBackground,
  abilities: StepAbilities,
  skills: StepSkills,
  equipment: StepEquipment,
  spells: StepSpells,
};

/**
 * Geführte Charaktererstellung D&D 5e: Schritt für Schritt zur Wahl, der Server baut daraus
 * den fertigen Bogen Stufe 1 (`character.build`).
 */
export function CharacterWizard({ onDone }: { onDone: () => void }) {
  const me = useGame((s) => s.me);
  const players = useGame((s) => s.players);
  const edition = useGame(editionOf);
  const book = useBook();
  const [draft, setD] = useState<Draft>(initialDraft);
  // Eigenes Material kann sich ändern, während der Assistent offen ist.
  const d = useMemo(() => normalize(draft, edition, book), [draft, edition, book]);
  const [at, setAt] = useState(0);
  const [name, setName] = useState(me?.role === 'player' ? me.name : '');
  const [owner, setOwner] = useState('');
  const steps = stepsFor(d.cls, book);
  const step = steps[Math.min(at, steps.length - 1)]!;
  const set = (patch: Partial<Draft>) =>
    setD((prev) => normalize({ ...prev, ...patch }, edition, book));
  const summary = useMemo(() => preview(d, edition, book), [d, edition, book]);
  const built = step === 'summary' ? summary : null;
  const done = built ? typeof built !== 'string' : stepDone(step, d, edition, book);
  const View = VIEWS[step];

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (step !== 'summary') {
      if (done) setAt(at + 1);
      return;
    }
    if (!name.trim() || !done) return;
    send({
      type: 'character.build',
      name: name.trim(),
      ownerPlayerId: owner || null,
      choice: toChoice(d, book),
      lang,
    });
    onDone();
  };

  return (
    <form className="stack chargen" onSubmit={submit} data-testid="chargen">
      <ol className="chargen-steps">
        {steps.map((s, i) => (
          <li key={s} className={i === at ? 'active' : i < at ? 'done' : ''}>
            <button
              type="button"
              className="link"
              disabled={i > at && !steps.slice(0, i).every((x) => stepDone(x, d, edition, book))}
              onClick={() => setAt(i)}
            >
              {t(TITLES[s])}
            </button>
          </li>
        ))}
      </ol>
      <h3>{t(TITLES[step])}</h3>
      {View ? (
        <View d={d} set={set} />
      ) : (
        <div className="stack">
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
          {built && <SummaryCard built={built} />}
        </div>
      )}
      <p className="muted small chargen-srd">
        {lang === 'en' ? SRD_ATTRIBUTION_EN : SRD_ATTRIBUTION}
      </p>
      <div className="row end">
        {at === 0 ? (
          <button type="button" className="secondary" onClick={onDone}>
            {t('cancel')}
          </button>
        ) : (
          <button type="button" className="secondary" onClick={() => setAt(at - 1)}>
            {t('chargenBack')}
          </button>
        )}
        <button type="submit" disabled={!done || (step === 'summary' && !name.trim())}>
          {step === 'summary' ? t('chargenCreate') : t('chargenNext')}
        </button>
      </div>
    </form>
  );
}
