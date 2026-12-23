import { useState } from 'react';
import type { AttackDuel, AttackResult, DuelReason, Message } from '@vtt/shared';
import { useShallow } from 'zustand/react/shallow';
import { counterAttacks, defending, levelKey } from '../lib/percentAttack';
import { send } from '../lib/socket';
import { useGame } from '../lib/store';
import { t, type TextKey } from '../i18n';
import { applyHp } from './HpQuick';
import { MbDefend } from './MbLog';

const REASON: Record<DuelReason, TextKey> = {
  outnumbered: 'duelOutnumbered',
  pointBlank: 'duelPointBlank',
  cover: 'duelCover',
  far: 'duelFar',
  veryFar: 'duelVeryFar',
};

/** Knöpfe des Angegriffenen (Besitzer oder SL): ausweichen, zurückschlagen, nichts tun. */
function DefenseButtons({ m }: { m: Message }) {
  const mayDefend = useGame((s) => defending(s, m) !== null);
  const weapons = useGame(useShallow((s) => counterAttacks(defending(s, m)?.sheet ?? null)));
  const [picked, setPicked] = useState('');
  if (!mayDefend) return null;
  const label = weapons.includes(picked) ? picked : weapons[0];
  const defend = (choice: 'dodge' | 'fight' | 'none') => () =>
    send({
      type: 'percent.defend',
      messageId: m.id,
      choice,
      ...(choice === 'fight' && label ? { label } : {}),
    });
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
      <button
        type="button"
        className="small secondary"
        title={t('duelNoneHint')}
        data-testid="duel-none"
        onClick={defend('none')}
      >
        {t('duelNone')}
      </button>
    </div>
  );
}

/** Angesagter Angriff: Ziel und, solange offen, die Wahl der Verteidigung. */
export function DuelOpen({ m }: { m: Message }) {
  const name = m.attack?.targets[0]?.name;
  return (
    <div className="attack-log" data-testid="duel-open">
      <div>
        ⚔ <strong>{m.text}</strong>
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

/** Umstände und Verteidigung unter dem Angriffswurf. */
export function DuelNotes({ duel }: { duel: AttackDuel }) {
  const { reasons = [], need, defense } = duel;
  const notes = [
    ...reasons.map((r) => t(REASON[r])),
    ...(need ? [t(need === 'hard' ? 'duelNeedHard' : 'duelNeedExtreme')] : []),
  ];
  const parts = defense && [
    t(defense.choice === 'fight' ? 'duelFight' : 'duelDodge'),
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
          {defense.choice === 'fight' ? '⚔' : '💨'} {parts.join(' ')}:{' '}
          {defense.roll && <strong>{defense.roll.total}</strong>}{' '}
          {defense.target !== null && (
            <span className="muted">{t('against', { target: defense.target })}</span>
          )}{' '}
          <span className={`outcome ${defense.level ? 'success' : 'failure'}`}>
            {t(levelKey(defense.level))}
          </span>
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
