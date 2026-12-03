import { useShallow } from 'zustand/react/shallow';
import { damagedTargets, type AttackOutcome, type AttackResult } from '@vtt/shared';
import { useGame } from '../lib/store';
import { diceExpr, t, type TextKey } from '../i18n';
import { RolledDie } from './DieIcon';
import { HpButtons } from './HpQuick';

const OUTCOME: Record<AttackOutcome, { key: TextKey; cls: string }> = {
  crit: { key: 'attackCrit', cls: 'success' },
  hit: { key: 'attackHit', cls: 'success' },
  miss: { key: 'attackMiss', cls: 'failure' },
  unknown: { key: 'attackUnknown', cls: '' },
};

/** Angriff im Protokoll: Ziele mit Treffer/Daneben, Schadenswurf und (SL) Knöpfe zum Anwenden. */
export function AttackLog({ attack }: { attack: AttackResult }) {
  const hitIds = damagedTargets(attack).map((x) => x.tokenId);
  // SL wendet Schaden auf die getroffenen, noch vorhandenen Figuren mit LP an.
  const applyIds = useGame(
    useShallow((s) =>
      s.me?.role === 'gm'
        ? hitIds.filter((id) => {
            const tok = s.tokens[id];
            return !!tok && (tok.hp !== null || tok.hpMax !== null);
          })
        : [],
    ),
  );
  const dmg = attack.damage;
  return (
    <div className="attack-log" data-testid="attack-log">
      <ul className="attack-targets">
        {attack.targets.map((x) => (
          <li key={x.tokenId}>
            🎯 {x.name}
            {x.ac !== null && <span className="muted"> ({t('attackAc', { ac: x.ac })})</span>}{' '}
            <span className={`outcome ${OUTCOME[x.outcome].cls}`} data-testid="attack-outcome">
              {t(OUTCOME[x.outcome].key)}
            </span>
          </li>
        ))}
      </ul>
      {dmg && (
        <div className="attack-damage">
          <span className="muted">
            {t(attack.crit ? 'attackDamageCrit' : 'attackDamage')} {diceExpr(dmg.expression)}:
          </span>{' '}
          {dmg.terms.map((term, i) =>
            term.type === 'dice'
              ? term.rolls.map((d, j) => (
                  <RolledDie key={`${i}-${j}`} sides={term.sides} value={d.value} kept={d.kept} />
                ))
              : null,
          )}
          <strong className="roll-total" data-testid="attack-damage">
            {dmg.total}
          </strong>
          {applyIds.length > 0 && dmg.total > 0 && (
            <div className="msg-hp">
              <HpButtons ids={applyIds} amount={dmg.total} compact />
            </div>
          )}
        </div>
      )}
    </div>
  );
}
