import { useEffect, useRef } from 'react';
import { BUFFS, SUMMONS, turnUnits, type Combatant, type TokenEffect } from '@vtt/shared';
import { send } from '../lib/socket';
import { useNarrow } from '../lib/narrow';
import { usePanelHeight } from '../lib/panelHeight';
import { useTurnBarFolded } from '../lib/combatView';
import { durationLeft, effectSummary } from '../lib/effects';
import { useGame } from '../lib/store';
import { t, type TextKey } from '../i18n';
import { Icon } from './Icon';
import { centerCurrent } from '../lib/centerCurrent';
import { isOwn } from '../lib/ownTurn';
import { MoveBudget } from './MoveBudget';
import { StandardActions, StandardBadges } from './StandardActions';
import { ActionPips } from './ActionPips';
import { SurpriseBadge, unitName } from './CombatGroup';
import { TurnTimer } from './TurnTimer';
import { DelayButton } from './DelayTurn';
import { HealthMark } from './TokenKnowledge';

const effectTitle = (e: TokenEffect): string => {
  const summary = effectSummary(e.mods);
  return `${e.name}${summary ? `: ${summary}` : ''} (${durationLeft(e.rounds)})`;
};

/** Dauerwirkungen an der Figur des Teilnehmers mit verbleibenden Runden (Segnen ✨7). */
function BuffChips({ c }: { c: Combatant }) {
  const buffs = useGame((s) => (c.tokenId ? s.tokens[c.tokenId]?.buffs : undefined));
  const summon = useGame((s) => (c.tokenId ? s.tokens[c.tokenId]?.summon : undefined));
  const effects = useGame((s) => (c.tokenId ? s.tokens[c.tokenId]?.effects : undefined));
  if (!buffs?.length && !summon && !effects?.length) return null;
  return (
    <>
      {summon && (
        <span className="fx buff" title={t(`summonEffect_${summon.key}` as TextKey)}>
          {' '}
          {SUMMONS[summon.key].icon}
          {summon.rounds ?? ''}
        </span>
      )}
      {(buffs ?? []).map((b, i) => (
        <span
          key={`${b.key}-${i}`}
          className="fx buff"
          title={`${t(`buffName_${b.key}` as TextKey)}: ${t(`buffEffect_${b.key}` as TextKey)} (${t('effectLeft', { n: b.rounds })})`}
        >
          {' '}
          {BUFFS[b.key].icon}
          {b.rounds}
        </span>
      ))}
      {(effects ?? []).map((e) => (
        <span key={e.id} className="fx buff" title={effectTitle(e)}>
          {' '}
          {e.icon}
          {e.rounds !== null && e.rounds < 100 ? e.rounds : ''}
        </span>
      ))}
    </>
  );
}

/** Marken eines Teilnehmers in der Leiste: Überraschung, Aktionen, Wirkungen, Effekte. */
function BarMarks({ c }: { c: Combatant }) {
  return (
    <>
      <HealthMark tokenId={c.tokenId} />
      <SurpriseBadge c={c} />
      <StandardBadges c={c} />
      <BuffChips c={c} />
      {c.effects.length > 0 && (
        <span className="fx">
          {' '}
          <Icon name="sparkle" />
          {c.effects.length}
        </span>
      )}
    </>
  );
}

/** Was die Figur am Zug noch tun kann: Aktionen, Restbewegung, Standardaktionen. */
function TurnTools({ c }: { c: Combatant }) {
  // Der Hort hat nur seine Hortaktion (eigene Leiste).
  if (c.lair) return null;
  return (
    <>
      <ActionPips c={c} />
      <MoveBudget c={c} />
      <DelayButton small />
      <StandardActions c={c} />
    </>
  );
}

type BarUnitProps = { unit: readonly Combatant[]; compact: boolean };

/** Eintrag der Leiste: ein Teilnehmer oder eine Gruppe („Goblin ×3“). */
function BarUnit({ unit, compact }: BarUnitProps) {
  const currentId = useGame((s) => s.combat.currentId);
  const current = unit.find((c) => c.id === currentId);
  const effects = unit.flatMap((c) =>
    c.effects.map((e) => {
      const text = `${e.name} (${t('effectLeft', { n: e.rounds })})`;
      return unit.length > 1 ? `${c.name}: ${text}` : text;
    }),
  );
  const hidden = unit.every((c) => c.hidden);
  return (
    <li
      className={`${current ? 'current' : ''}${hidden ? ' hidden' : ''}`}
      title={effects.join(', ')}
    >
      {unitName(unit)}
      {current && !compact && (
        <>
          {' '}
          <TurnTools c={current} />
        </>
      )}
      {unit.map((c) => (
        <BarMarks key={c.id} c={c} />
      ))}
    </li>
  );
}

/** Verkürzte Leiste: nur, wer am Zug ist. */
function CurrentUnit() {
  const combat = useGame((s) => s.combat);
  const unit = turnUnits(combat.combatants).find((u) => u.some((c) => c.id === combat.currentId));
  if (!unit) return <li className="current">{t('combatHiddenTurn')}</li>;
  return <BarUnit unit={unit} compact />;
}

/** Reihenfolge des Kampfs; ein verdeckter Zug steht als eigener Eintrag vorn. */
function OrderUnits({ compact }: { compact: boolean }) {
  const combat = useGame((s) => s.combat);
  return (
    <>
      {combat.currentId === null && <li className="current">{t('combatHiddenTurn')}</li>}
      {turnUnits(combat.combatants).map((unit) => (
        <BarUnit key={unit[0]!.group ?? unit[0]!.id} unit={unit} compact={compact} />
      ))}
    </>
  );
}

/** Handy: Reihenfolge in einer wischbaren Zeile; wer am Zug ist, rückt von selbst in die Mitte. */
function OrderStrip() {
  const combat = useGame((s) => s.combat);
  const ref = useRef<HTMLOListElement>(null);
  const order = combat.combatants.map((c) => c.id).join();
  useEffect(() => {
    centerCurrent(ref.current);
  }, [combat.currentId, order]);
  return (
    <li className="order">
      <ol ref={ref} tabIndex={0} aria-label={t('combatOrder')}>
        <OrderUnits compact />
      </ol>
    </li>
  );
}

/** Schmale Leiste über der Karte: Reihenfolge, aktueller Zug, Runde. */
export function InitiativeBar() {
  const combat = useGame((s) => s.combat);
  const isGm = useGame((s) => s.me?.role === 'gm');
  const compact = useNarrow();
  const { on, set: setFolded } = useTurnBarFolded();
  const folded = on && !compact;
  const current = combat.combatants.find((c) => c.id === combat.currentId);
  const ownTurn = useGame((s) => Boolean(current && isOwn(s, current)));
  const shown = combat.active && combat.combatants.length > 0;
  const barRef = useRef<HTMLOListElement>(null);
  usePanelHeight(barRef, '--turnbar-height', '.map', shown);
  if (!shown) return null;
  return (
    <ol
      ref={barRef}
      className={`initiative-bar${compact ? ' compact' : ''}`}
      aria-label={t('combatRound', { n: combat.round })}
    >
      <li className="round">
        {!compact && (
          <button
            type="button"
            className="icon"
            aria-expanded={!folded}
            aria-label={t(folded ? 'combatBarUnfold' : 'combatBarFold')}
            title={t(folded ? 'combatBarUnfold' : 'combatBarFold')}
            onClick={() => setFolded(!folded)}
          >
            {folded ? '▾' : '▴'}
          </button>
        )}
        {t('combatRound', { n: combat.round })} <TurnTimer />
      </li>
      {compact ? <OrderStrip /> : folded ? <CurrentUnit /> : <OrderUnits compact={false} />}
      {(isGm || ownTurn) && (
        <li className="next">
          <button
            type="button"
            className={ownTurn && !isGm ? 'small attention' : 'small'}
            onClick={() => send({ type: 'combat.next' })}
          >
            {isGm ? t('combatNext') : t('combatPass')} ▶
          </button>
        </li>
      )}
      {compact && current && !current.lair && (
        <li className="tools">
          <TurnTools key={current.id} c={current} />
        </li>
      )}
    </ol>
  );
}
