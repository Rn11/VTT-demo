import { useState } from 'react';
import {
  CURE_COST,
  RECKLESS_LEVEL,
  RECOVERY_POOLS,
  STYLE_KEYS,
  SURGE_LEVEL,
  classLevel,
  featureUses,
  layPool,
  metaSlots,
  rageRounds,
  raging,
  styleSlots,
  type Character,
  type FightingStyle,
  type TurnFeature,
} from '@vtt/shared';
import { targetNames } from '../lib/attack';
import { send } from '../lib/socket';
import { useGame, type GameState } from '../lib/store';
import { t, type TextKey } from '../i18n';
import {
  SlotRecovery,
  CasterFeatures,
  MetamagicSelects,
  canRecoverNow,
  hasCasterFeatures,
} from './CasterFeatures';

const LAY_MAX = 999;

type Use = (feature: TurnFeature, extra?: { targetId?: string; amount?: number }) => void;

/** Knopf mit Zahl der übrigen Nutzungen (null = der Bogen zählt keine). */
function FeatureButton(props: {
  feature: TurnFeature;
  label: string;
  hint: TextKey;
  left: number | null;
  /** In diesem Zug schon eingesetzt. */
  used?: boolean;
  onUse: Use;
}) {
  const { feature, label, hint, left, used = false, onUse } = props;
  return (
    <button
      type="button"
      className="small"
      data-testid={`feature-${feature}`}
      title={t(hint)}
      disabled={left === 0 || used}
      onClick={() => onUse(feature)}
    >
      {label}
      {left !== null && <span className="muted"> ({left})</span>}
    </button>
  );
}

/** Ausgewählte Figur zum Heilen: Spielerfiguren und Verbündete, nie ein Angriffsziel. */
const layTarget = (s: GameState, sheetId: string): string | null =>
  s.selectedTokenIds.find((id) => {
    const tok = s.tokens[id];
    if (!tok || tok.characterId === sheetId) return false;
    return tok.ownerPlayerId !== null || tok.stance === 'friend';
  }) ?? null;

/** Handauflegen: Betrag, Ziel (ausgewählte Figur, sonst man selbst), Gift heilen. */
function LayOnHands({ c, onUse }: { c: Character; onUse: Use }) {
  const [text, setText] = useState('');
  const target = useGame((s) => layTarget(s, c.id));
  const name = useGame((s) => (target ? targetNames(s, [target]) : null));
  const left = layPool(c);
  const n = Number(text);
  const amount = Number.isInteger(n) && n > 0 && n <= LAY_MAX ? n : null;
  const at = target ? { targetId: target } : {};
  return (
    <div className="lay-on-hands">
      <label className="inline">
        ✋ {t('featureLay', { left })}
        <input
          className="narrow"
          inputMode="numeric"
          placeholder={t('hpAmount')}
          data-testid="lay-amount"
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
      </label>
      <button
        type="button"
        className="small"
        data-testid="feature-layOnHands"
        title={t('featureLayHint')}
        disabled={amount === null || amount > left}
        onClick={() => {
          if (amount === null) return;
          onUse('layOnHands', { ...at, amount });
          setText('');
        }}
      >
        {t('featureLayHeal')}
      </button>
      <button
        type="button"
        className="small secondary"
        data-testid="feature-cure"
        title={t('featureCureHint', { n: CURE_COST })}
        disabled={left < CURE_COST}
        onClick={() => onUse('cure', at)}
      >
        {t('featureCure')}
      </button>
      <span className="muted small" data-testid="lay-target">
        → {name ?? t('featureLaySelf')}
      </span>
    </div>
  );
}

/** Hat der Bogen Klassenmerkmale mit eigenem Knopf? */
export const hasClassFeatures = (c: Character): boolean =>
  raging(c) ||
  hasCasterFeatures(c) ||
  (!c.form && (['barbarian', 'fighter', 'paladin'] as const).some((key) => classLevel(c, key) > 0));

/**
 * Klassenmerkmale im Kampf (D&D 5e): Kampfrausch, Tollkühner Angriff, Durchatmen, Tatendrang, Handauflegen.
 * Hinterhältiger Angriff und Niederstrecken stehen am Treffer im Protokoll (AttackLog).
 */
export function ClassFeatures({ c }: { c: Character }) {
  const surged = useGame((s) =>
    s.combat.combatants.some((x) => x.characterId === c.id && !!x.surge),
  );
  const fighting = useGame((s) => s.combat.active);
  const reckless = useGame((s) =>
    s.combat.combatants.some((x) => x.characterId === c.id && !!x.reckless),
  );
  if (!hasClassFeatures(c)) return null;
  const onUse: Use = (feature, extra) => send({ type: 'feature.use', as: c.id, feature, ...extra });
  const fighter = c.form ? 0 : classLevel(c, 'fighter');
  return (
    <div className="class-features" data-testid="class-features">
      {raging(c) ? (
        <button
          type="button"
          className="small raging"
          data-testid="feature-rageEnd"
          title={t('featureRageEndHint')}
          onClick={() => onUse('rageEnd')}
        >
          🔥 {t('featureRaging', { n: rageRounds(c.values) })}
        </button>
      ) : (
        classLevel(c, 'barbarian') > 0 && (
          <FeatureButton
            feature="rage"
            label={`🔥 ${t('featureRage')}`}
            hint="featureRageHint"
            left={featureUses(c, 'rage')}
            onUse={onUse}
          />
        )
      )}
      {fighting && !c.form && classLevel(c, 'barbarian') >= RECKLESS_LEVEL && (
        <FeatureButton
          feature="reckless"
          label={`💢 ${t('featureReckless')}`}
          hint="featureRecklessHint"
          left={null}
          used={reckless}
          onUse={onUse}
        />
      )}
      {fighter > 0 && (
        <FeatureButton
          feature="secondWind"
          label={`💨 ${t('featureSecondWind')}`}
          hint="featureSecondWindHint"
          left={featureUses(c, 'secondWind')}
          onUse={onUse}
        />
      )}
      {fighter >= SURGE_LEVEL && (
        <FeatureButton
          feature="actionSurge"
          label={`⚡ ${t('featureSurge')}`}
          hint="featureSurgeHint"
          left={featureUses(c, 'actionSurge')}
          used={surged}
          onUse={onUse}
        />
      )}
      {!c.form && classLevel(c, 'paladin') > 0 && <LayOnHands c={c} onUse={onUse} />}
      <CasterFeatures c={c} />
    </div>
  );
}

function StyleSelect(props: {
  c: Character;
  slot: number;
  styles: readonly FightingStyle[];
  editable: boolean;
}) {
  const { c, slot, styles, editable } = props;
  const key = STYLE_KEYS[slot]!;
  // Zweiter Platz (Champion): denselben Stil gibt es nicht doppelt.
  const free = styles.filter((s) => !STYLE_KEYS.some((k) => k !== key && c.values[k] === s));
  const value = free.find((s) => s === c.values[key]) ?? '';
  return (
    <label className="fighting-style">
      {t('fightingStyle')}
      <select
        value={value}
        disabled={!editable}
        data-testid={`fighting-style-${slot + 1}`}
        onChange={(e) =>
          send({ type: 'character.update', id: c.id, values: { [key]: e.target.value } })
        }
      >
        <option value="">{t('styleNone')}</option>
        {free.map((s) => (
          <option key={s} value={s}>
            {t(`style_${s}`)}
          </option>
        ))}
      </select>
      {value && <span className="muted small">{t(`styleHint_${value}`)}</span>}
    </label>
  );
}

/** Abschnitt im Bogen: Knöpfe und Kampfstile. */
export function SheetClassFeatures({ c, editable }: { c: Character; editable: boolean }) {
  const slots = styleSlots(c);
  const buttons = editable && hasClassFeatures(c);
  const recoveries = editable ? RECOVERY_POOLS.filter((pool) => canRecoverNow(c, pool)) : [];
  if (!buttons && !slots.length && !recoveries.length && !metaSlots(c)) return null;
  return (
    <fieldset data-testid="sheet-class-features">
      <legend>{t('classFeatures')}</legend>
      {buttons && <ClassFeatures c={c} />}
      {recoveries.map((pool) => (
        <SlotRecovery key={`${c.id}-${pool}`} c={c} pool={pool} />
      ))}
      {slots.map((styles, i) => (
        <StyleSelect key={STYLE_KEYS[i]} c={c} slot={i} styles={styles} editable={editable} />
      ))}
      <MetamagicSelects c={c} editable={editable} />
    </fieldset>
  );
}
