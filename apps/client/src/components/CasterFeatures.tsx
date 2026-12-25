import { useState } from 'react';
import {
  CREATED_SLOT_MAX,
  flurryBlows,
  kiActions,
  kiStepOf,
  maySlot,
  metamagicsOf,
  abjureTargets,
  hasDivineSense,
  sparkDice,
  SPARK_MODES,
  TRANSMUTE_TYPES,
  METAMAGIC_KEYS,
  SENSE_RANGE_M,
  SLOT_COST,
  metaCost,
  metaSlots,
  poolLeft,
  poolMax,
  preservePoints,
  recoverable,
  recoveryBudget,
  spellSlots,
  turnedKinds,
  type CasterAction,
  type CastMetamagic,
  type Edition,
  canSanctify,
  sacredRounds,
  sacredWeapons,
  SACRED_BLADE_KEY,
  type Character,
  type RecoveryPool,
  type SparkMode,
  type Turning,
} from '@vtt/shared';
import { attackTargets } from '../lib/attack';
import { healTargets } from '../lib/heal';
import { editionOf, editionText } from '../lib/edition';
import {
  castMetamagics,
  pickTransmute,
  toggleMeta,
  useArmedMeta,
  useTransmute,
} from '../lib/metamagic';
import { send } from '../lib/socket';
import { useGame } from '../lib/store';
import { diceExpr, lang, t } from '../i18n';
import { damageTypeName } from './DamageType';

/** Merkmale der Zauberwirkenden (D&D 5e): Ki, Göttliche Macht, Zauberpunkte, Metamagie. */

const TURNINGS = ['turnUndead', 'turnUnholy'] as const satisfies readonly Turning[];
const turningsOf = (edition: Edition, c: Character) =>
  TURNINGS.filter((x) => turnedKinds(edition, c, x).length > 0);

const activate = (
  c: Character,
  action: CasterAction,
  extra: { slots?: number[]; weapon?: string; spark?: SparkMode } = {},
) =>
  send({
    type: 'caster.use',
    as: c.id,
    action,
    lang,
    ...extra,
    ...(action === 'flurry'
      ? {
          targetIds: attackTargets(useGame.getState(), c.id).slice(
            0,
            flurryBlows(editionOf(useGame.getState()), c),
          ),
        }
      : {}),
    ...(action === 'abjureFoes' ? { targetIds: attackTargets(useGame.getState(), c.id) } : {}),
    ...(action === 'divineSpark'
      ? {
          targetIds:
            extra.spark === 'heal'
              ? healTargets(useGame.getState())
              : attackTargets(useGame.getState(), c.id),
        }
      : {}),
    ...(action === 'preserveLife' ? { targetIds: healTargets(useGame.getState()) } : {}),
  });

export const hasCasterFeatures = (edition: Edition, c: Character): boolean =>
  !c.form &&
  (poolMax(c, 'ki') > 0 ||
    poolMax(c, 'sorcery') > 0 ||
    turningsOf(edition, c).length > 0 ||
    !!sparkDice(edition, c) ||
    abjureTargets(edition, c) > 0 ||
    canSanctify(c) ||
    hasDivineSense(edition, c) ||
    preservePoints(c) > 0);

function KiButtons({ c }: { c: Character }) {
  const edition = useGame(editionOf);
  const left = poolLeft(c, 'ki');
  return (
    <div className="caster-row" data-testid="caster-ki">
      <span className="muted small">
        {t(editionText('casterKi', edition), { left, max: poolMax(c, 'ki') })}
      </span>
      {kiActions(edition).map((action) => (
        <button
          key={action}
          type="button"
          className="small"
          data-testid={`caster-${action}`}
          title={t(editionText(`caster_${action}Hint`, edition), {
            n: flurryBlows(edition, c),
          })}
          disabled={left < (kiStepOf(edition, action)?.cost ?? 1)}
          onClick={() => activate(c, action)}
        >
          {t(editionText(`caster_${action}`, edition))}
        </button>
      ))}
    </div>
  );
}

function TurnButtons({ c }: { c: Character }) {
  const edition = useGame(editionOf);
  const left = poolLeft(c, 'channel');
  return turningsOf(edition, c).map((turning) => (
    <button
      key={turning}
      type="button"
      className="small"
      data-testid={`caster-${turning}`}
      title={t(editionText(`caster_${turning}Hint`, edition))}
      disabled={left < 1}
      onClick={() => activate(c, turning)}
    >
      ☀ {t(`caster_${turning}`)}
      <span className="muted"> ({left})</span>
    </button>
  ));
}

/** Göttlicher Funke (2024): heilen oder schaden, auf die eine ausgewählte Figur. */
function DivineSpark({ c, dice }: { c: Character; dice: string }) {
  const [mode, setMode] = useState<SparkMode>('heal');
  const left = poolLeft(c, 'channel');
  return (
    <span className="caster-row">
      <button
        type="button"
        className="small"
        data-testid="caster-divineSpark"
        title={t('caster_divineSparkHint', { dice: diceExpr(dice) })}
        disabled={left < 1}
        onClick={() => activate(c, 'divineSpark', { spark: mode })}
      >
        ✨ {t('caster_divineSpark')}
        <span className="muted"> ({left})</span>
      </button>
      <select
        value={mode}
        aria-label={t('sparkMode')}
        data-testid="spark-mode"
        onChange={(e) => setMode(SPARK_MODES.find((m) => m === e.target.value) ?? 'heal')}
      >
        {SPARK_MODES.map((m) => (
          <option key={m} value={m}>
            {t(`spark_${m}`)}
          </option>
        ))}
      </select>
    </span>
  );
}

/** Feinde einschüchtern (2024): ausgewählte Ziele. */
function AbjureFoes({ c, max }: { c: Character; max: number }) {
  const left = poolLeft(c, 'channel');
  return (
    <button
      type="button"
      className="small"
      data-testid="caster-abjureFoes"
      title={t('caster_abjureFoesHint', { n: max })}
      disabled={left < 1}
      onClick={() => activate(c, 'abjureFoes')}
    >
      😱 {t('caster_abjureFoes')}
      <span className="muted"> ({left})</span>
    </button>
  );
}

/** Göttliches Gespür (2024): Himmlische, Unholde und Untote in der Nähe. */
function DivineSense({ c }: { c: Character }) {
  const left = poolLeft(c, 'channel');
  return (
    <button
      type="button"
      className="small"
      data-testid="caster-divineSense"
      title={t('caster_divineSenseHint', { m: SENSE_RANGE_M })}
      disabled={left < 1}
      onClick={() => activate(c, 'divineSense')}
    >
      👁 {t('caster_divineSense')}
      <span className="muted"> ({left})</span>
    </button>
  );
}

/** Verwandelter Zauber: in welche Schadensart. */
function TransmutePick() {
  const into = useTransmute();
  return (
    <select
      value={into}
      aria-label={t('transmuteInto')}
      data-testid="meta-type"
      onChange={(e) => pickTransmute(TRANSMUTE_TYPES.find((x) => x === e.target.value) ?? into)}
    >
      {TRANSMUTE_TYPES.map((x) => (
        <option key={x} value={x}>
          {damageTypeName(x)}
        </option>
      ))}
    </select>
  );
}

/** Leben bewahren: verteilt wird danach am Protokolleintrag. */
function PreserveLife({ c }: { c: Character }) {
  const left = poolLeft(c, 'channel');
  return (
    <button
      type="button"
      className="small"
      data-testid="caster-preserveLife"
      title={t('caster_preserveLifeHint', { n: preservePoints(c) })}
      disabled={left < 1}
      onClick={() => activate(c, 'preserveLife')}
    >
      💚 {t('caster_preserveLife')}
      <span className="muted"> ({left})</span>
    </button>
  );
}

/** Geheiligte Waffe: Waffe wählen (bei mehreren) und heiligen; danach die Restdauer. */
function SacredWeapon({ c }: { c: Character }) {
  const [picked, setPicked] = useState('');
  const names = [...new Set(sacredWeapons(c.items).map((it) => it.name))];
  const weapon = names.find((n) => n === picked) ?? names[0];
  const left = poolLeft(c, 'channel');
  const rounds = sacredRounds(c.values);
  if (rounds > 0)
    return (
      <span className="muted small" data-testid="sacred-on">
        ⚔ {t('casterSacredOn', { weapon: String(c.values[SACRED_BLADE_KEY] ?? ''), n: rounds })}
      </span>
    );
  if (!weapon) return null;
  return (
    <span className="caster-row">
      <button
        type="button"
        className="small"
        data-testid="caster-sacredWeapon"
        title={t('caster_sacredWeaponHint')}
        disabled={left < 1}
        onClick={() => activate(c, 'sacredWeapon', { weapon })}
      >
        ⚔ {t('caster_sacredWeapon')}
        <span className="muted"> ({left})</span>
      </button>
      {names.length > 1 && (
        <select
          value={weapon}
          aria-label={t('casterSacredPick')}
          data-testid="sacred-pick"
          onChange={(e) => setPicked(e.target.value)}
        >
          {names.map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
      )}
    </span>
  );
}

/** Zauberpunkte und Zauberplätze ineinander umwandeln. */
function Conversion({ c, left }: { c: Character; left: number }) {
  const [picked, setPicked] = useState('');
  const edition = useGame(editionOf);
  const slots = spellSlots(c.values);
  const full = left >= poolMax(c, 'sorcery');
  const options = [
    ...slots
      .filter((s) => !full && s.left > 0)
      .map((s) => ({
        value: `slotToPoints:${s.level}`,
        text: t('casterToPoints', {
          level: s.level,
          n: Math.min(s.level, poolMax(c, 'sorcery') - left),
        }),
      })),
    ...slots
      .filter(
        (s) =>
          maySlot(edition, c, s.level) &&
          s.level <= CREATED_SLOT_MAX &&
          s.left < s.max &&
          SLOT_COST[s.level - 1]! <= left,
      )
      .map((s) => ({
        value: `pointsToSlot:${s.level}`,
        text: t('casterToSlot', { level: s.level, n: SLOT_COST[s.level - 1]! }),
      })),
  ];
  if (!options.length) return null;
  const value = options.find((o) => o.value === picked)?.value ?? options[0]!.value;
  const convert = () => {
    const [action, level] = value.split(':');
    activate(c, action === 'slotToPoints' ? 'slotToPoints' : 'pointsToSlot', {
      slots: [Number(level)],
    });
  };
  return (
    <span className="caster-row">
      <select
        value={value}
        aria-label={t('casterConvert')}
        data-testid="caster-convert-pick"
        onChange={(e) => setPicked(e.target.value)}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.text}
          </option>
        ))}
      </select>
      <button
        type="button"
        className="small secondary"
        title={t(editionText('casterConvertHint', edition))}
        data-testid="caster-convert"
        onClick={convert}
      >
        {t('casterConvert')}
      </button>
    </span>
  );
}

/** Preis; der Zwilling kostet 2014 so viel wie der Grad des Zaubers. */
const costText = (edition: Edition, meta: CastMetamagic): string => {
  const cost = metaCost(edition, meta, 0);
  return metaCost(edition, meta, CREATED_SLOT_MAX) > cost ? `${cost}+` : String(cost);
};

function Sorcery({ c }: { c: Character }) {
  const left = poolLeft(c, 'sorcery');
  const edition = useGame(editionOf);
  const armed = useArmedMeta(c);
  const metas = castMetamagics(edition, c);
  return (
    <div className="caster-row" data-testid="caster-sorcery">
      <span className="muted small" data-testid="caster-points">
        {t('casterPoints', { left, max: poolMax(c, 'sorcery') })}
      </span>
      {metas.map((meta) => {
        const cost = metaCost(edition, meta, 0);
        return (
          <button
            key={meta}
            type="button"
            className={`small ${armed === meta ? 'armed' : 'secondary'}`}
            aria-pressed={armed === meta}
            title={`${t(editionText(`metaHint_${meta}`, edition))} ${t('metaArmHint')}`}
            data-testid={`meta-${meta}`}
            disabled={left < cost}
            onClick={() => toggleMeta(c, meta)}
          >
            {t(`meta_${meta}`)}
            <span className="muted"> ({costText(edition, meta)})</span>
          </button>
        );
      })}
      {armed === 'transmuted' && <TransmutePick />}
      {armed && (
        <span className="muted small" role="status">
          {t(editionText(`metaHint_${armed}`, edition))} {t('metaArmHint')}
        </span>
      )}
      <Conversion c={c} left={left} />
    </div>
  );
}

/** Knöpfe im Zug und im Bogen. */
export function CasterFeatures({ c }: { c: Character }) {
  const edition = useGame(editionOf);
  if (!hasCasterFeatures(edition, c)) return null;
  const spark = sparkDice(edition, c);
  const foes = abjureTargets(edition, c);
  return (
    <>
      <TurnButtons c={c} />
      {spark && <DivineSpark c={c} dice={spark} />}
      {foes > 0 && <AbjureFoes c={c} max={foes} />}
      {hasDivineSense(edition, c) && <DivineSense c={c} />}
      {preservePoints(c) > 0 && <PreserveLife c={c} />}
      {canSanctify(c) && <SacredWeapon c={c} />}
      {poolMax(c, 'ki') > 0 && <KiButtons c={c} />}
      {poolMax(c, 'sorcery') > 0 && <Sorcery c={c} />}
    </>
  );
}

export const canRecoverNow = (c: Character, pool: RecoveryPool): boolean =>
  !c.form && poolLeft(c, pool) > 0 && recoverable(c, pool).length > 0;

const RECOVERY_TEXT = { recovery: 'casterRecovery', natural: 'casterRecoveryNatural' } as const;

/** Arkane bzw. Natürliche Erholung: verbrauchte Plätze antippen, bis die Grade aufgebraucht sind. */
export function SlotRecovery({ c, pool }: { c: Character; pool: RecoveryPool }) {
  const [picked, setPicked] = useState<readonly string[]>([]);
  if (!canRecoverNow(c, pool)) return null;
  const slots = recoverable(c, pool).flatMap(({ level, spent }) =>
    Array.from({ length: spent }, (_, i) => ({ level, key: `${level}-${i}` })),
  );
  const chosen = slots.filter((s) => picked.includes(s.key));
  const sum = chosen.reduce((n, s) => n + s.level, 0);
  const budget = recoveryBudget(c, pool);
  return (
    <div
      className="caster-row"
      role="group"
      aria-label={t(RECOVERY_TEXT[pool], { sum, n: budget })}
      data-testid={`caster-${pool}`}
    >
      <span className="muted small" title={t('casterRecoveryHint')}>
        {t(RECOVERY_TEXT[pool], { sum, n: budget })}
      </span>
      {slots.map((s) => {
        const on = chosen.includes(s);
        return (
          <button
            key={s.key}
            type="button"
            className={`small ${on ? 'armed' : 'secondary'}`}
            aria-pressed={on}
            data-testid={`recover-${s.key}`}
            disabled={!on && sum + s.level > budget}
            onClick={() => setPicked(on ? picked.filter((k) => k !== s.key) : [...picked, s.key])}
          >
            {t('casterSlotLevel', { level: s.level })}
          </button>
        );
      })}
      <button
        type="button"
        className="small"
        title={t('casterRecoveryHint')}
        data-testid="caster-recover"
        disabled={!chosen.length}
        onClick={() => {
          activate(c, pool, { slots: chosen.map((s) => s.level) });
          setPicked([]);
        }}
      >
        {t('casterRecover')}
      </button>
    </div>
  );
}

/** Metamagie des Zauberers im Bogen wählen (keine Art doppelt). */
export function MetamagicSelects({ c, editable }: { c: Character; editable: boolean }) {
  const edition = useGame(editionOf);
  return METAMAGIC_KEYS.slice(0, metaSlots(edition, c)).map((key, i) => {
    const free = metamagicsOf(edition).filter(
      (m) => !METAMAGIC_KEYS.some((k) => k !== key && c.values[k] === m),
    );
    const value = free.find((m) => m === c.values[key]) ?? '';
    return (
      <label key={key} className="fighting-style">
        {t('metamagic')}
        <select
          value={value}
          disabled={!editable}
          data-testid={`metamagic-${i + 1}`}
          onChange={(e) =>
            send({ type: 'character.update', id: c.id, values: { [key]: e.target.value } })
          }
        >
          <option value="">{t('styleNone')}</option>
          {free.map((m) => (
            <option key={m} value={m}>
              {t(`meta_${m}`)}
            </option>
          ))}
        </select>
        {value && (
          <span className="muted small">{t(editionText(`metaHint_${value}`, edition))}</span>
        )}
      </label>
    );
  });
}
