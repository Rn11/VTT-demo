import { Fragment, useState } from 'react';
import {
  CUNNING_RULES,
  cunningCost,
  cunningMax,
  freeSmite,
  type CunningStrike,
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
import { editionOf, editionText } from '../lib/edition';
import { useSpectator } from '../lib/rights';
import { send } from '../lib/socket';
import { useGame } from '../lib/store';
import { diceExpr, lang, t, type TextKey } from '../i18n';
import { DefenseTag, damageTypeName } from './DamageType';
import { RolledDie } from './DieIcon';
import { MasteryButtons } from './MasteryButtons';

const NAME: Record<AttackExtra['feature'], TextKey> = {
  sneak: 'strikeSneak',
  smite: 'strikeSmite',
  brutal: 'strikeBrutal',
  radiant: 'strikeRadiant',
  brutalStrike: 'brutalStrike',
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
  seek: { icon: '🎯', pool: 'sorcery', name: 'boostSeek', hint: 'boostSeekHint' },
  savage: { icon: '🎲', pool: null, name: 'boostSavage', hint: 'boostSavageHint' },
} as const;

/** Nachträglich am eigenen Angriff: Betäubender Schlag, Verstärkter und Zielsuchzauber, Wilder Angreifer. */
export function BoostButton(props: {
  messageId: string;
  boost: CasterBoost;
  offer: (Offer & { as: string }) | undefined;
}) {
  const { messageId, boost, offer } = props;
  const open = useOfferOpen(offer);
  const edition = useGame(editionOf);
  const left = useGame((s) => {
    const c = offer && s.characters[offer.as];
    const { pool } = BOOSTS[boost];
    if (!pool) return 1;
    return c ? poolLeft(c, pool) : 0;
  });
  if (!open || left < 1) return null;
  const { icon, name, hint } = BOOSTS[boost];
  return (
    <button
      type="button"
      className="small"
      data-testid={`boost-${boost}`}
      title={t(editionText(hint, edition))}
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
  const edition = useGame(editionOf);
  const sheet = useGame((s) => (f ? s.characters[f.as] : undefined));
  const sneaked = useGame(
    (s) => s.combat.active && !!s.combat.combatants.find((c) => c.characterId === f?.as)?.sneaked,
  );
  const [wanted, setWanted] = useState<number | null>(null);
  const [picked, setPicked] = useState<readonly CunningStrike[]>([]);
  const savaged = useGame(
    (s) => s.combat.active && !!s.combat.combatants.find((c) => c.characterId === f?.as)?.savaged,
  );
  // Zielsuchzauber: nur am Fehlschlag.
  if (f?.seek && !attack.damage && live)
    return (
      <div className="reaction-offers" data-testid="strike-features">
        <BoostButton messageId={messageId} boost="seek" offer={f} />
      </div>
    );
  if (!f || !attack.damage || !live) return null;
  const savage = !!f.savage && !savaged;
  const used = new Set((attack.extras ?? []).map((x) => x.feature));
  const slots = freeSlots(sheet?.values ?? {}, 1);
  const slot = slots.find((s) => s.level === wanted)?.level ?? slots[0]?.level;
  const gratis = !!sheet && freeSmite(edition, sheet);
  // 0 = ohne Platz (Paladin-Niederstrecken einmal je langer Rast).
  const free = gratis && (wanted === 0 || wanted === null || slot === undefined);
  const may: Record<StrikeFeature, boolean> = {
    sneak: !!f.sneak && !sneaked,
    smite: !!f.smite && (slot !== undefined || gratis),
  };
  const open = STRIKE_FEATURES.filter((x) => may[x] && !used.has(x));
  if (!open.length && !f.stun && !f.empower && !savage && !f.effects?.length) return null;
  const cunning = open.includes('sneak') ? (f.cunning ?? []) : [];
  const picks = picked.filter((k) => cunning.includes(k));
  const dice = (f.sneak ?? 0) - cunningCost(picks);
  const toggle = (k: CunningStrike) =>
    setPicked(picks.includes(k) ? picks.filter((x) => x !== k) : [...picks, k]);
  const mayPick = (k: CunningStrike) =>
    picks.length < (sheet ? cunningMax(sheet) : 1) && CUNNING_RULES[k].cost < dice;
  const strike = (feature: StrikeFeature) =>
    send({
      type: 'feature.strike',
      messageId,
      feature,
      lang,
      ...(feature === 'smite' ? (free ? { free: true } : { slot }) : {}),
      ...(feature === 'sneak' && picks.length ? { cunning: [...picks] } : {}),
    });
  const cunningBoxes = cunning.map((k) => (
    <label key={k} className="inline small" title={t(`cunningHint_${k}`)}>
      <input
        type="checkbox"
        checked={picks.includes(k)}
        disabled={!picks.includes(k) && !mayPick(k)}
        data-testid={`cunning-${k}`}
        onChange={() => toggle(k)}
      />
      {t(`cunning_${k}`)} ({diceExpr(`-${CUNNING_RULES[k].cost}d6`)})
    </label>
  ));
  return (
    <div className="reaction-offers" data-testid="strike-features">
      {open.map((feature) => (
        <Fragment key={feature}>
          <button
            type="button"
            className="small"
            data-testid={`strike-${feature}`}
            title={t(editionText(`${NAME[feature]}Hint` as TextKey, edition))}
            onClick={() => strike(feature)}
          >
            {feature === 'sneak' ? '🗡' : '✨'} {t(editionText(NAME[feature], edition))}
            {feature === 'sneak' && ` ${diceExpr(`+${dice}d6`)}`}
          </button>
          {feature === 'sneak' && cunningBoxes}
        </Fragment>
      ))}
      {open.includes('smite') && (
        <select
          aria-label={t('strikeSlot')}
          data-testid="strike-slot"
          value={free ? 0 : slot}
          onChange={(e) => setWanted(Number(e.target.value))}
        >
          {gratis && <option value={0}>{t('strikeSlotFree')}</option>}
          {slots.map((s) => (
            <option key={s.level} value={s.level}>
              {t('strikeSlotOption', { level: s.level, left: s.left })}
            </option>
          ))}
        </select>
      )}
      <MasteryButtons messageId={messageId} f={f} hitId={attack.targets[0]?.tokenId} />
      {f.stun && <BoostButton messageId={messageId} boost="stun" offer={f} />}
      {savage && <BoostButton messageId={messageId} boost="savage" offer={f} />}
      {f.empower && <BoostButton messageId={messageId} boost="empower" offer={f} />}
    </div>
  );
}
