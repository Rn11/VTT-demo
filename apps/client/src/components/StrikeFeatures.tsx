import { useState } from 'react';
import {
  STRIKE_FEATURES,
  freeSlots,
  isOnTurn,
  poolLeft,
  type AttackExtra,
  type AttackFeatures,
  type AttackResult,
  type CasterBoost,
  type StrikeFeature,
} from '@vtt/shared';
import { useSpectator } from '../lib/rights';
import { send } from '../lib/socket';
import { useGame } from '../lib/store';
import { diceExpr, lang, t, type TextKey } from '../i18n';
import { DefenseTag, damageTypeName } from './DamageType';
import { RolledDie } from './DieIcon';

const NAME: Record<AttackExtra['feature'], TextKey> = {
  sneak: 'strikeSneak',
  smite: 'strikeSmite',
  brutal: 'strikeBrutal',
  radiant: 'strikeRadiant',
};

/** Eingesetztes Merkmal mit seinen Würfeln. */
export function ExtraDamage({ x }: { x: AttackExtra }) {
  return (
    <div className="attack-damage" data-testid={`extra-${x.feature}`}>
      <span className="muted">
        + {t(NAME[x.feature])} {diceExpr(x.roll.expression)}
        {x.damageType && ` (${damageTypeName(x.damageType)})`}:
      </span>
      {x.roll.terms.map((term, i) =>
        term.type === 'dice'
          ? term.rolls.map((d, j) => <RolledDie key={`${i}-${j}`} sides={term.sides} die={d} />)
          : null,
      )}
      <strong className="roll-total">{x.roll.total}</strong>
      {x.defense && <DefenseTag defense={x.defense} />}
    </div>
  );
}

/** Gilt das Angebot noch? Spieler nur in derselben Runde, im eigenen Zug nur bis zu dessen Ende. */
function useOfferOpen(f: (Offer & { as: string }) | undefined): boolean {
  const readOnly = useSpectator();
  const isGm = useGame((s) => s.me?.role === 'gm');
  const round = useGame((s) => (s.combat.active ? s.combat.round : undefined));
  // Angriff im eigenen Zug: Mit dem Zugende verfällt das Angebot.
  const over = useGame((s) => {
    const own = s.combat.combatants.find((c) => c.characterId === f?.as);
    return !!f?.ownTurn && !(own && s.combat.active && isOnTurn(s.combat, own));
  });
  return !!f && !readOnly && (isGm || (f.round === round && !over));
}
type Offer = Pick<AttackFeatures, 'round' | 'ownTurn'>;

const BOOSTS = {
  stun: { icon: '✊', pool: 'ki', name: 'boostStun', hint: 'boostStunHint' },
  empower: { icon: '✨', pool: 'sorcery', name: 'boostEmpower', hint: 'boostEmpowerHint' },
} as const;

/** Betäubender Schlag am Treffer bzw. Verstärkter Zauber am Schaden. */
export function BoostButton(props: {
  messageId: string;
  boost: CasterBoost;
  offer: (Offer & { as: string }) | undefined;
}) {
  const { messageId, boost, offer } = props;
  const open = useOfferOpen(offer);
  const left = useGame((s) => {
    const c = offer && s.characters[offer.as];
    return c ? poolLeft(c, BOOSTS[boost].pool) : 0;
  });
  if (!open || left < 1) return null;
  const { icon, name, hint } = BOOSTS[boost];
  return (
    <button
      type="button"
      className="small"
      data-testid={`boost-${boost}`}
      title={t(hint)}
      onClick={() => send({ type: 'caster.boost', messageId, boost, lang })}
    >
      {icon} {t(name)}
    </button>
  );
}

/** Knöpfe am eigenen Treffer: Hinterhältiger Angriff, Göttliches Niederstrecken (mit Platzwahl). */
export function StrikeButtons({ messageId, attack }: { messageId: string; attack: AttackResult }) {
  const f = attack.features;
  const live = useOfferOpen(f);
  const values = useGame((s) => (f ? s.characters[f.as]?.values : undefined));
  const sneaked = useGame(
    (s) => s.combat.active && !!s.combat.combatants.find((c) => c.characterId === f?.as)?.sneaked,
  );
  const [wanted, setWanted] = useState<number | null>(null);
  if (!f || !attack.damage || !live) return null;
  const used = new Set((attack.extras ?? []).map((x) => x.feature));
  const slots = freeSlots(values ?? {}, 1);
  const slot = slots.find((s) => s.level === wanted)?.level ?? slots[0]?.level;
  const may: Record<StrikeFeature, boolean> = {
    sneak: !!f.sneak && !sneaked,
    smite: !!f.smite && slot !== undefined,
  };
  const open = STRIKE_FEATURES.filter((x) => may[x] && !used.has(x));
  if (!open.length && !f.stun && !f.empower) return null;
  const strike = (feature: StrikeFeature) =>
    send({
      type: 'feature.strike',
      messageId,
      feature,
      ...(feature === 'smite' && slot ? { slot } : {}),
    });
  return (
    <div className="reaction-offers" data-testid="strike-features">
      {open.map((feature) => (
        <button
          key={feature}
          type="button"
          className="small"
          data-testid={`strike-${feature}`}
          title={t(`${NAME[feature]}Hint` as TextKey)}
          onClick={() => strike(feature)}
        >
          {feature === 'sneak' ? '🗡' : '✨'} {t(NAME[feature])}
          {feature === 'sneak' && ` ${diceExpr(`+${f.sneak}d6`)}`}
        </button>
      ))}
      {open.includes('smite') && (
        <select
          aria-label={t('strikeSlot')}
          data-testid="strike-slot"
          value={slot}
          onChange={(e) => setWanted(Number(e.target.value))}
        >
          {slots.map((s) => (
            <option key={s.level} value={s.level}>
              {t('strikeSlotOption', { level: s.level, left: s.left })}
            </option>
          ))}
        </select>
      )}
      {f.stun && <BoostButton messageId={messageId} boost="stun" offer={f} />}
      {f.empower && <BoostButton messageId={messageId} boost="empower" offer={f} />}
    </div>
  );
}
