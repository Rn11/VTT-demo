import { useState } from 'react';
import {
  DG_AGE,
  DG_BONUS_PICKS,
  DG_BONUS_PLUS,
  DG_CUSTOM_PICKS,
  DG_PROFESSIONS,
  DG_PROFESSION_KEYS,
  DG_SKILLS,
  DG_SKILL_CAP,
  DG_SKILL_KEYS,
  DG_STATS,
  dgDamageBonus,
  dgDerived,
  dgPicksValid,
  dgSkillValue,
  type DgProfessionKey,
  type DgScores,
  type DgSkill,
} from '@vtt/shared';
import { lang, t } from '../../i18n';
import { send } from '../../lib/socket';
import { toggle } from './draft';
import { AgeInput, DerivedStats, TextInput, ageOk, statLabel } from './InvFields';
import { StatPicker, initialStats, statScores, type StatDraft } from './StatPicker';
import { Cards, tr } from './StepsBasics';
import { WizardShell } from './WizardShell';

interface DgDraft {
  stats: StatDraft<keyof DgScores>;
  profession: DgProfessionKey;
  professionName: string;
  employer: string;
  age: number;
  picks: DgSkill[];
  bonus: DgSkill[];
  bonds: string[];
}

const initial: DgDraft = {
  stats: initialStats(DG_STATS),
  profession: 'agent',
  professionName: '',
  employer: '',
  age: DG_AGE.start,
  picks: [],
  bonus: [],
  bonds: [],
};

interface StepProps {
  d: DgDraft;
  set: (patch: Partial<DgDraft>) => void;
}

const skillList = (k: DgProfessionKey): string =>
  Object.entries(DG_PROFESSIONS[k].skills)
    .map(([s, v]) => `${tr(DG_SKILLS[s as DgSkill].name)} ${v}`)
    .join(' · ');

function ProfessionStep({ d, set }: StepProps) {
  return (
    <div className="stack">
      <Cards
        name="dg-profession"
        label={t('chargenInvStepJob')}
        keys={DG_PROFESSION_KEYS}
        value={d.profession}
        onChange={(profession) => set({ profession, picks: [], bonus: [], bonds: [] })}
        title={(k) => tr(DG_PROFESSIONS[k].name)}
        info={(k) =>
          `${tr(DG_PROFESSIONS[k].info)} · ${t('chargenInvBonds', { n: DG_PROFESSIONS[k].bonds })}`
        }
      />
      {d.profession !== 'custom' && <p className="small">{skillList(d.profession)}</p>}
      {d.profession === 'custom' && (
        <>
          <TextInput
            label={t('chargenInvJobName')}
            value={d.professionName}
            onChange={(professionName) => set({ professionName })}
          />
          <fieldset className="chargen-checks" data-testid="dg-picks">
            <legend>{t('chargenInvPicks', { picked: d.picks.length, n: DG_CUSTOM_PICKS })}</legend>
            {DG_SKILL_KEYS.map((k) => (
              <label key={k} className="check">
                <input
                  type="checkbox"
                  checked={d.picks.includes(k)}
                  disabled={!d.picks.includes(k) && d.picks.length >= DG_CUSTOM_PICKS}
                  onChange={() => set({ picks: toggle(d.picks, k, DG_CUSTOM_PICKS) })}
                />
                {tr(DG_SKILLS[k].name)}
              </label>
            ))}
          </fieldset>
        </>
      )}
    </div>
  );
}

function BonusStep({ d, set }: StepProps) {
  const full = d.bonus.length >= DG_BONUS_PICKS;
  const remove = (k: DgSkill) => {
    const i = d.bonus.indexOf(k);
    set({ bonus: d.bonus.filter((_, j) => j !== i) });
  };
  return (
    <div className="stack">
      <p className="muted small" aria-live="polite">
        {t('chargenInvBonus', {
          plus: DG_BONUS_PLUS,
          cap: DG_SKILL_CAP,
          picked: d.bonus.length,
          n: DG_BONUS_PICKS,
        })}
      </p>
      <div className="chargen-skill-points">
        {DG_SKILL_KEYS.map((k) => {
          const name = tr(DG_SKILLS[k].name);
          const value = dgSkillValue(k, d);
          return (
            <div key={k} role="group" aria-label={name}>
              <span>{name}</span>
              <span className="chargen-stepper">
                <button
                  type="button"
                  className="secondary"
                  aria-label={`${name} −${DG_BONUS_PLUS}`}
                  disabled={!d.bonus.includes(k)}
                  onClick={() => remove(k)}
                >
                  −
                </button>
                <strong className="num" data-testid={`skill-${k}`}>
                  {value}
                </strong>
                <button
                  type="button"
                  className="secondary"
                  aria-label={`${name} +${DG_BONUS_PLUS}`}
                  disabled={full || value >= DG_SKILL_CAP}
                  onClick={() => set({ bonus: [...d.bonus, k] })}
                >
                  +
                </button>
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function PersonStep({ d, set, cha }: StepProps & { cha: number }) {
  const slots = Array.from({ length: DG_PROFESSIONS[d.profession].bonds }, (_, i) => i);
  return (
    <div className="stack">
      <AgeInput value={d.age} range={DG_AGE} onChange={(age) => set({ age })} />
      <TextInput
        label={t('chargenInvEmployer')}
        value={d.employer}
        onChange={(employer) => set({ employer })}
      />
      <p className="muted small">{t('chargenInvBondHint', { n: cha })}</p>
      {slots.map((i) => (
        <TextInput
          key={i}
          label={t('chargenInvBond', { n: i + 1 })}
          value={d.bonds[i] ?? ''}
          onChange={(v) => set({ bonds: slots.map((j) => (j === i ? v : (d.bonds[j] ?? ''))) })}
        />
      ))}
    </div>
  );
}

function DgSummary({ d, scores }: { d: DgDraft; scores: DgScores }) {
  return (
    <div className="chargen-summary" data-testid="chargen-summary">
      <p>{d.professionName.trim() || tr(DG_PROFESSIONS[d.profession].name)}</p>
      <DerivedStats templateId="deltagreen" values={dgDerived(scores)} />
      <p className="small">{t('chargenInvDamage', { n: dgDamageBonus(scores.str) || '0' })}</p>
      <p className="muted small">{t('chargenSummaryHint')}</p>
    </div>
  );
}

/** Geführte Erstellung Delta Green; der Server prüft die Wahl und baut den Bogen. */
export function DgWizard({ onDone }: { onDone: () => void }) {
  const [d, setD] = useState<DgDraft>(initial);
  const set = (patch: Partial<DgDraft>) => setD((prev) => ({ ...prev, ...patch }));
  const scores = statScores(DG_STATS, d.stats);
  const custom = d.profession === 'custom';

  const steps = [
    {
      key: 'stats',
      title: t('chargenInvStepStats'),
      done: scores !== null,
      view: (
        <StatPicker
          rules={DG_STATS}
          d={d.stats}
          set={(patch) => setD((prev) => ({ ...prev, stats: { ...prev.stats, ...patch } }))}
          label={(k) => statLabel('deltagreen', k)}
          rollHint={t('chargenDgRollHint')}
        />
      ),
    },
    {
      key: 'job',
      title: t('chargenInvStepJob'),
      done: dgPicksValid(d) && (!custom || d.professionName.trim() !== ''),
      view: <ProfessionStep d={d} set={set} />,
    },
    {
      key: 'skills',
      title: t('chargenInvStepSkills'),
      done: d.bonus.length === DG_BONUS_PICKS,
      view: <BonusStep d={d} set={set} />,
    },
    {
      key: 'person',
      title: t('chargenInvStepPerson'),
      done: ageOk(d.age, DG_AGE),
      view: scores && <PersonStep d={d} set={set} cha={scores.cha} />,
    },
    {
      key: 'summary',
      title: t('chargenStepSummary'),
      done: true,
      view: scores && <DgSummary d={d} scores={scores} />,
    },
  ];

  const create = (name: string, ownerPlayerId: string | null) => {
    if (!scores) return;
    send({
      type: 'character.buildInvestigator',
      name,
      ownerPlayerId,
      choice: {
        system: 'deltagreen',
        method: d.stats.method,
        scores,
        age: d.age,
        profession: d.profession,
        ...(custom ? { professionName: d.professionName.trim() } : {}),
        ...(d.employer.trim() ? { employer: d.employer.trim() } : {}),
        picks: d.picks,
        bonus: d.bonus,
        bonds: d.bonds.map((b) => b.trim()).filter(Boolean),
      },
      lang,
    });
    onDone();
  };

  return (
    <WizardShell
      steps={steps}
      note={t('chargenDgUnofficial')}
      onCreate={create}
      onCancel={onDone}
    />
  );
}
