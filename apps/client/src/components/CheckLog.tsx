import { useShallow } from 'zustand/react/shallow';
import {
  checkInfo,
  groupOutcome,
  type AidKind,
  type CheckOutcome,
  type CheckResult,
  type CheckTarget,
  type DoorDeed,
  type SpellCheck,
  mishapText,
  mbCatastropheText,
  type MbPowerResult,
  germanExpression,
} from '@vtt/shared';
import { useGame } from '../lib/store';
import { canRollCheck, rollChecks } from '../lib/check';
import { lang, sheetText, t, type TextKey } from '../i18n';
import { RolledDie } from './DieIcon';
import { LuckTag } from './LuckReroll';
import { RollButtons } from './RollButtons';
import { SanityLine } from './SanityLine';
import { PercentTag, tensText } from './PercentRoll';

const OUTCOME: Record<CheckOutcome, { key: TextKey; cls: string }> = {
  pending: { key: 'checkPending', cls: '' },
  success: { key: 'checkSuccess', cls: 'success' },
  fail: { key: 'checkFail', cls: 'failure' },
  rolled: { key: 'checkRolled', cls: '' },
};

/** Probe an Tür, Truhe oder Falle: Überschrift; beim Suchen heißt Erfolg „gefunden“. */
const DEED: Record<DoorDeed, TextKey> = {
  pick: 'deedPick',
  force: 'deedForce',
  search: 'deedSearch',
  disarm: 'deedDisarm',
};
/** Hilfe am Verletzten. */
const TREAT: Record<AidKind, TextKey> = {
  firstAid: 'aidFirstAid',
  medicine: 'aidMedicine',
  stabilize: 'aidStabilize',
  kit: 'aidKit',
};
const FOUND: Partial<Record<CheckOutcome, TextKey>> = {
  success: 'deedFound',
  fail: 'deedFoundNothing',
};

/** Folgen einer Zauberprobe: verdoppelt, bis zur Rast weg, Missgeschick. */
function SpellResult({ spell }: { spell: SpellCheck }) {
  return (
    <div className="small" data-testid="spell-result">
      {spell.crit && <div>✨ {t('sdCrit')}</div>}
      {spell.scroll && <div>📜 {t('scrollGone')}</div>}
      {spell.lost && <div>🔒 {t(spell.lost === 'penance' ? 'sdLostPenance' : 'sdLostRest')}</div>}
      {spell.mishap && (
        <div data-testid="spell-mishap">
          💥 <strong>{t('sdMishap', { n: spell.mishap.n })}</strong>{' '}
          {mishapText(spell.mishap, lang)}
        </div>
      )}
    </div>
  );
}

/** Folgen einer Kraft (Mörk Borg): verdoppelt, TP-Verlust, Katastrophe. */
function PowerResult({ power }: { power: MbPowerResult }) {
  return (
    <div className="small" data-testid="power-result">
      {power.crit && <div>✨ {t('sdCrit')}</div>}
      {power.loss !== undefined && <div>🩸 {t('mbPowerLoss', { n: power.loss })}</div>}
      {power.catastrophe !== undefined && (
        <div data-testid="power-catastrophe">
          💥 <strong>{t('mbCatastrophe', { n: power.catastrophe })}</strong>{' '}
          {mbCatastropheText(power.catastrophe, lang)}
        </div>
      )}
    </div>
  );
}

interface Props {
  messageId: string;
  check: CheckResult;
  /** Gespeicherter Feldname (deutsch) als Rückfall. */
  label: string;
}

function TargetRoll({ x }: { x: CheckTarget }) {
  if (!x.roll) return null;
  return (
    <>
      {x.roll.terms.flatMap((term, n) =>
        term.type === 'dice'
          ? term.rolls.map((r, i) => <RolledDie key={`${n}-${i}`} sides={term.sides} die={r} />)
          : [],
      )}
      <strong className="roll-total" data-testid="check-total">
        {x.roll.total}
      </strong>
      {x.target !== undefined && <span className="muted">≤ {x.target}</span>}
    </>
  );
}

/** Angeforderte Probe im Protokoll: Feld, SG, Ergebnisse je Charakter, Würfelknöpfe. */
export function CheckLog({ messageId, check, label }: Props) {
  useGame((s) => s.sheetTemplates); // Feldnamen eigener Vorlagen können sich ändern
  const isGm = useGame((s) => s.me?.role === 'gm');
  const mayRoll = useGame(
    useShallow((s) => check.targets.filter((x) => canRollCheck(s, x)).map((x) => x.characterId)),
  );
  const field = checkInfo(check.templateId, check.field);
  const percent = !!field?.percent;
  const name = sheetText(field?.label ?? label);
  const group = check.group ? groupOutcome(check.targets) : null;
  const open = check.targets.filter((x) => x.outcome === 'pending').map((x) => x.characterId);

  return (
    <div className="attack-log check-log" data-testid="check-log">
      <div className="check-head">
        <strong>
          {check.wound ? (
            <>🩸 {t(check.wound === 'awake' ? 'logConAwake' : 'logConDying')}</>
          ) : check.spell ? (
            <>🔮 {t('sdCastTitle', { name: check.spell.name, tier: check.spell.tier })}</>
          ) : check.scroll ? (
            <>📜 {t('scrollReadTitle', check.scroll)}</>
          ) : check.power ? (
            <>🔮 {t('mbPowerTitle', { name: check.power.name })}</>
          ) : check.treat ? (
            <>
              🩹 {t(TREAT[check.treat])}: {check.aid}
            </>
          ) : check.aid !== undefined ? (
            <>🩹 {t('sdStabilize', { name: check.aid })}</>
          ) : check.deed ? (
            <>
              {check.deed === 'search' ? '🔍' : '🔒'} {t(DEED[check.deed])}
              {field && ` (${name})`}
            </>
          ) : (
            <>🎯 {t('checkRequested', { name })}</>
          )}
        </strong>
        <span className="small muted">
          {check.dc !== undefined && (
            <> · {check.power ? t('mbDr', { dr: check.dc }) : t('checkDc', { dc: check.dc })}</>
          )}
          {check.dcHidden && !isGm && <> · {t('checkDcHidden')}</>}
          {check.dcHidden && isGm && <> · {t('checkDcSecret')}</>}
          {percent && <> · {t('checkPercent')}</>}
          {check.blind && <> · 🔒 {t('checkBlind')}</>}
          {check.group && <> · {t('checkGroup')}</>}
          {check.tens !== undefined && <> · {tensText(check.tens)}</>}
          {check.stress && <> · {t(`stress_${check.stress}`)}</>}
          {check.sanity && (
            <>
              {' · '}
              {t('sanityLossShort', {
                loss: `${germanExpression(check.sanity.success)}/${germanExpression(check.sanity.fail)}`,
              })}
            </>
          )}
        </span>
      </div>
      <ul className="attack-targets">
        {check.targets.map((x) => (
          <li key={x.characterId} data-testid="check-target">
            {x.name}
            {x.secret && <span className="muted"> ({t('checkNpc')})</span>} <TargetRoll x={x} />
            <span className={`outcome ${OUTCOME[x.outcome].cls}`} data-testid="check-outcome">
              {t((check.deed === 'search' && FOUND[x.outcome]) || OUTCOME[x.outcome].key)}
            </span>
            <LuckTag roll={x.roll} />
            <PercentTag roll={x.roll} />
            <SanityLine messageId={messageId} templateId={check.templateId} x={x} />
            {mayRoll.includes(x.characterId) && (
              <RollButtons
                label={t('checkRoll')}
                plain={percent}
                testId="check-roll"
                onRoll={(mode) => rollChecks(messageId, [x.characterId], mode)}
              />
            )}
          </li>
        ))}
      </ul>
      {check.spell && <SpellResult spell={check.spell} />}
      {check.scroll && (
        <div className="small" data-testid="scroll-result">
          {t(check.targets[0]?.outcome === 'success' ? 'scrollReady' : 'scrollGone')}
        </div>
      )}
      {check.power && <PowerResult power={check.power} />}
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
