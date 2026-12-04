import { useShallow } from 'zustand/react/shallow';
import {
  checkField,
  groupOutcome,
  type Advantage,
  type CheckOutcome,
  type CheckResult,
  type CheckTarget,
} from '@vtt/shared';
import { useGame } from '../lib/store';
import { canRollCheck, rollChecks } from '../lib/check';
import { sheetText, t, type TextKey } from '../i18n';
import { RolledDie } from './DieIcon';

const OUTCOME: Record<CheckOutcome, { key: TextKey; cls: string }> = {
  pending: { key: 'checkPending', cls: '' },
  success: { key: 'checkSuccess', cls: 'success' },
  fail: { key: 'checkFail', cls: 'failure' },
  rolled: { key: 'checkRolled', cls: '' },
};

const MODES: { mode: Advantage; key: TextKey; label: string }[] = [
  { mode: 'advantage', key: 'advAdvantage', label: '▲' },
  { mode: 'disadvantage', key: 'advDisadvantage', label: '▼' },
];

interface Props {
  messageId: string;
  check: CheckResult;
  /** Gespeicherter Feldname (deutsch) als Rückfall. */
  label: string;
}

function TargetRoll({ x }: { x: CheckTarget }) {
  const die = x.roll?.terms.find((term) => term.type === 'dice');
  if (!x.roll) return null;
  return (
    <>
      {die?.type === 'dice' &&
        die.rolls.map((r, i) => (
          <RolledDie key={i} sides={die.sides} value={r.value} kept={r.kept} />
        ))}
      <strong className="roll-total" data-testid="check-total">
        {x.roll.total}
      </strong>
      {x.target !== undefined && <span className="muted">≤ {x.target}</span>}
    </>
  );
}

/** Angeforderte Probe im Protokoll: Feld, SG, Ergebnisse je Charakter, Würfelknöpfe. */
export function CheckLog({ messageId, check, label }: Props) {
  const isGm = useGame((s) => s.me?.role === 'gm');
  const mayRoll = useGame(
    useShallow((s) => check.targets.filter((x) => canRollCheck(s, x)).map((x) => x.characterId)),
  );
  const field = checkField(check.templateId, check.field);
  const percent = !!field?.under;
  const name = sheetText(field?.label ?? label);
  const group = check.group ? groupOutcome(check.targets) : null;
  const open = check.targets.filter((x) => x.outcome === 'pending').map((x) => x.characterId);

  return (
    <div className="attack-log check-log" data-testid="check-log">
      <div className="check-head">
        <strong>🎯 {t('checkRequested', { name })}</strong>
        <span className="small muted">
          {check.dc !== undefined && <> · {t('checkDc', { dc: check.dc })}</>}
          {check.dcHidden && !isGm && <> · {t('checkDcHidden')}</>}
          {check.dcHidden && isGm && <> · {t('checkDcSecret')}</>}
          {percent && <> · {t('checkPercent')}</>}
          {check.blind && <> · 🔒 {t('checkBlind')}</>}
          {check.group && <> · {t('checkGroup')}</>}
        </span>
      </div>
      <ul className="attack-targets">
        {check.targets.map((x) => (
          <li key={x.characterId} data-testid="check-target">
            {x.name}
            {x.secret && <span className="muted"> ({t('checkNpc')})</span>} <TargetRoll x={x} />
            <span className={`outcome ${OUTCOME[x.outcome].cls}`} data-testid="check-outcome">
              {t(OUTCOME[x.outcome].key)}
            </span>
            {mayRoll.includes(x.characterId) && (
              <span className="check-roll">
                <button
                  type="button"
                  className="small"
                  data-testid="check-roll"
                  onClick={() => rollChecks(messageId, [x.characterId])}
                >
                  🎲 {t('checkRoll')}
                </button>
                {!percent &&
                  MODES.map((m) => (
                    <button
                      key={m.mode}
                      type="button"
                      className="small secondary"
                      title={t(m.key)}
                      aria-label={`${t('checkRoll')} (${t(m.key)})`}
                      onClick={() => rollChecks(messageId, [x.characterId], m.mode)}
                    >
                      {m.label}
                    </button>
                  ))}
              </span>
            )}
          </li>
        ))}
      </ul>
      {group && (
        <div className="small" data-testid="check-group">
          {t('checkGroupResult', { n: group.successes, total: group.total })}{' '}
          {group.success !== null && (
            <span className={`outcome ${group.success ? 'success' : 'failure'}`}>
              {t(group.success ? 'checkSuccess' : 'checkFail')}
            </span>
          )}
        </div>
      )}
      {isGm && open.length > 1 && (
        <div className="row save-actions">
          <button
            type="button"
            className="small"
            data-testid="check-roll-all"
            onClick={() => rollChecks(messageId, open)}
          >
            🎲 {t('checkRollAll', { n: open.length })}
          </button>
        </div>
      )}
    </div>
  );
}
