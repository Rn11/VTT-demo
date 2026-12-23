import { useState } from 'react';
import {
  COC_OCCUPATIONS,
  COC_OCCUPATION_KEYS,
  COC_SKILLS,
  COC_SKILL_CAP,
  COC_SKILL_KEYS,
  COC_STATS,
  cocAgedScores,
  cocBestLuck,
  cocDamageBonus,
  cocDerived,
  cocHobbyPoints,
  cocHobbyValid,
  cocSkillBase,
  cocSkillValue,
  cocWorkPoints,
  cocWorkValid,
  spreadPoints,
  sumPoints,
  type CocChoice,
  type CocOccupationKey,
  type CocScores,
  type CocSkill,
  type SkillPoints,
} from '@vtt/shared';
import { diceExpr, lang, t } from '../../i18n';
import { send } from '../../lib/socket';
import { useAllowed } from '../../lib/rights';
import { AgeStep, ageChoice, ageDone, initialAge, type AgeDraft } from './CocAge';
import { DerivedStats, TextInput, statLabel } from './InvFields';
import { StatPicker, initialStats, statScores, type StatDraft } from './StatPicker';
import { Cards, tr } from './StepsBasics';
import { WizardShell } from './WizardShell';

interface CocDraft extends AgeDraft {
  stats: StatDraft<keyof CocScores>;
  occupation: CocOccupationKey;
  occupationName: string;
  residence: string;
  work: SkillPoints<CocSkill>;
  /** Zusätzlich angezeigte Berufsfertigkeiten. */
  extra: CocSkill[];
  hobby: SkillPoints<CocSkill>;
}

const startWork = (k: CocOccupationKey): SkillPoints<CocSkill> => ({
  credit: COC_OCCUPATIONS[k].credit[0],
});

const initial: CocDraft = {
  stats: initialStats(COC_STATS),
  occupation: 'antiquarian',
  occupationName: '',
  ...initialAge,
  residence: '',
  work: startWork('antiquarian'),
  extra: [],
  hobby: {},
};

type Set = (patch: Partial<CocDraft>) => void;
type Allocation = Pick<CocChoice, 'occupation' | 'scores' | 'work' | 'hobby'>;

function OccupationStep({ d, set, scores }: { d: CocDraft; set: Set; scores: CocScores }) {
  const occ = COC_OCCUPATIONS[d.occupation];
  const skills = [
    ...occ.skills.map((k) => tr(COC_SKILLS[k].name)),
    t('chargenInvFree', { n: occ.free }),
  ];
  return (
    <div className="stack">
      <Cards
        name="coc-occupation"
        label={t('chargenInvStepJob')}
        keys={COC_OCCUPATION_KEYS}
        value={d.occupation}
        onChange={(occupation) => set({ occupation, work: startWork(occupation), extra: [] })}
        title={(k) => tr(COC_OCCUPATIONS[k].name)}
        info={(k) => tr(COC_OCCUPATIONS[k].info)}
      />
      <p className="small">{skills.join(' · ')}</p>
      <p className="small muted">
        {t('chargenInvJobPoints', { n: cocWorkPoints(d.occupation, scores) })} ·{' '}
        {t('chargenInvCredit', { min: occ.credit[0], max: occ.credit[1] })}
      </p>
      {d.occupation === 'custom' && (
        <TextInput
          label={t('chargenInvJobName')}
          value={d.occupationName}
          onChange={(occupationName) => set({ occupationName })}
        />
      )}
    </div>
  );
}

/** Punkte je Fertigkeit mit Endwert. */
function PointTable({
  keys,
  c,
  points,
  onChange,
  extra = [],
  onRemove,
}: {
  keys: readonly CocSkill[];
  c: Allocation;
  points: SkillPoints<CocSkill>;
  onChange: (p: SkillPoints<CocSkill>) => void;
  /** Selbst dazugewählte Fertigkeiten, wieder entfernbar. */
  extra?: readonly CocSkill[];
  onRemove?: (k: CocSkill) => void;
}) {
  return (
    <div className="chargen-skill-points">
      {keys.map((k) => {
        const name = tr(COC_SKILLS[k].name);
        const value = cocSkillValue(k, c);
        const over = value > COC_SKILL_CAP && Boolean(points[k]);
        return (
          <div key={k}>
            <span>{name}</span>
            <input
              type="number"
              className="chargen-points"
              aria-label={t('chargenInvPointsFor', { name })}
              min={0}
              step={5}
              value={points[k] ?? 0}
              onChange={(e) =>
                onChange({ ...points, [k]: Math.max(0, Math.trunc(Number(e.target.value))) })
              }
            />
            <strong className={over ? 'error-text' : ''} data-testid={`skill-${k}`}>
              {value}
            </strong>
            {onRemove && extra.includes(k) && (
              <button
                type="button"
                className="link"
                aria-label={t('chargenInvRemove', { name })}
                title={t('chargenInvRemove', { name })}
                onClick={() => onRemove(k)}
              >
                ×
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}

function PointsLeft({ n }: { n: number }) {
  return (
    <span className={n < 0 ? 'error-text' : 'muted'} aria-live="polite" data-testid="points-left">
      {t('chargenPointsLeft', { n })}
    </span>
  );
}

function WorkStep({ d, set, c }: { d: CocDraft; set: Set; c: Allocation }) {
  const occ = COC_OCCUPATIONS[d.occupation];
  const own: readonly CocSkill[] = [...occ.skills, ...d.extra];
  const budget = cocWorkPoints(d.occupation, c.scores);
  const credit = d.work.credit ?? 0;
  const free = COC_SKILL_KEYS.filter((k) => k !== 'credit' && !own.includes(k));
  const spread = () =>
    set({
      work: {
        credit,
        ...spreadPoints(budget - credit, own, (k) => cocSkillBase(k, c.scores)),
      },
      hobby: {},
    });
  return (
    <div className="stack">
      <p className="muted small">
        {t('chargenInvWorkHint', {
          min: occ.credit[0],
          max: occ.credit[1],
          n: occ.free,
          cap: COC_SKILL_CAP,
        })}
      </p>
      <div className="row">
        <button type="button" className="secondary" onClick={spread}>
          {t('chargenInvSpread')}
        </button>
        <PointsLeft n={budget - sumPoints(d.work)} />
      </div>
      <PointTable
        keys={['credit', ...own]}
        c={{ ...c, hobby: {} }}
        points={d.work}
        onChange={(work) => set({ work })}
        extra={d.extra}
        onRemove={(k) =>
          set({ extra: d.extra.filter((x) => x !== k), work: { ...d.work, [k]: 0 } })
        }
      />
      {d.extra.length < occ.free && (
        <label className="field">
          <span>{t('chargenInvAdd')}</span>
          <select
            value=""
            onChange={(e) => set({ extra: [...d.extra, e.target.value as CocSkill] })}
          >
            <option value="">{t('chargenInvAddPick')}</option>
            {free.map((k) => (
              <option key={k} value={k}>
                {tr(COC_SKILLS[k].name)}
              </option>
            ))}
          </select>
        </label>
      )}
    </div>
  );
}

function HobbyStep({ d, set, c }: { d: CocDraft; set: Set; c: Allocation }) {
  return (
    <div className="stack">
      <p className="muted small">{t('chargenInvHobbyHint', { cap: COC_SKILL_CAP })}</p>
      <PointsLeft n={cocHobbyPoints(c.scores) - sumPoints(d.hobby)} />
      <PointTable
        keys={COC_SKILL_KEYS.filter((k) => k !== 'credit')}
        c={c}
        points={d.hobby}
        onChange={(hobby) => set({ hobby })}
      />
    </div>
  );
}

function CocSummary({ d, scores }: { d: CocDraft; scores: CocScores }) {
  const bonus = cocDamageBonus(scores);
  return (
    <div className="chargen-summary" data-testid="chargen-summary">
      <p>{d.occupationName.trim() || tr(COC_OCCUPATIONS[d.occupation].name)}</p>
      <DerivedStats templateId="coc7" values={cocDerived(scores, d.age)} />
      <p className="small">
        {t('chargenInvDamage', { n: bonus ? diceExpr(bonus) : '0' })} ·{' '}
        {t(cocBestLuck(d.age) ? 'chargenInvLuckYoung' : 'chargenInvLuck')}
      </p>
      <p className="muted small">{t('chargenSummaryHint')}</p>
    </div>
  );
}

/** Geführte Erstellung Call of Cthulhu; Server prüft und würfelt das Glück. */
export function CocWizard({ onDone }: { onDone: () => void }) {
  const [d, setD] = useState<CocDraft>(initial);
  const set: Set = (patch) => setD((prev) => ({ ...prev, ...patch }));
  const mayRoll = useAllowed('dice');
  const start = statScores(COC_STATS, d.stats);
  const age = start && ageChoice(d, start);
  // Punkte und abgeleitete Werte zählen erst nach den Altersfolgen.
  const scores = age && cocAgedScores(age);
  const c: Allocation | null = scores && {
    occupation: d.occupation,
    scores,
    work: d.work,
    hobby: d.hobby,
  };

  const steps = [
    {
      key: 'stats',
      title: t('chargenInvStepStats'),
      done: start !== null,
      view: (
        <StatPicker
          rules={COC_STATS}
          d={d.stats}
          set={(patch) =>
            setD((prev) => ({ ...prev, ageLoss: null, stats: { ...prev.stats, ...patch } }))
          }
          label={(k) => statLabel('coc7', k)}
          rollHint={t('chargenCocRollHint')}
        />
      ),
    },
    {
      key: 'age',
      title: t('chargenInvAge'),
      done: ageDone(age, mayRoll),
      view: start && <AgeStep d={d} set={set} scores={start} />,
    },
    {
      key: 'job',
      title: t('chargenInvStepJob'),
      done: d.occupation !== 'custom' || d.occupationName.trim() !== '',
      view: scores && <OccupationStep d={d} set={set} scores={scores} />,
    },
    {
      key: 'work',
      title: t('chargenInvStepWork'),
      done: c !== null && cocWorkValid(c),
      view: c && <WorkStep d={d} set={set} c={c} />,
    },
    {
      key: 'hobby',
      title: t('chargenInvStepHobby'),
      done: c !== null && cocHobbyValid(c),
      view: c && <HobbyStep d={d} set={set} c={c} />,
    },
    {
      key: 'person',
      title: t('chargenInvStepPerson'),
      done: true,
      view: (
        <TextInput
          label={t('chargenInvResidence')}
          value={d.residence}
          onChange={(residence) => set({ residence })}
        />
      ),
    },
    {
      key: 'summary',
      title: t('chargenStepSummary'),
      done: true,
      view: scores && <CocSummary d={d} scores={scores} />,
    },
  ];

  const create = (name: string, ownerPlayerId: string | null) => {
    if (!c || !age) return;
    const choice: CocChoice = {
      system: 'coc7',
      method: d.stats.method,
      ...c,
      // Ausgangswerte: Die Altersfolgen rechnet der Server selbst.
      scores: age.scores,
      age: age.age,
      ...(age.ageLoss ? { ageLoss: age.ageLoss } : {}),
      ...(age.eduRoll ? { eduRoll: [...age.eduRoll] } : {}),
      ...(d.occupation === 'custom' ? { occupationName: d.occupationName.trim() } : {}),
      ...(d.residence.trim() ? { residence: d.residence.trim() } : {}),
    };
    send({ type: 'character.buildInvestigator', name, ownerPlayerId, choice, lang });
    onDone();
  };

  return (
    <WizardShell
      steps={steps}
      note={t('chargenCocUnofficial')}
      onCreate={create}
      onCancel={onDone}
    />
  );
}
