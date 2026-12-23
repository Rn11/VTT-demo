import { useState } from 'react';
import {
  STRIKE_FEATURES,
  freeSlots,
  isOnTurn,
  type AttackExtra,
  type AttackResult,
  type StrikeFeature,
} from '@vtt/shared';
import { useSpectator } from '../lib/rights';
import { send } from '../lib/socket';
import { useGame } from '../lib/store';
import { diceExpr, t, type TextKey } from '../i18n';
import { DefenseTag, damageTypeName } from './DamageType';
import { RolledDie } from './DieIcon';

const NAME: Record<StrikeFeature, TextKey> = { sneak: 'strikeSneak', smite: 'strikeSmite' };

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

/** Knöpfe am eigenen Treffer: Hinterhältiger Angriff, Göttliches Niederstrecken (mit Platzwahl). */
export function StrikeButtons({ messageId, attack }: { messageId: string; attack: AttackResult }) {
  const f = attack.features;
  const readOnly = useSpectator();
  const round = useGame((s) => (s.combat.active ? s.combat.round : undefined));
  const isGm = useGame((s) => s.me?.role === 'gm');
  const values = useGame((s) => (f ? s.characters[f.as]?.values : undefined));
  // Angriff im eigenen Zug: Mit dem Zugende verfällt das Angebot.
  const over = useGame((s) => {
    const own = s.combat.combatants.find((c) => c.characterId === f?.as);
    return !!f?.ownTurn && !(own && s.combat.active && isOnTurn(s.combat, own));
  });
  const sneaked = useGame(
    (s) => s.combat.active && !!s.combat.combatants.find((c) => c.characterId === f?.as)?.sneaked,
  );
  const [wanted, setWanted] = useState<number | null>(null);
  if (!f || !attack.damage || readOnly || (!isGm && (f.round !== round || over))) return null;
  const used = new Set((attack.extras ?? []).map((x) => x.feature));
  const slots = freeSlots(values ?? {}, 1);
  const slot = slots.find((s) => s.level === wanted)?.level ?? slots[0]?.level;
  const may: Record<StrikeFeature, boolean> = {
    sneak: !!f.sneak && !sneaked,
    smite: !!f.smite && slot !== undefined,
  };
  const open = STRIKE_FEATURES.filter((x) => may[x] && !used.has(x));
  if (!open.length) return null;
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
    </div>
  );
}
