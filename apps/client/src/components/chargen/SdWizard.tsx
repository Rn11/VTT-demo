import { useState, type FormEvent } from 'react';
import { sdSpellCount, type SdChoice } from '@vtt/shared';
import { send } from '../../lib/socket';
import { useGame } from '../../lib/store';
import { lang, t, type TextKey } from '../../i18n';
import {
  SdStepAbilities,
  SdStepAncestry,
  SdStepClass,
  SdStepDetails,
  SdStepSpells,
  SdSummary,
  initialSdDraft,
  type SdDraft,
  type SdStepProps,
} from './SdSteps';
import './chargen.css';

type SdStep = 'abilities' | 'ancestry' | 'class' | 'details' | 'spells' | 'summary';

const TITLES: Record<SdStep, TextKey> = {
  abilities: 'chargenStepAbilities',
  ancestry: 'chargenSdStepAncestry',
  class: 'chargenStepClass',
  details: 'chargenSdStepDetails',
  spells: 'chargenStepSpells',
  summary: 'chargenStepSummary',
};

const VIEWS: Partial<Record<SdStep, (p: SdStepProps) => React.JSX.Element | null>> = {
  abilities: SdStepAbilities,
  ancestry: SdStepAncestry,
  class: SdStepClass,
  details: SdStepDetails,
  spells: SdStepSpells,
};

const stepsFor = (d: SdDraft): SdStep[] => [
  'abilities',
  'ancestry',
  'class',
  'details',
  ...(sdSpellCount(d.cls) ? (['spells'] as const) : []),
  'summary',
];

function stepDone(step: SdStep, d: SdDraft): boolean {
  if (step === 'abilities') return d.scores !== null;
  if (step === 'details') return d.background !== 'custom' || d.backgroundName.trim() !== '';
  if (step === 'spells') return d.spells.length === sdSpellCount(d.cls);
  return true;
}

function toChoice(d: SdDraft): SdChoice | null {
  if (!d.scores) return null;
  const custom = d.background === 'custom';
  return {
    ancestry: d.ancestry,
    cls: d.cls,
    alignment: d.alignment,
    background: d.background,
    ...(custom ? { backgroundName: d.backgroundName.trim() } : {}),
    ...(d.deity.trim() ? { deity: d.deity.trim() } : {}),
    scores: d.scores,
    spells: d.spells,
  };
}

/**
 * Geführte Shadowdark-Erstellung: 3W6 der Reihe nach, dann Abstammung, Klasse, Herkunft,
 * Zauber. TP, Talente und Gold würfelt der Server beim Anlegen (`character.buildShadowdark`).
 */
export function SdWizard({ onDone }: { onDone: () => void }) {
  const me = useGame((s) => s.me);
  const players = useGame((s) => s.players);
  const [d, setD] = useState<SdDraft>(initialSdDraft);
  const [at, setAt] = useState(0);
  const [name, setName] = useState(me?.role === 'player' ? me.name : '');
  const [owner, setOwner] = useState('');
  const steps = stepsFor(d);
  const step = steps[Math.min(at, steps.length - 1)]!;
  const set = (patch: Partial<SdDraft>) => setD((prev) => ({ ...prev, ...patch }));
  const done = steps.slice(0, steps.indexOf(step) + 1).every((s) => stepDone(s, d));
  const View = VIEWS[step];

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (step !== 'summary') {
      if (done) setAt(at + 1);
      return;
    }
    const choice = toChoice(d);
    if (!name.trim() || !choice) return;
    send({
      type: 'character.buildShadowdark',
      name: name.trim(),
      ownerPlayerId: owner || null,
      choice,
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
              disabled={i > at && !steps.slice(0, i).every((x) => stepDone(x, d))}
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
          <SdSummary d={d} />
        </div>
      )}
      <p className="muted small chargen-srd">{t('chargenSdUnofficial')}</p>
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
