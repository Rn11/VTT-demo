import { useState } from 'react';
import type {
  AttackDuel,
  AttackResult,
  DefenseChoice,
  DuelFire,
  DuelReason,
  Message,
  PercentManeuver,
} from '@vtt/shared';
import { useShallow } from 'zustand/react/shallow';
import { counterAttacks, defending, levelKey } from '../lib/percentAttack';
import { send } from '../lib/socket';
import { useGame } from '../lib/store';
import { messageText, t, type TextKey } from '../i18n';
import { applyHp } from './HpQuick';
import { MbDefend } from './MbLog';
import { LuckTag } from './LuckReroll';

const REASON: Record<DuelReason, TextKey> = {
  outnumbered: 'duelOutnumbered',
  pointBlank: 'duelPointBlank',
  cover: 'duelCover',
  far: 'duelFar',
  veryFar: 'duelVeryFar',
  aimed: 'duelAimed',
  held: 'duelHeld',
  prone: 'duelProne',
  dive: 'duelDived',
  stronger: 'duelStronger',
  shots: 'duelShots',
  effect: 'advEffect',
};

const DEFENSE: Record<DefenseChoice, { icon: string; label: TextKey }> = {
  dodge: { icon: '💨', label: 'duelDodge' },
  fight: { icon: '⚔', label: 'duelFight' },
  dive: { icon: '🧱', label: 'duelDive' },
  none: { icon: '', label: 'duelNone' },
};

const DONE: Record<PercentManeuver, TextKey> = {
  prone: 'pmProneDone',
  disarm: 'pmDisarmDone',
  hold: 'pmHoldDone',
  escape: 'pmEscapeDone',
};

/** „Feuerstoß: 3 Kugeln, 1 trifft“ bzw. „Schuss 2 von 3“. */
function fireText(fire: DuelFire): string {
  const parts = [
    ...(fire.of
      ? [
          t(fire.mode.startsWith('auto') ? 'fireVolley' : 'fireShot', {
            n: fire.shot!,
            of: fire.of,
          }),
        ]
      : []),
    ...((fire.rounds ?? 1) > 1 ? [t('fireRounds', { n: fire.rounds! })] : []),
    ...(fire.hits ? [t('fireHits', { n: fire.hits })] : []),
  ];
  return parts.join(' · ');
}

/** Knöpfe des Angegriffenen (Besitzer oder SL): ausweichen, zurückschlagen, nichts tun. */
function DefenseButtons({ m }: { m: Message }) {
  const mayDefend = useGame((s) => defending(s, m) !== null);
  const weapons = useGame(useShallow((s) => counterAttacks(defending(s, m)?.sheet ?? null)));
  const [picked, setPicked] = useState('');
  if (!mayDefend) return null;
  const label = weapons.includes(picked) ? picked : weapons[0];
  const defend = (choice: DefenseChoice) => () =>
    send({
      type: 'percent.defend',
      messageId: m.id,
      choice,
      ...(choice === 'fight' && label ? { label } : {}),
    });
  const none = (
    <button
      type="button"
      className="small secondary"
      title={t('duelNoneHint')}
      data-testid="duel-none"
      onClick={defend('none')}
    >
      {t('duelNone')}
    </button>
  );
  if (!m.attack?.duel?.melee)
    return (
      <div className="reaction-offers" role="group" aria-label={t('duelDefend')}>
        <button
          type="button"
          className="small"
          title={t('duelDiveHint')}
          data-testid="duel-dive"
          onClick={defend('dive')}
        >
          🧱 {t('duelDive')}
        </button>
        {none}
      </div>
    );
  return (
    <div className="reaction-offers" role="group" aria-label={t('duelDefend')}>
      <button
        type="button"
        className="small"
        title={t('duelDodgeHint')}
        data-testid="duel-dodge"
        onClick={defend('dodge')}
      >
        💨 {t('duelDodge')}
      </button>
      <button
        type="button"
        className="small"
        title={t('duelFightHint')}
        data-testid="duel-fight"
        onClick={defend('fight')}
      >
        ⚔ {t('duelFight')}
        {weapons.length < 2 && `: ${label ?? t('duelUnarmed')}`}
      </button>
      {weapons.length > 1 && (
        <select
          className="small cover-pick"
          aria-label={t('duelFightWith')}
          data-testid="duel-weapon"
          value={label}
          onChange={(e) => setPicked(e.target.value)}
        >
          {weapons.map((w) => (
            <option key={w}>{w}</option>
          ))}
        </select>
      )}
      {none}
    </div>
  );
}

/** Angesagter Angriff: Ziel und, solange offen, die Wahl der Verteidigung. */
export function DuelOpen({ m }: { m: Message }) {
  const name = m.attack?.targets[0]?.name;
  return (
    <div className="attack-log" data-testid="duel-open">
      <div>
        {m.attack?.duel?.melee === false ? '🔫' : '⚔'} <strong>{messageText(m)}</strong>
        {name && <> 🎯 {name}</>}
      </div>
      {(m.attack?.duel?.open || m.attack?.mb?.open) && (
        <>
          <div className="roll-note">{t('duelWaiting')}</div>
          {m.attack.mb ? <MbDefend m={m} /> : <DefenseButtons m={m} />}
        </>
      )}
    </div>
  );
}

/** Erfolgsgrad des Angreifers. */
export function DuelLevel({ duel }: { duel: AttackDuel }) {
  if (duel.level === undefined) return null;
  return (
    <span className={`outcome ${duel.level ? 'success' : 'failure'}`} data-testid="roll-outcome">
      {t(levelKey(duel.level))}
    </span>
  );
}

/** Eigene Verteidigung in Kurzform: Art und Erfolgsgrad (ohne Gegenwehr nur die Art). */
export function DefenseLevel({ defense }: { defense: NonNullable<AttackDuel['defense']> }) {
  const { icon, label } = DEFENSE[defense.choice];
  return (
    <span>
      {icon} {t(label)}{' '}
      {defense.choice !== 'none' && (
        <strong className={`outcome ${defense.level ? 'success' : 'failure'}`}>
          {t(levelKey(defense.level))}
        </strong>
      )}
    </span>
  );
}

/** Umstände und Verteidigung unter dem Angriffswurf. */
export function DuelNotes({ duel, won }: { duel: AttackDuel; won: boolean }) {
  const done = won && duel.maneuver ? DONE[duel.maneuver] : null;
  const { reasons = [], need, defense } = duel;
  const notes = [
    ...reasons.map((r) => t(REASON[r])),
    ...(need ? [t(need === 'hard' ? 'duelNeedHard' : 'duelNeedExtreme')] : []),
  ];
  const parts = defense && [
    t(DEFENSE[defense.choice].label),
    ...(defense.weapon ? [`(${defense.weapon})`] : []),
  ];
  return (
    <>
      {notes.length > 0 && (
        <div className="roll-note" data-testid="duel-reasons">
          {notes.join(' · ')}
        </div>
      )}
      {defense && parts && (
        <div data-testid="duel-defense">
          {DEFENSE[defense.choice].icon} {parts.join(' ')}:{' '}
          {defense.roll && <strong>{defense.roll.total}</strong>} <LuckTag roll={defense.roll} />{' '}
          {defense.target !== null && (
            <span className="muted">{t('against', { target: defense.target })}</span>
          )}{' '}
          <span className={`outcome ${defense.level ? 'success' : 'failure'}`}>
            {t(levelKey(defense.level))}
          </span>
        </div>
      )}
      {duel.fire && (
        <div className="roll-note" data-testid="duel-fire">
          {fireText(duel.fire)}
        </div>
      )}
      {done && (
        <div className="roll-note" data-testid="duel-maneuver">
          {t(done)}
          {duel.dropped && ` ${t('pmDropped', { item: duel.dropped })}`}
        </div>
      )}
      {duel.counter && <div className="roll-note">{t('duelCounter')}</div>}
    </>
  );
}

/** Extremschaden, Tödlichkeitswurf und (SL) der Knopf für den sofortigen Tod. */
export function DuelDamageNotes({
  messageId,
  attack,
  targetIds,
}: {
  messageId: string;
  attack: AttackResult;
  targetIds: string[];
}) {
  const { extreme, lethality } = attack.duel ?? {};
  const hp = useGame((s) => {
    const values = targetIds.map((id) => s.tokens[id]?.hp ?? 0);
    return Math.max(0, ...values);
  });
  return (
    <>
      {extreme && <div className="roll-note">{t('duelExtreme')}</div>}
      {lethality && (
        <div className="attack-damage" data-testid="duel-lethality">
          <span className="muted">
            ☠ {t('duelLethality', { rating: lethality.rating, roll: lethality.roll })}
          </span>
          <span className={`outcome ${lethality.kill ? 'failure' : ''}`}>
            {t(lethality.kill ? 'duelKill' : 'duelNoKill')}
          </span>
          {lethality.kill && hp > 0 && (
            <button
              type="button"
              className="small danger"
              data-testid="duel-kill"
              onClick={() => applyHp(targetIds, hp, 'damage', undefined, messageId)}
            >
              {t('duelToZero')}
            </button>
          )}
        </div>
      )}
    </>
  );
}
