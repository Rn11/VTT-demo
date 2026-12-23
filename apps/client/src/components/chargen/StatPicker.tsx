import { statsValid, type InvMethod, type StatRules } from '@vtt/shared';
import { t, type TextKey } from '../../i18n';
import { useAllowed } from '../../lib/rights';
import { assignSlot } from './draft';
import { useAbilityRoll } from './StepAbilities';

/** Werte eines Ermittlers bzw. Agenten: gewürfelt, fester Wertesatz oder Punkte. */
export interface StatDraft<K extends string> {
  method: InvMethod;
  /** Gewürfelte Werte (schon umgerechnet), null = noch nicht gewürfelt. */
  rolled: number[] | null;
  /** Gewählter Wertesatz. */
  array: number;
  /** order[i] erhält den i-ten Wert der Reihe. */
  order: K[];
  points: Record<K, number>;
}

const METHODS: readonly [InvMethod, TextKey][] = [
  ['roll', 'chargenInvMethodRoll'],
  ['standard', 'chargenInvMethodStandard'],
  ['points', 'chargenInvMethodPoints'],
];

export function initialStats<K extends string>(rules: StatRules<K>): StatDraft<K> {
  const start = Object.fromEntries(rules.keys.map((k) => [k, rules.min(k)])) as Record<K, number>;
  return { method: 'roll', rolled: null, array: 0, order: [...rules.keys], points: start };
}

const poolOf = <K extends string>(
  rules: StatRules<K>,
  d: StatDraft<K>,
): readonly number[] | null => (d.method === 'roll' ? d.rolled : rules.arrays[d.array]!);

/** Fertige Werte; null = noch nicht vollständig. */
export function statScores<K extends string>(
  rules: StatRules<K>,
  d: StatDraft<K>,
): Record<K, number> | null {
  if (d.method === 'points') return statsValid(rules, 'points', d.points) ? d.points : null;
  const pool = poolOf(rules, d);
  if (!pool) return null;
  return Object.fromEntries(d.order.map((k, i) => [k, pool[i]!])) as Record<K, number>;
}

const spent = <K extends string>(d: StatDraft<K>): number =>
  Object.values<number>(d.points).reduce((s, n) => s + n, 0);

export function StatPicker<K extends string>({
  rules,
  d,
  set,
  label,
  rollHint,
}: {
  rules: StatRules<K>;
  d: StatDraft<K>;
  set: (patch: Partial<StatDraft<K>>) => void;
  label: (k: K) => string;
  rollHint: string;
}) {
  const mayRoll = useAllowed('dice');
  const { roll, waiting } = useAbilityRoll(
    (sums) => {
      const values = rules.fromRoll(sums);
      const rolled = rules.ordered ? values : [...values].sort((a, b) => b - a);
      set({ rolled, order: [...rules.keys] });
    },
    rules.rollExpression,
    t('chargenInvRollLabel'),
  );
  // Alter Wurf gilt ab jetzt nicht mehr: erst mit dem neuen Ergebnis geht es weiter.
  const reroll = () => {
    set({ rolled: null });
    roll();
  };
  const pool = poolOf(rules, d);
  const left = rules.budget - spent(d);
  const fixed = d.method === 'roll' && rules.ordered;

  const cell = (k: K) => {
    if (d.method === 'points')
      return (
        <input
          type="number"
          className="chargen-points"
          aria-label={label(k)}
          min={rules.min(k)}
          max={rules.max}
          step={rules.step}
          value={d.points[k]}
          onChange={(e) => set({ points: { ...d.points, [k]: Number(e.target.value) } })}
        />
      );
    if (!pool) return <span className="muted">–</span>;
    const slot = d.order.indexOf(k);
    if (fixed) return <strong>{pool[slot]}</strong>;
    return (
      <select
        aria-label={label(k)}
        value={slot}
        onChange={(e) => set({ order: assignSlot(d.order, k, Number(e.target.value)) })}
      >
        {pool.map((v, i) => (
          <option key={i} value={i}>
            {v}
          </option>
        ))}
      </select>
    );
  };

  return (
    <div className="stack">
      <div className="chargen-methods" role="radiogroup" aria-label={t('chargenInvStepStats')}>
        {METHODS.map(([m, text]) => (
          <label key={m} className="check">
            <input
              type="radio"
              name="inv-method"
              checked={d.method === m}
              onChange={() => set({ method: m, order: [...rules.keys] })}
            />
            {t(text)}
          </label>
        ))}
      </div>
      {d.method === 'roll' && (
        <>
          <p className="muted small">{rollHint}</p>
          <div className="row">
            <button type="button" onClick={reroll} disabled={waiting || !mayRoll}>
              {waiting ? t('chargenRollWait') : t('chargenRoll')}
            </button>
            {!mayRoll && <span className="muted">{t('diceOff')}</span>}
          </div>
        </>
      )}
      {d.method === 'standard' && rules.arrays.length > 1 && (
        <label className="field">
          <span>{t('chargenInvArray')}</span>
          <select value={d.array} onChange={(e) => set({ array: Number(e.target.value) })}>
            {rules.arrays.map((a, i) => (
              <option key={i} value={i}>
                {a.join(', ')}
              </option>
            ))}
          </select>
        </label>
      )}
      {d.method === 'points' && (
        <p className={left < 0 ? 'error-text' : 'muted'} aria-live="polite">
          {t('chargenPointsLeft', { n: left })}
        </p>
      )}
      <table className="chargen-scores">
        <tbody>
          {rules.keys.map((k) => (
            <tr key={k}>
              <th>{label(k)}</th>
              <td data-testid={`stat-${k}`}>{cell(k)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
