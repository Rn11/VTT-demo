import { useEffect, useState } from 'react';
import { CONDITIONS, SENSES, type Condition, type Sense, type Token } from '@vtt/shared';
import { send } from '../lib/socket';
import { useGame } from '../lib/store';
import { t, type TextKey } from '../i18n';
import { ConditionHelp } from './ConditionChip';
import { CONDITION_ICONS } from './map/conditions';
import { Icon } from './Icon';
import { lootDraft } from '../lib/loot';
import { TokenEffects } from './Effects';
import { HpQuick } from './HpQuick';
import { HeightControl } from './HeightControl';
import { TorchControl } from './TorchControl';
import { TokenFloor } from './Floors';
import { TokenLooks } from './TokenLooks';
import { TokenKnowledgeFields } from './TokenKnowledge';

/** Grenzen wie im Protokoll (`hpValue`). */
const HP_MIN = -9999;
const HP_MAX = 99_999;

type Patch = Omit<Extract<Parameters<typeof send>[0], { type: 'token.update' }>, 'type' | 'id'>;

/** Übliche Lichtquellen (Radius hellen Lichts in Feldern). */
const LIGHTS = [0, 1, 4, 6, 12] as const;

function LightSelect({ token, onChange }: { token: Token; onChange: (light: number) => void }) {
  const values = [...new Set<number>([...LIGHTS, token.light])].sort((a, b) => a - b);
  const label = (n: number) =>
    (LIGHTS as readonly number[]).includes(n)
      ? t(`light_${n}` as TextKey)
      : t('lightCustom', { n: String(n) });
  return (
    <label className="inline">
      {t('tokenLight')}
      <select value={token.light} onChange={(e) => onChange(Number(e.target.value))}>
        {values.map((n) => (
          <option key={n} value={n}>
            {label(n)}
          </option>
        ))}
      </select>
    </label>
  );
}

/** Übliche Reichweiten je Sinn (Felder à 1,5 m: 12 = 18 m/60 ft). */
const SENSE_STEPS: Record<Sense, readonly number[]> = {
  darkvision: [0, 6, 12, 24],
  blindsight: [0, 2, 6, 12],
  tremorsense: [0, 6, 12],
  truesight: [0, 12, 24],
};
const SENSE_TEXT: Record<Sense, [TextKey, TextKey]> = {
  darkvision: ['tokenDarkvision', 'tokenDarkvisionHint'],
  blindsight: ['tokenBlindsight', 'tokenBlindsightHint'],
  tremorsense: ['tokenTremorsense', 'tokenTremorsenseHint'],
  truesight: ['tokenTruesight', 'tokenTruesightHint'],
};

interface SenseSelectProps {
  token: Token;
  sense: Sense;
  onChange: (n: number) => void;
}

function SenseSelect({ token, sense, onChange }: SenseSelectProps) {
  const current = token[sense];
  const values = [...new Set<number>([...SENSE_STEPS[sense], current])].sort((a, b) => a - b);
  const [label, hint] = SENSE_TEXT[sense];
  return (
    <label className="inline" title={t(hint)}>
      {t(label)}
      <select value={current} onChange={(e) => onChange(Number(e.target.value))}>
        {values.map((n) => (
          <option key={n} value={n}>
            {n === 0 ? t('none') : t('lightCustom', { n: String(n) })}
          </option>
        ))}
      </select>
    </label>
  );
}

/** Bogen-Verknüpfung: Lebenspunkte laufen zwischen Figur und Bogen mit. */
function SheetLink({ token, onChange }: { token: Token; onChange: (id: string | null) => void }) {
  const characters = useGame((s) => s.characters);
  const list = Object.values(characters).sort((a, b) => a.name.localeCompare(b.name));
  return (
    <label title={t('tokenSheetHint')}>
      {t('tokenSheet')}{' '}
      <select value={token.characterId ?? ''} onChange={(e) => onChange(e.target.value || null)}>
        <option value="">{t('none')}</option>
        {list.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </select>
    </label>
  );
}

/** Lebenspunkte, Zustände und Sperre einer Figur (Spielleitung; Änderungen gelten sofort). */
export function TokenExtras({ token }: { token: Token }) {
  const [hp, setHp] = useState(token.hp?.toString() ?? '');
  const [hpMax, setHpMax] = useState(token.hpMax?.toString() ?? '');
  useEffect(() => setHp(token.hp?.toString() ?? ''), [token.hp]);
  useEffect(() => setHpMax(token.hpMax?.toString() ?? ''), [token.hpMax]);
  const [hpTemp, setHpTemp] = useState(token.hpTemp?.toString() ?? '');
  useEffect(() => setHpTemp(token.hpTemp?.toString() ?? ''), [token.hpTemp]);

  const update = (patch: Patch) => send({ type: 'token.update', id: token.id, ...patch });
  const clamp = (n: number) => Math.max(HP_MIN, Math.min(HP_MAX, Math.round(n)));
  const num = (v: string) => (v.trim() === '' ? null : clamp(Number(v)));
  const commit = () => {
    const nextHp = num(hp);
    const nextMax = num(hpMax);
    if (Number.isNaN(nextHp) || Number.isNaN(nextMax)) return;
    if (nextHp !== token.hp || nextMax !== token.hpMax)
      update({ hp: nextHp, hpMax: nextMax !== null && nextMax < 1 ? null : nextMax });
  };
  const commitTemp = () => {
    const n = num(hpTemp);
    if (Number.isNaN(n)) return;
    const next = n === null || n <= 0 ? null : n;
    if (next !== token.hpTemp) update({ hpTemp: next });
    else setHpTemp(token.hpTemp?.toString() ?? '');
  };
  const step = (d: number) => update({ hp: clamp((token.hp ?? token.hpMax ?? 0) + d) });
  const toggle = (c: Condition) =>
    update({
      conditions: token.conditions.includes(c)
        ? token.conditions.filter((x) => x !== c)
        : [...token.conditions, c],
    });

  return (
    <div className="stack token-extras">
      <SheetLink token={token} onChange={(characterId) => update({ characterId })} />
      <div className="row">
        <label className="inline">
          {t('hp')}
          <button
            type="button"
            className="secondary small"
            aria-label={t('hpMinus')}
            onClick={() => step(-1)}
          >
            −
          </button>
          <input
            className="narrow"
            inputMode="numeric"
            value={hp}
            onChange={(e) => setHp(e.target.value)}
            onBlur={commit}
            onKeyDown={(e) => e.key === 'Enter' && commit()}
          />
          <button
            type="button"
            className="secondary small"
            aria-label={t('hpPlus')}
            onClick={() => step(1)}
          >
            +
          </button>
        </label>
        <label className="inline">
          {t('hpMax')}
          <input
            className="narrow"
            inputMode="numeric"
            value={hpMax}
            onChange={(e) => setHpMax(e.target.value)}
            onBlur={commit}
            onKeyDown={(e) => e.key === 'Enter' && commit()}
          />
        </label>
        <label className="inline" title={t('hpTempHint')}>
          {t('hpTemp')}
          <input
            className="narrow"
            inputMode="numeric"
            data-testid="token-hp-temp"
            value={hpTemp}
            onChange={(e) => setHpTemp(e.target.value)}
            onBlur={commitTemp}
            onKeyDown={(e) => e.key === 'Enter' && commitTemp()}
          />
        </label>
      </div>
      <HpQuick />
      <div className="row">
        <label className="check">
          <input
            type="checkbox"
            checked={token.hpVisible}
            onChange={(e) => update({ hpVisible: e.target.checked })}
          />
          {t('hpVisible')}
        </label>
        <label className="check">
          <input
            type="checkbox"
            checked={token.locked}
            onChange={(e) => update({ locked: e.target.checked })}
          />
          {t('tokenLocked')}
        </label>
        <label className="check" title={t('tokenRideableHint')}>
          <input
            type="checkbox"
            checked={token.rideable ?? false}
            onChange={(e) => update({ rideable: e.target.checked })}
          />
          {t('tokenRideable')}
        </label>
      </div>
      <TokenLooks token={token} />
      <TokenKnowledgeFields token={token} />
      {!token.ownerPlayerId && !token.summon && (
        <button
          type="button"
          className="secondary small"
          title={t('lootFromTokenHint')}
          onClick={() => {
            const s = useGame.getState();
            s.openLoot({ draft: lootDraft(s, token) });
          }}
        >
          <Icon name="chest" size={14} /> {t('lootFromToken')}
        </button>
      )}
      <HeightControl key={token.id} token={token} />
      <TokenFloor token={token} />
      <LightSelect token={token} onChange={(light) => update({ light })} />
      <TorchControl token={token} />
      {SENSES.map((sense) => (
        <SenseSelect
          key={sense}
          token={token}
          sense={sense}
          onChange={(n) => update({ [sense]: n })}
        />
      ))}
      <div className="conditions" role="group" aria-label={t('conditions')}>
        {CONDITIONS.map((c) => (
          <button
            key={c}
            type="button"
            className={token.conditions.includes(c) ? 'small' : 'secondary small'}
            aria-pressed={token.conditions.includes(c)}
            onClick={() => toggle(c)}
          >
            {CONDITION_ICONS[c]} {t(`cond_${c}` as TextKey)}
          </button>
        ))}
      </div>
      <ConditionHelp conditions={token.conditions} />
      <TokenEffects key={token.id} token={token} />
      {token.conditions.includes('flying') && token.conditions.includes('prone') && (
        <p className="fall-hint" role="note" data-testid="fall-hint">
          {t('tokenFlyingProne')}
        </p>
      )}
    </div>
  );
}
