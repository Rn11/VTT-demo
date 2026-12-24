import { useEffect, useRef, useState } from 'react';
import {
  ABILITY_ROLL_EXPRESSION,
  ABILITY_SHORT,
  ASI_ABILITIES,
  POINT_BUY_BUDGET,
  POINT_BUY_MAX,
  POINT_BUY_MIN,
  abilityModifier,
  finalScores,
  pointBuySpent,
  scoresFromRoll,
  signed,
  type AbilityMethod,
  type AsiAbility,
  type Scores,
} from '@vtt/shared';
import { send } from '../../lib/socket';
import { useAllowed } from '../../lib/rights';
import { useGame } from '../../lib/store';
import { useBook } from '../../lib/book';
import { t } from '../../i18n';
import { assignSlot, baseScores, poolOf, suggestOrder, type AbilityDraft } from './draft';
import { tr, type StepProps } from './StepsBasics';

const METHODS: readonly [AbilityMethod, Parameters<typeof t>[0]][] = [
  ['standard', 'chargenMethodStandard'],
  ['pointBuy', 'chargenMethodPointBuy'],
  ['roll', 'chargenMethodRoll'],
];
const ROLL_TIMEOUT_MS = 8000;

/**
 * Würfeln läuft auf dem Server (öffentlich im Protokoll); das Ergebnis kommt als eigene
 * Würfelnachricht zurück und wird hier erkannt.
 */
export function useAbilityRoll(
  onRolled: (values: number[]) => void,
  expression: string = ABILITY_ROLL_EXPRESSION,
  label: string = t('chargenRollLabel'),
) {
  const messages = useGame((s) => s.messages);
  const me = useGame((s) => s.me);
  const before = useRef<Set<string> | null>(null);
  const handler = useRef(onRolled);
  handler.current = onRolled;
  const [waiting, setWaiting] = useState(false);
  const author = me?.role === 'gm' ? 'gm' : me?.playerId;

  useEffect(() => {
    if (!before.current) return;
    const seen = before.current;
    const hit = messages.find(
      (m) => !seen.has(m.id) && m.authorId === author && m.roll?.expression === expression,
    );
    if (!hit?.roll) return;
    const values = scoresFromRoll(hit.roll);
    if (values.length !== expression.split('+').length) return;
    before.current = null;
    setWaiting(false);
    handler.current(values);
  }, [messages, author, expression]);

  // Kein Ergebnis (Fehler, Verbindung): Knopf wieder freigeben.
  useEffect(() => {
    if (!waiting) return;
    const id = setTimeout(() => {
      before.current = null;
      setWaiting(false);
    }, ROLL_TIMEOUT_MS);
    return () => clearTimeout(id);
  }, [waiting]);

  const roll = () => {
    before.current = new Set(messages.map((m) => m.id));
    setWaiting(true);
    // Die SL würfelt verdeckt, sonst sähen Spieler die Werte ihrer NSC.
    send({ type: 'dice.roll', expression, label, ...(me?.role === 'gm' ? { hidden: true } : {}) });
  };
  return { roll, waiting };
}

interface AbilityProps {
  d: AbilityDraft;
  set: (patch: Partial<AbilityDraft>) => void;
}

function pointBuyOps({ d, set }: AbilityProps) {
  const left = POINT_BUY_BUDGET - pointBuySpent(d.pointBuy);
  const next = (k: AsiAbility, by: number) => ({ ...d.pointBuy, [k]: d.pointBuy[k] + by });
  const can = (k: AsiAbility, by: number) => {
    const n = next(k, by);
    return n[k] >= POINT_BUY_MIN && n[k] <= POINT_BUY_MAX && pointBuySpent(n) <= POINT_BUY_BUDGET;
  };
  const bump = (k: AsiAbility, by: number) => {
    if (can(k, by)) set({ pointBuy: next(k, by) });
  };
  return { left, bump, can };
}

export function StepAbilities({ d, set }: StepProps) {
  const final = finalScores({ ...d, scores: baseScores(d) }, useBook());
  return <AbilityFields d={d} set={set} final={final} finalLabel={t('chargenFinal')} />;
}

/** Attribute verteilen, kaufen oder würfeln; `final` = Werte samt Boni. */
export function AbilityFields({
  d,
  set,
  final,
  finalLabel,
}: AbilityProps & { final: Scores; finalLabel: string }) {
  const book = useBook();
  const { roll, waiting } = useAbilityRoll((pool) =>
    set({ pool, order: suggestOrder(d.cls, book) }),
  );
  const mayRoll = useAllowed('dice');
  const pool = poolOf(d);
  const base = baseScores(d);
  const pb = pointBuyOps({ d, set });

  const cell = (k: AsiAbility) => {
    if (d.method === 'pointBuy')
      return (
        <span className="chargen-stepper">
          <button
            type="button"
            className="secondary"
            aria-label={`${tr(ABILITY_SHORT[k])} −1`}
            disabled={!pb.can(k, -1)}
            onClick={() => pb.bump(k, -1)}
          >
            −
          </button>
          <span className="num" aria-live="polite">
            {base[k]}
          </span>
          <button
            type="button"
            className="secondary"
            aria-label={`${tr(ABILITY_SHORT[k])} +1`}
            disabled={!pb.can(k, 1)}
            onClick={() => pb.bump(k, 1)}
          >
            +
          </button>
        </span>
      );
    if (!pool) return <span className="muted">–</span>;
    return (
      <select
        aria-label={tr(ABILITY_SHORT[k])}
        value={d.order.indexOf(k)}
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
      <div className="chargen-methods" role="radiogroup" aria-label={t('chargenStepAbilities')}>
        {METHODS.map(([m, label]) => (
          <label key={m} className="check">
            <input
              type="radio"
              name="method"
              checked={d.method === m}
              onChange={() => set({ method: m })}
            />
            {t(label)}
          </label>
        ))}
      </div>
      <div className="row">
        {d.method === 'roll' && (
          <button type="button" onClick={roll} disabled={waiting || !mayRoll}>
            {waiting ? t('chargenRollWait') : t('chargenRoll')}
          </button>
        )}
        {d.method !== 'pointBuy' && pool && (
          <button
            type="button"
            className="secondary"
            onClick={() => set({ order: suggestOrder(d.cls, book) })}
          >
            {t('chargenSuggest')}
          </button>
        )}
        {d.method === 'pointBuy' && (
          <span className="muted">{t('chargenPointsLeft', { n: pb.left })}</span>
        )}
        {d.method === 'roll' && !pool && (
          <span className="muted">{t(mayRoll ? 'chargenRollFirst' : 'diceOff')}</span>
        )}
      </div>
      <table className="chargen-scores">
        <tbody>
          {ASI_ABILITIES.map((k) => (
            <tr key={k}>
              <th>{tr(ABILITY_SHORT[k])}</th>
              <td>{cell(k)}</td>
              <td className="muted small">{finalLabel}</td>
              <td data-testid={`chargen-final-${k}`}>
                <strong>{final[k]}</strong> ({signed(abilityModifier(final[k]))})
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
