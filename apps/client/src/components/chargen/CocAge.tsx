import {
  COC_AGE,
  ageLossTotal,
  cocAgeRule,
  cocAgeValid,
  cocAgedScores,
  eduRollExpression,
  suggestAgeLoss,
  type AgeChoice,
  type AgeLoss,
  type CocScores,
} from '@vtt/shared';
import { t } from '../../i18n';
import { useAllowed } from '../../lib/rights';
import { AgeInput, ageOk, statLabel } from './InvFields';
import { useAbilityRoll } from './StepAbilities';

/** Alter und seine Folgen im Assistenten. */
export interface AgeDraft {
  age: number;
  /** Selbst verteilter Abzug, null = Vorschlag. */
  ageLoss: AgeLoss | null;
  /** Bildungswurf mit dem Ausdruck, für den er gilt. */
  edu: { expression: string; roll: number[] } | null;
}

export const initialAge: AgeDraft = { age: COC_AGE.start, ageLoss: null, edu: null };

/** Altersfolgen für den Server; null = Alter außerhalb der Grenzen. */
export function ageChoice(d: AgeDraft, scores: CocScores): AgeChoice | null {
  if (!ageOk(d.age, COC_AGE)) return null;
  const expression = eduRollExpression(d.age);
  return {
    scores,
    age: d.age,
    ageLoss: d.ageLoss ?? suggestAgeLoss(scores, d.age),
    ...(expression && d.edu?.expression === expression ? { eduRoll: d.edu.roll } : {}),
  };
}

/** Schritt fertig? Der Bildungswurf gehört dazu, außer Würfeln ist gesperrt. */
export const ageDone = (c: AgeChoice | null, mayRoll: boolean): boolean =>
  c !== null && cocAgeValid(c) && (!mayRoll || !eduRollExpression(c.age) || !!c.eduRoll);

const signed = (from: number, to: number) => (from === to ? `${to}` : `${from} → ${to}`);

function EduRoll({ c, set }: { c: AgeChoice; set: (patch: Partial<AgeDraft>) => void }) {
  const mayRoll = useAllowed('dice');
  const expression = eduRollExpression(c.age);
  const { roll, waiting } = useAbilityRoll(
    (values) => set({ edu: { expression, roll: values } }),
    expression,
    t('chargenEduLabel'),
  );
  const { checks } = cocAgeRule(c.age);
  // Der alte Wurf gilt nicht mehr, sobald neu gewürfelt wird.
  const reroll = () => {
    set({ edu: null });
    roll();
  };
  return (
    <>
      <p className="muted small">{t('chargenEduHint', { n: checks })}</p>
      <div className="row">
        <button type="button" onClick={reroll} disabled={waiting || !mayRoll}>
          {waiting ? t('chargenRollWait') : t('chargenEduRoll')}
        </button>
        {!mayRoll && <span className="muted">{t('diceOff')}</span>}
        <span role="status">
          {c.eduRoll &&
            t('chargenEduResult', {
              dice: c.eduRoll.filter((_, i) => i % 2 === 0).join(', '),
              edu: cocAgedScores(c).edu,
            })}
        </span>
      </div>
    </>
  );
}

export function AgeStep({
  d,
  set,
  scores,
}: {
  d: AgeDraft;
  set: (patch: Partial<AgeDraft>) => void;
  scores: CocScores;
}) {
  const c = ageChoice(d, scores);
  const age = (
    <AgeInput value={d.age} range={COC_AGE} onChange={(n) => set({ age: n, ageLoss: null })} />
  );
  if (!c) return <div className="stack">{age}</div>;
  const rule = cocAgeRule(c.age);
  const loss = c.ageLoss ?? {};
  const total = ageLossTotal(scores, c.age);
  const left = total - Object.values(loss).reduce((s, n) => s + n, 0);
  const after = cocAgedScores(c);
  return (
    <div className="stack">
      {age}
      {total > 0 && (
        <>
          <p className="muted small">{t('chargenAgeLossHint', { n: total })}</p>
          <p className={left === 0 ? 'muted' : 'error-text'} aria-live="polite">
            {t('chargenPointsLeft', { n: left })}
          </p>
          <div className="chargen-skill-points">
            {rule.from.map((k) => (
              <div key={k}>
                <span>{statLabel('coc7', k)}</span>
                <input
                  type="number"
                  className="chargen-points"
                  aria-label={t('chargenAgeLossFor', { name: statLabel('coc7', k) })}
                  min={0}
                  step={5}
                  value={loss[k] ?? 0}
                  onChange={(e) =>
                    set({
                      ageLoss: { ...loss, [k]: Math.max(0, Math.trunc(Number(e.target.value))) },
                    })
                  }
                />
                <strong data-testid={`aged-${k}`}>{after[k]}</strong>
              </div>
            ))}
          </div>
        </>
      )}
      {rule.checks > 0 && <EduRoll key={rule.checks} c={c} set={set} />}
      <p className="chargen-stats wrap">
        <span>
          {statLabel('coc7', 'app')}{' '}
          <strong data-testid="aged-app">{signed(scores.app, after.app)}</strong>
        </span>
        <span>
          {statLabel('coc7', 'edu')}{' '}
          <strong data-testid="aged-edu">{signed(scores.edu, after.edu)}</strong>
        </span>
      </p>
      <p className="muted small">{t('chargenInvAgeHint')}</p>
    </div>
  );
}
