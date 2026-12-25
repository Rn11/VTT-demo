import { useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { hpDelta, type DamagePart, type DamageType, type HpChange, type Token } from '@vtt/shared';
import { send } from '../lib/socket';
import { actorId } from '../lib/rights';
import { useGame, type GameState } from '../lib/store';
import { t, type TextKey } from '../i18n';
import { DamageTypeSelect } from './DamageType';

const CHANGES: { change: HpChange; label: TextKey; hint: TextKey; sign: string }[] = [
  { change: 'damage', label: 'hpDamage', hint: 'hpDamageHint', sign: '−' },
  { change: 'half', label: 'hpHalf', hint: 'hpHalfHint', sign: '½' },
  { change: 'heal', label: 'hpHeal', hint: 'hpHealHint', sign: '+' },
];

const hasHp = (tok: Token | undefined): tok is Token =>
  !!tok && (tok.hp !== null || tok.hpMax !== null);

/** Ausgewählte Figuren mit Lebenspunkten; Spieler nur eigene (Server prüft ebenso). */
export function hpTargets(s: GameState): string[] {
  const me = s.me;
  return s.selectedTokenIds.filter((id) => {
    const tok = s.tokens[id];
    if (!hasHp(tok)) return false;
    return me?.role === 'gm' || (!!actorId(me) && tok.ownerPlayerId === actorId(me));
  });
}

/**
 * Schaden/Heilung auf Figuren schicken (Server rechnet, schreibt verknüpfte Bögen mit).
 * Mit Schadensart rechnet der Server Resistenz/Immunität/Verwundbarkeit je Ziel ein.
 */
export function applyHp(
  ids: string[],
  amount: number,
  change: HpChange,
  damageType?: DamageType,
  /** Zauber im Protokoll, dessen Schaden das ist. */
  source?: string,
  /** Weiterer Schaden anderer Art aus demselben Treffer. */
  extra: readonly DamagePart[] = [],
): void {
  const [first, ...rest] = [{ amount, ...(damageType ? { damageType } : {}) }, ...extra]
    .map((x) => ({ ...x, amount: hpDelta(x.amount, change) }))
    .filter((x) => x.amount !== 0);
  if (!ids.length || !first) return;
  const from = source ? { source } : {};
  if (first.amount > 0) {
    const delta = rest.reduce((sum, x) => sum + x.amount, first.amount);
    send({ type: 'token.hpDelta', ids, delta, ...from });
    return;
  }
  send({
    type: 'token.hpDelta',
    ids,
    delta: first.amount,
    ...(first.damageType ? { damageType: first.damageType } : {}),
    ...from,
    ...(rest.length ? { extra: rest.map((x) => ({ ...x, amount: -x.amount })) } : {}),
  });
}

/** Die drei Knöpfe Schaden / Halb / Heilen für einen Betrag. */
export function HpButtons({
  ids,
  amount,
  compact = false,
  damageType,
  source,
  extra = [],
  label: who,
}: {
  ids: string[];
  amount: number | null;
  compact?: boolean;
  /** Schadensart (Server rechnet Abwehr je Ziel ein). */
  damageType?: DamageType;
  /** Nachricht im Protokoll, aus der der Schaden stammt. */
  source?: string;
  /** Weiterer Schaden anderer Art; der Knopf zeigt die Summe. */
  extra?: readonly DamagePart[];
  /** Für wen, wenn mehrere Reihen untereinander stehen. */
  label?: string | undefined;
}) {
  const ok = ids.length > 0 && amount !== null && amount > 0;
  const shown = extra.reduce((sum, x) => sum + x.amount, amount ?? 0);
  return (
    <span
      className="hp-buttons"
      role="group"
      aria-label={[t('hpApply'), who].filter(Boolean).join(': ')}
    >
      {CHANGES.map(({ change, label, hint, sign }) => (
        <button
          key={change}
          type="button"
          className={`small ${change === 'heal' ? 'secondary' : 'danger'}`}
          title={t(hint, { n: String(ids.length) })}
          aria-label={compact ? t(hint, { n: String(ids.length) }) : undefined}
          disabled={!ok}
          data-testid={`hp-${change}`}
          onClick={() => ok && applyHp(ids, amount, change, damageType, source, extra)}
        >
          {compact ? (change === 'half' ? `½ ${shown}` : `${sign}${shown}`) : t(label)}
        </button>
      ))}
    </span>
  );
}

/** Betrag eintippen und auf alle ausgewählten Figuren anwenden (SL). */
export function HpQuick() {
  const ids = useGame(useShallow(hpTargets));
  const [text, setText] = useState('');
  const [type, setType] = useState<DamageType | undefined>();
  if (!ids.length) return null;
  const n = Number(text);
  const amount = text.trim() !== '' && Number.isInteger(n) && n > 0 && n <= 99_999 ? n : null;
  return (
    <div className="hp-quick" data-testid="hp-quick">
      <label className="inline">
        {ids.length > 1 ? t('hpApplyMany', { n: String(ids.length) }) : t('hpApply')}
        <input
          className="narrow"
          inputMode="numeric"
          placeholder={t('hpAmount')}
          aria-label={t('hpAmount')}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
      </label>
      <DamageTypeSelect value={type} onChange={setType} label={t('hpApply')} />
      <HpButtons ids={ids} amount={amount} damageType={type} />
    </div>
  );
}
