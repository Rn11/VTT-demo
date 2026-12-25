import { useMemo, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import {
  applyDefense,
  targetDamage,
  type SaveOutcome,
  type SaveResult,
  type SaveTarget,
} from '@vtt/shared';
import { useGame } from '../lib/store';
import { appliedFrom, autoBooked } from '../lib/hpLog';
import { AutoBooked } from './AutoHp';
import { applyHp } from './HpQuick';
import { canRollSave, npcPending, rollSaves, saveEffectText, SAVE_ABILITY_KEY } from '../lib/save';
import { CONDITION_ICONS } from './map/conditions';
import { t, type TextKey } from '../i18n';
import { RolledDie } from './DieIcon';
import { LuckTag, TraitTag } from './LuckReroll';
import { BoostButton } from './StrikeFeatures';
import { DefenseTag, damageTypeName } from './DamageType';

const OUTCOME: Record<SaveOutcome, { key: TextKey; cls: string }> = {
  pending: { key: 'savePending', cls: '' },
  success: { key: 'saveSuccess', cls: 'success' },
  fail: { key: 'saveFail', cls: 'failure' },
};

interface Props {
  messageId: string;
  save: SaveResult;
  /** Gewürfelter Schaden (null = Zauber ohne Schaden). */
  damage: number | null;
}

/** Zauber im Protokoll: SG, Ziele mit Rettungswurf und Schaden je Ziel zum Anwenden (SL). */
export function SaveLog({ messageId, save, damage }: Props) {
  const isGm = useGame((s) => s.me?.role === 'gm');
  const mayRoll = useGame(
    useShallow((s) => save.targets.filter((x) => canRollSave(s, x)).map((x) => x.tokenId)),
  );
  const npcs = useGame(useShallow((s) => (isGm ? npcPending(s, save.targets) : [])));
  const withHp = useGame(
    useShallow((s) =>
      save.targets
        .filter((x) => {
          const tok = s.tokens[x.tokenId];
          return !!tok && (tok.hp !== null || tok.hpMax !== null);
        })
        .map((x) => x.tokenId),
    ),
  );
  // Schon angewendeter Schaden laut Protokoll, damit kein Ziel doppelt getroffen wird.
  // Zurückgenommen = wieder anwendbar.
  const messages = useGame((s) => s.messages);
  const applied = useMemo(() => appliedFrom(messages, messageId), [messages, messageId]);
  /** Einträge je Ziel beim letzten Klick: bis der neue da ist, bleibt der Knopf weg. */
  const [sent, setSent] = useState<Record<string, number>>({});
  const isApplied = (id: string) => {
    const { all, open } = applied[id] ?? { all: 0, open: 0 };
    return open > 0 || sent[id] === all;
  };
  // Schaden nach Rettung; angezeigt nach Abwehr (Server rechnet sie beim Anwenden selbst ein).
  const rawOf = (x: SaveTarget) => (damage === null ? null : targetDamage(damage, save, x));
  const amountOf = (x: SaveTarget) => {
    const n = rawOf(x);
    return n === null ? null : applyDefense(n, x.defense);
  };
  // Zauberflächen: Schaden hat der Server schon abgezogen.
  const applicable = (x: SaveTarget) => {
    if (save.auto) return false;
    const n = amountOf(x);
    return isGm && n !== null && n > 0 && withHp.includes(x.tokenId) && !isApplied(x.tokenId);
  };
  const apply = (list: SaveTarget[]) => {
    // Gleicher Betrag = ein Eintrag im Protokoll, gemeinsam zurücknehmbar.
    for (const amount of new Set(list.map((x) => rawOf(x) ?? 0))) {
      const ids = list.filter((x) => (rawOf(x) ?? 0) === amount).map((x) => x.tokenId);
      applyHp(ids, amount, 'damage', save.damageType, messageId);
    }
    const counts = list.map((x) => [x.tokenId, applied[x.tokenId]?.all ?? 0]);
    setSent({ ...sent, ...(Object.fromEntries(counts) as Record<string, number>) });
  };
  const open = save.targets.filter(applicable);
  // Von selbst Gebuchtes zieht der Server nach, wenn der Schaden noch steigt.
  const byServer = useMemo(() => autoBooked(messages, messageId), [messages, messageId]);
  const anyApplied = save.targets.some(
    (x) => (applied[x.tokenId]?.open ?? 0) > 0 && !byServer.includes(x.tokenId),
  );

  return (
    <div className="attack-log save-log" data-testid="save-log">
      <div className="small muted save-head">
        🛡 {t('saveDc', { dc: save.dc })} · {t(SAVE_ABILITY_KEY[save.ability])} ·{' '}
        {t(save.half ? 'saveHalfOnSuccess' : 'saveNoneOnSuccess')}
        {save.damageType && (
          <span data-testid="damage-type"> · {damageTypeName(save.damageType)}</span>
        )}
        {(save.condition || save.daze) && (
          <span data-testid="save-effect">
            {' · '}
            {saveEffectText(save, save.condition ? `${CONDITION_ICONS[save.condition]} ` : '')}
          </span>
        )}
        {save.destroy !== undefined && (
          <span data-testid="save-destroy">
            {' · '}
            {t('saveDestroy', { cr: save.destroy === 0.5 ? '1/2' : save.destroy })}
          </span>
        )}
        {save.empower && damage !== null && !anyApplied && (
          <>
            {' '}
            <BoostButton messageId={messageId} boost="empower" offer={save.empower} />
          </>
        )}
      </div>
      <ul className="attack-targets">
        {save.targets.map((x) => {
          const n = amountOf(x);
          return (
            <li key={x.tokenId} data-testid="save-target">
              🎯 {x.name}{' '}
              {x.roll && (
                <>
                  {x.roll.terms.flatMap((term, n) =>
                    term.type === 'dice'
                      ? term.rolls.map((d, i) => (
                          <RolledDie key={`${n}-${i}`} sides={term.sides} die={d} />
                        ))
                      : [],
                  )}
                  <strong className="roll-total">{x.roll.total}</strong>{' '}
                </>
              )}
              <span className={`outcome ${OUTCOME[x.outcome].cls}`} data-testid="save-outcome">
                {t(x.spared ? 'saveSpared' : OUTCOME[x.outcome].key)}
                {x.legendary && (
                  <span title={t('legendaryResistUsed')} data-testid="save-legendary">
                    {' '}
                    ★
                  </span>
                )}
              </span>
              <LuckTag roll={x.roll} />
              {x.evasion && <TraitTag trait="evasion" />}
              {n !== null && <DefenseTag defense={x.defense} />}
              {n !== null && (
                <span className="muted" data-testid="save-damage">
                  {' '}
                  → {n}
                </span>
              )}
              {save.auto && n !== null && n > 0 && (
                <span className="muted" data-testid="save-auto">
                  {' '}
                  ✓ {t('saveAuto')}
                </span>
              )}
              {byServer.includes(x.tokenId) && <AutoBooked />}
              {mayRoll.includes(x.tokenId) && (
                <button
                  type="button"
                  className="small"
                  data-testid="save-roll"
                  onClick={() => rollSaves(messageId, [x.tokenId])}
                >
                  🎲 {t('saveRoll')}
                </button>
              )}
              {applicable(x) && (
                <button
                  type="button"
                  className="small danger"
                  title={t('hpDamageHint', { n: '1' })}
                  onClick={() => apply([x])}
                >
                  −{n}
                </button>
              )}
            </li>
          );
        })}
      </ul>
      {isGm && (npcs.length > 0 || open.length > 1) && (
        <div className="row save-actions">
          {npcs.length > 0 && (
            <button
              type="button"
              className="small"
              data-testid="save-roll-npcs"
              onClick={() => rollSaves(messageId, npcs)}
            >
              🎲 {t('saveRollNpcs', { n: npcs.length })}
            </button>
          )}
          {open.length > 1 && (
            <button
              type="button"
              className="small danger"
              data-testid="save-apply-all"
              onClick={() => apply(open)}
            >
              {t('saveApplyAll', { n: open.length })}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
