import { useShallow } from 'zustand/react/shallow';
import {
  applyDefense,
  partsTotal,
  targetParts,
  damagedTargets,
  type AdvantageSource,
  type AttackAdvantage,
  type DamageCut,
  type DamagePart,
  type Defense,
  type Graze,
  type AttackOutcome,
  type AttackTarget,
  type SituationSource,
  type AttackResult,
} from '@vtt/shared';
import { autoBooked } from '../lib/hpLog';
import { useGame } from '../lib/store';
import { diceExpr, t, type TextKey } from '../i18n';
import { RolledDie } from './DieIcon';
import { HpButtons } from './HpQuick';
import { AutoBooked } from './AutoHp';
import { DuelDamageNotes, DuelNotes } from './DuelLog';
import { MbNotes } from './MbLog';
import { DefenseTag, damageTypeName } from './DamageType';
import { ExtraDamage, StrikeButtons } from './StrikeFeatures';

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
  protection: 'advProtection',
  reckless: 'advReckless',
  recklessTarget: 'advRecklessTarget',
  sapped: 'advSapped',
  vexed: 'advVexed',
  shaken: 'advShaken',
  effect: 'advEffect',
  lance: 'advLance',
  packTactics: 'trait_packTactics',
  sunlight: 'trait_sunlight',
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

export const OUTCOME: Record<AttackOutcome, { key: TextKey; cls: string }> = {
  crit: { key: 'attackCrit', cls: 'success' },
  hit: { key: 'attackHit', cls: 'success' },
  miss: { key: 'attackMiss', cls: 'failure' },
  unknown: { key: 'attackUnknown', cls: '' },
};

type Target = { cut?: DamageCut; defense?: Defense };

/** Schaden an einem Ziel nach seinen Reaktionen und seiner Abwehr, jede Art für sich. */
export function afterDefense(attack: AttackResult, target: Target): number {
  const { damageType, extras } = attack;
  const { defense } = target;
  return targetParts(attack, target).reduce((sum, p) => {
    const own = p.damageType === damageType;
    const d = own ? defense : extras?.find((x) => x.damageType === p.damageType)?.defense;
    return sum + applyDefense(p.amount, d);
  }, 0);
}

/** Panzerung kennt nur die SL; ein Prozentangriff trifft immer nur eine Figur. */
const armorOf = (attack: AttackResult): number =>
  attack.targets.find((x) => x.outcome !== 'miss')?.armor ?? 0;

/** Schaden in einer Zahl: nach Panzerung und Reaktionen, samt Zusatzwürfeln (Niederstrecken u. a.). */
export function damageSum(attack: AttackResult): number | null {
  if (!attack.damage) return null;
  const amount = Math.max(0, attack.damage.total - armorOf(attack));
  const hit = damagedTargets(attack);
  // Mehrere Ziele: Der volle Schaden zählt, sobald ihn eines abbekommt.
  const sums = (hit.length ? hit : [undefined]).map((x) =>
    partsTotal(targetParts(attack, x, amount)),
  );
  return Math.max(...sums);
}

/** Wen derselbe Schaden trifft: Reaktionen (Ausweichen, Abwehren) senken ihn je Figur. */
function damageGroups(attack: AttackResult, ids: readonly string[], amount: number) {
  const groups = new Map<string, { ids: string[]; parts: DamagePart[] }>();
  for (const id of ids) {
    const target = attack.targets.find((x) => x.tokenId === id);
    const key = JSON.stringify(target?.cut ?? null);
    const known = groups.get(key);
    if (known) known.ids.push(id);
    else groups.set(key, { ids: [id], parts: targetParts(attack, target, amount) });
  }
  return [...groups.values()].filter((g) => g.parts.length > 0);
}

/** Was Reaktionen am Schaden dieses Ziels änderten: „½“, „−9“. */
function CutTag({ attack, target }: { attack: AttackResult; target: AttackTarget }) {
  const { cut } = target;
  if (!cut || !attack.damage || target.outcome === 'miss') return null;
  const what = [
    ...(cut.less ? [t('attackCutLess', { n: cut.less })] : []),
    ...(cut.half ? [t('attackCutHalf')] : []),
  ];
  return (
    <span className="muted" data-testid="attack-cut">
      {' '}
      ({what.join(', ')}) → {partsTotal(targetParts(attack, target))}
    </span>
  );
}

const useAutoBooked = (messageId: string): string[] =>
  useGame(useShallow((s) => autoBooked(s.messages, messageId)));

/** Streifen: Schaden trotz Fehlschlag; die SL wendet ihn an. */
function GrazeLine(props: {
  messageId: string;
  graze: Graze;
  targets: readonly Pick<AttackTarget, 'tokenId'>[];
}) {
  const { messageId, graze, targets } = props;
  const booked = useAutoBooked(messageId);
  const ids = useGame(
    useShallow((s) =>
      s.me?.role === 'gm'
        ? targets
            .map((x) => x.tokenId)
            .filter((id) => typeof s.tokens[id]?.hp === 'number' && !booked.includes(id))
        : [],
    ),
  );
  return (
    <>
      <div className="attack-damage" data-testid="attack-graze">
        <span className="muted">
          {t('mastery_graze')}
          {graze.damageType && ` (${damageTypeName(graze.damageType)})`}:
        </span>
        <strong className="roll-total">{graze.amount}</strong>
      </div>
      {booked.length > 0 && <AutoBooked />}
      {ids.length > 0 && (
        <div className="msg-hp">
          <HpButtons
            ids={ids}
            amount={graze.amount}
            compact
            damageType={graze.damageType}
            source={messageId}
          />
        </div>
      )}
    </>
  );
}

/** Angriff im Protokoll: Ziele mit Treffer/Daneben, Schadenswurf und (SL) Knöpfe zum Anwenden. */
export function AttackLog({ messageId, attack }: { messageId: string; attack: AttackResult }) {
  const booked = useAutoBooked(messageId);
  const hitIds = damagedTargets(attack)
    .map((x) => x.tokenId)
    .filter((id) => !booked.includes(id));
  // SL wendet Schaden auf die getroffenen, noch vorhandenen Figuren mit LP an.
  const applyIds = useGame(
    useShallow((s) =>
      // Gegenzauber noch offen: Der Schaden ruht.
      s.me?.role === 'gm' && !s.messages.some((m) => m.id === messageId && m.reactions?.saving)
        ? hitIds.filter((id) => {
            const tok = s.tokens[id];
            return !!tok && (tok.hp !== null || tok.hpMax !== null);
          })
        : [],
    ),
  );
  const dmg = attack.damage;
  const armor = armorOf(attack);
  // Mörk Borg: Die Ansage hat noch kein Ergebnis, das steht am Abwehrwurf.
  const announced = attack.mb?.open !== undefined;
  const net = dmg ? Math.max(0, dmg.total - armor) : 0;
  // Niederstrecken u. a.: eigene Würfel, jede Schadensart zählt für sich.
  const extras = dmg ? (attack.extras ?? []) : [];
  const groups = dmg ? damageGroups(attack, applyIds, net) : [];
  return (
    <div className="attack-log" data-testid="attack-log">
      {attack.kind && (
        <div className="roll-note" data-testid="attack-kind">
          {t(attack.kind === 'melee' ? 'attackMelee' : 'attackRanged')}
        </div>
      )}
      {attack.advantage && <AdvantageNote adv={attack.advantage} />}
      {attack.duel && <DuelNotes duel={attack.duel} won={attack.targets[0]?.outcome === 'hit'} />}
      {attack.mb && <MbNotes mb={attack.mb} hit={!!attack.damage} />}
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
            )}
            {!!x.parried && (
              <span className="muted" data-testid="attack-parried">
                {' '}
                ⚔ {t('attackParried', { n: x.parried })}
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
            <CutTag attack={attack} target={x} />
            {dmg && x.outcome !== 'miss' && (x.defense || extras.some((e) => e.defense)) && (
              <>
                {x.defense && <DefenseTag defense={x.defense} />}
                <span className="muted" data-testid="defense-damage">
                  {' '}
                  → {afterDefense(attack, x)}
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
        </div>
      )}
      {extras.map((x) => (
        <ExtraDamage key={x.feature} x={x} />
      ))}
      {attack.graze && (
        <GrazeLine messageId={messageId} graze={attack.graze} targets={attack.targets} />
      )}
      {dmg && booked.length > 0 && <AutoBooked />}
      <StrikeButtons messageId={messageId} attack={attack} />
      {groups.map(({ ids, parts: [first, ...rest] }) => {
        const names = attack.targets.filter((x) => ids.includes(x.tokenId)).map((x) => x.name);
        const label = groups.length > 1 || booked.length > 0 ? names.join(', ') : undefined;
        return (
          <div key={ids.join()} className="msg-hp">
            {label && <span className="muted small">{label}:</span>}
            <HpButtons
              ids={ids}
              amount={first!.amount}
              compact
              damageType={first!.damageType}
              source={messageId}
              extra={rest}
              label={label}
            />
          </div>
        );
      })}
      {attack.duel && (
        <DuelDamageNotes messageId={messageId} attack={attack} targetIds={applyIds} />
      )}
    </div>
  );
}
