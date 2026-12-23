import { useShallow } from 'zustand/react/shallow';
import {
  applyDefense,
  damagedTargets,
  type AdvantageSource,
  type AttackAdvantage,
  type AttackOutcome,
  type AttackTarget,
  type SituationSource,
  type AttackResult,
} from '@vtt/shared';
import { useGame } from '../lib/store';
import { diceExpr, t, type TextKey } from '../i18n';
import { RolledDie } from './DieIcon';
import { HpButtons } from './HpQuick';
import { DuelDamageNotes, DuelNotes } from './DuelLog';
import { MbNotes } from './MbLog';
import { DefenseTag, damageTypeName } from './DamageType';

const MODE: Record<AttackAdvantage['mode'], TextKey> = {
  advantage: 'advAdvantage',
  disadvantage: 'advDisadvantage',
  normal: 'advAutoNormal',
};

const SITUATION: Record<SituationSource['reason'], TextKey> = {
  longRange: 'advLongRange',
  enemyClose: 'advEnemyClose',
  dodge: 'advDodge',
  help: 'advHelp',
  unseenTarget: 'advUnseenTarget',
  unseenAttacker: 'advUnseenAttacker',
  exhaustion: 'advExhaustion',
};

function sourceText(x: AdvantageSource): string {
  if (!('side' in x)) return t(SITUATION[x.reason]);
  return t(x.side === 'attacker' ? 'advSelf' : 'advTarget', {
    condition: t(`cond_${x.condition}` as TextKey),
  });
}

const COVER: Record<NonNullable<AttackTarget['cover']>, TextKey> = {
  half: 'coverHalf',
  threeQuarters: 'coverThreeQuarters',
};

/** Vorteil/Nachteil aus Zuständen: Modus und Gründe („Nachteil: selbst vergiftet“). */
function AdvantageNote({ adv }: { adv: AttackAdvantage }) {
  if (!adv.sources.length) return null;
  const reasons = adv.sources.map(sourceText).join(', ');
  return (
    <div className="roll-note" data-testid="attack-advantage">
      {t(MODE[adv.mode])}: {reasons}
    </div>
  );
}

const OUTCOME: Record<AttackOutcome, { key: TextKey; cls: string }> = {
  crit: { key: 'attackCrit', cls: 'success' },
  hit: { key: 'attackHit', cls: 'success' },
  miss: { key: 'attackMiss', cls: 'failure' },
  unknown: { key: 'attackUnknown', cls: '' },
};

/** Angriff im Protokoll: Ziele mit Treffer/Daneben, Schadenswurf und (SL) Knöpfe zum Anwenden. */
export function AttackLog({ messageId, attack }: { messageId: string; attack: AttackResult }) {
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
  // Panzerung kennt nur die SL; ein Prozentangriff trifft immer nur eine Figur.
  const armor = attack.targets.find((x) => x.outcome !== 'miss')?.armor ?? 0;
  // Mörk Borg: Die Ansage hat noch kein Ergebnis, das steht am Abwehrwurf.
  const announced = attack.mb?.open !== undefined;
  const net = dmg ? Math.max(0, dmg.total - armor) : 0;
  return (
    <div className="attack-log" data-testid="attack-log">
      {attack.kind && (
        <div className="roll-note" data-testid="attack-kind">
          {t(attack.kind === 'melee' ? 'attackMelee' : 'attackRanged')}
        </div>
      )}
      {attack.advantage && <AdvantageNote adv={attack.advantage} />}
      {attack.duel && <DuelNotes duel={attack.duel} won={attack.targets[0]?.outcome === 'hit'} />}
      {attack.mb && <MbNotes mb={attack.mb} />}
      <ul className="attack-targets">
        {attack.targets.map((x, i) => (
          <li key={x.tokenId}>
            🎯 {x.name}
            {x.ac !== null && <span className="muted"> ({t('attackAc', { ac: x.ac })})</span>}
            {x.cover && (
              <span className="muted" data-testid="attack-cover">
                {' '}
                🧱 {t(COVER[x.cover])}
              </span>
            )}
            {x.shield && (
              <span className="muted" data-testid="attack-shield">
                {' '}
                🛡 {t('attackShield')}
              </span>
            )}{' '}
            {!announced && (
              <span className={`outcome ${OUTCOME[x.outcome].cls}`} data-testid="attack-outcome">
                {t(
                  attack.duel?.maneuver && i === 0
                    ? x.outcome === 'miss'
                      ? 'maneuverFailed'
                      : 'maneuverDone'
                    : OUTCOME[x.outcome].key,
                )}
              </span>
            )}
            {!!x.armor && (
              <span className="muted" data-testid="attack-armor">
                {' '}
                🛡 {t('duelArmor', { n: x.armor })}
              </span>
            )}
            {dmg && x.outcome !== 'miss' && x.defense && (
              <>
                <DefenseTag defense={x.defense} />
                <span className="muted" data-testid="defense-damage">
                  {' '}
                  → {applyDefense(dmg.total, x.defense)}
                </span>
              </>
            )}
          </li>
        ))}
      </ul>
      {dmg && (
        <div className="attack-damage">
          <span className="muted">
            {t(attack.crit && !attack.duel && !attack.mb ? 'attackDamageCrit' : 'attackDamage')}{' '}
            {diceExpr(dmg.expression)}
            {attack.mb?.doubled && ' × 2'}
            {attack.damageType && (
              <span data-testid="damage-type"> ({damageTypeName(attack.damageType)})</span>
            )}
            :
          </span>{' '}
          {dmg.terms.map((term, i) =>
            term.type === 'dice'
              ? [
                  ...term.rolls.map((d, j) => (
                    <RolledDie key={`${i}-${j}`} sides={term.sides} die={d} />
                  )),
                  term.factor !== undefined && <span key={`${i}-f`}> × {term.factor} </span>,
                ]
              : null,
          )}
          <strong className="roll-total" data-testid="attack-damage">
            {dmg.total}
          </strong>
          {armor > 0 && (
            <span className="muted" data-testid="attack-net">
              → {net}
            </span>
          )}
          {applyIds.length > 0 && net > 0 && (
            <div className="msg-hp">
              <HpButtons
                ids={applyIds}
                amount={net}
                compact
                damageType={attack.damageType}
                source={messageId}
              />
            </div>
          )}
        </div>
      )}
      {attack.duel && (
        <DuelDamageNotes messageId={messageId} attack={attack} targetIds={applyIds} />
      )}
    </div>
  );
}
