import { useMemo, useRef, useState, type FormEvent } from 'react';
import {
  MAX_REWARD_ITEMS,
  MAX_REWARD_NOTE,
  MAX_REWARD_RECIPIENTS,
  MAX_REWARD_TOTAL,
  PARTY_TARGET,
  SANITY_FIELD,
  SANITY_GAIN_MAX_LENGTH,
  XP_FIELD,
  revealGoods,
  statsField,
  validSanityLoss,
  type RewardItem,
} from '@vtt/shared';
import { send } from '../lib/socket';
import { useGame } from '../lib/store';
import { playerCharacters, type RewardDraft } from '../lib/rewards';
import { diceExpr, lang, t } from '../i18n';
import { GmUnidentified } from './Unidentified';
import { maskDraft } from '../lib/unidentified';
import { Modal } from './ui';
import { Icon } from './Icon';
import { sheetSitsOut } from '../lib/standIn';

interface Props {
  draft: RewardDraft;
  onClose: () => void;
}

type LootRow = RewardItem & { key: number };

const fmt = (n: number) => n.toLocaleString(lang === 'en' ? 'en' : 'de');
const clampTotal = (raw: string) =>
  Math.min(MAX_REWARD_TOTAL, Math.max(0, Math.trunc(Number(raw) || 0)));

/** SL: EP und Münzen auf Spielercharaktere teilen, Beutestücke einzeln vergeben. */
export function RewardDialog({ draft, onClose }: Props) {
  const characters = useGame((s) => s.characters);
  const all = useMemo(() => playerCharacters(characters), [characters]);
  const players = useGame((s) => s.players);
  const absent = all.filter((c) => sheetSitsOut({ players }, c));
  // Wer heute fehlt, bekommt nur etwas, wenn die SL die Frage bejaht.
  const [picked, setPicked] = useState<string[]>(() =>
    (draft.participants.length > 0 ? draft.participants : all.map((c) => c.id))
      .filter((id) => !absent.some((c) => c.id === id))
      .slice(0, MAX_REWARD_RECIPIENTS),
  );
  const left = absent.filter((c) => !picked.includes(c.id));
  const [xp, setXp] = useState(draft.xp);
  const [coins, setCoins] = useState(0);
  const [sanity, setSanity] = useState('');
  const [toParty, setToParty] = useState(false);
  const [loot, setLoot] = useState<LootRow[]>([]);
  const chosen = all.filter((c) => picked.includes(c.id));
  const xpCount = chosen.filter((c) => XP_FIELD[c.templateId]).length;
  const each = xpCount > 0 ? Math.floor(xp / xpCount) : 0;
  const effectiveXp = xpCount > 0 ? xp : 0;
  // Cthulhu und Delta Green: Stabilität statt EP.
  const withSanity = chosen.some((c) => SANITY_FIELD[c.templateId]);
  const gain = withSanity ? sanity.trim() : '';
  const badSanity = gain !== '' && !validSanityLoss(gain);
  const full = picked.length >= MAX_REWARD_RECIPIENTS;
  const lootSeq = useRef(0);
  const validLoot = loot.filter(
    (l) => l.name.trim() && (l.to === PARTY_TARGET || all.some((c) => c.id === l.to)),
  );
  const empty = effectiveXp === 0 && coins === 0 && validLoot.length === 0 && !gain;

  const toggle = (id: string) =>
    setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  const patchLoot = (i: number, patch: Partial<RewardItem>) =>
    setLoot((l) => l.map((it, j) => (j === i ? { ...it, ...patch } : it)));

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (chosen.length === 0 || empty || badSanity) return;
    send({
      type: 'reward.grant',
      recipients: chosen.map((c) => c.id),
      xp: effectiveXp,
      coins,
      coinsToParty: toParty,
      ...(gain ? { sanity: gain } : {}),
      items: validLoot.map((l) => ({
        to: l.to,
        qty: l.qty,
        name: l.name.trim(),
        note: l.note.trim(),
        ...statsField(l.stats),
      })),
      lang,
    });
    onClose();
  };

  if (all.length === 0)
    return (
      <Modal title={t('rewardTitle')} onClose={onClose}>
        <p className="empty">{t('rewardNoPlayers')}</p>
      </Modal>
    );

  return (
    <Modal title={t('rewardTitle')} onClose={onClose}>
      <form className="reward-form" onSubmit={submit}>
        <fieldset>
          <legend>{t('rewardRecipients')}</legend>
          {all.map((c) => (
            <label key={c.id} className="check">
              <input
                type="checkbox"
                checked={picked.includes(c.id)}
                disabled={full && !picked.includes(c.id)}
                onChange={() => toggle(c.id)}
              />
              {c.name}
              {absent.includes(c) && <span className="muted"> ({t('standInOut')})</span>}
            </label>
          ))}
          {left.length > 0 && (
            <p className="row small" data-testid="reward-absent">
              <span className="grow">
                {t('rewardAbsent', { names: left.map((c) => c.name).join(', ') })}
              </span>
              <button
                type="button"
                className="secondary small"
                disabled={picked.length + left.length > MAX_REWARD_RECIPIENTS}
                onClick={(e) => {
                  // Der Knopf verschwindet: Fokus bleibt in der Auswahl.
                  e.currentTarget.closest('fieldset')?.querySelector('input')?.focus();
                  setPicked((p) => [...p, ...left.map((c) => c.id)]);
                }}
              >
                {t('rewardAbsentYes')}
              </button>
            </p>
          )}
        </fieldset>
        <div className="row">
          {(xpCount > 0 || !withSanity) && (
            <label className="field">
              <span>{t('rewardXp')}</span>
              <input
                type="number"
                className="num"
                min={0}
                max={MAX_REWARD_TOTAL}
                value={xp}
                onChange={(e) => setXp(clampTotal(e.target.value))}
              />
            </label>
          )}
          {withSanity && (
            <label className="field" title={t('rewardSanityHint')}>
              <span>{t('rewardSanity')}</span>
              <input
                className="num"
                placeholder={diceExpr('1d6')}
                maxLength={SANITY_GAIN_MAX_LENGTH}
                value={sanity}
                aria-invalid={badSanity}
                data-testid="reward-sanity"
                onChange={(e) => setSanity(e.target.value)}
              />
            </label>
          )}
          <label className="field">
            <span>{t('rewardCoins')}</span>
            <input
              type="number"
              className="num"
              min={0}
              max={MAX_REWARD_TOTAL}
              value={coins}
              onChange={(e) => setCoins(clampTotal(e.target.value))}
            />
          </label>
        </div>
        <label className="check">
          <input type="checkbox" checked={toParty} onChange={(e) => setToParty(e.target.checked)} />
          {t('rewardCoinsToParty')}
        </label>
        <p className="hint">
          {draft.monsters > 0 && t('rewardFromCombat', { xp: fmt(draft.xp), n: draft.monsters })}{' '}
          {xpCount > 0
            ? t('rewardEach', { xp: fmt(each) })
            : t(withSanity ? 'rewardSanityHint' : 'rewardNoXpField')}
        </p>
        <fieldset>
          <legend>{t('rewardLoot')}</legend>
          {loot.map((l, i) => (
            <div key={l.key} className="reward-loot">
              <input
                aria-label={t('rewardItemName')}
                placeholder={t('rewardItemName')}
                maxLength={80}
                value={l.name}
                onChange={(e) => patchLoot(i, { name: e.target.value })}
              />
              <input
                aria-label={t('itemQty')}
                type="number"
                className="num"
                min={1}
                max={99_999}
                value={l.qty}
                onChange={(e) =>
                  patchLoot(i, { qty: Math.min(99_999, Math.max(1, Number(e.target.value) || 1)) })
                }
              />
              <select
                aria-label={t('rewardItemTo')}
                value={l.to}
                onChange={(e) => patchLoot(i, { to: e.target.value })}
              >
                {all.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
                <option value={PARTY_TARGET}>{t('lootParty')}</option>
              </select>
              <input
                aria-label={t('rewardItemNote')}
                placeholder={t('rewardItemNote')}
                maxLength={MAX_REWARD_NOTE}
                value={l.note}
                onChange={(e) => patchLoot(i, { note: e.target.value })}
              />
              <button
                type="button"
                className="icon"
                aria-label={t('rewardRemoveItem')}
                onClick={() => setLoot((x) => x.filter((_, j) => j !== i))}
              >
                ✕
              </button>
              <GmUnidentified
                goods={l}
                noteMax={MAX_REWARD_NOTE}
                onMask={(cover) => patchLoot(i, maskDraft(l, cover))}
                onReveal={() => {
                  const { name, note, stats } = revealGoods(l);
                  patchLoot(i, { name, note: note.slice(0, MAX_REWARD_NOTE), stats });
                }}
              />
            </div>
          ))}
          {loot.length < MAX_REWARD_ITEMS && (
            <button
              type="button"
              className="secondary small"
              onClick={() =>
                setLoot((x) => [
                  ...x,
                  {
                    key: ++lootSeq.current,
                    to: chosen[0]?.id ?? all[0]!.id,
                    name: '',
                    qty: 1,
                    note: '',
                  },
                ])
              }
            >
              + {t('rewardAddItem')}
            </button>
          )}
        </fieldset>
        <div className="row">
          <button type="submit" disabled={chosen.length === 0 || empty || badSanity}>
            <Icon name="chest" /> {t('rewardGrant')}
          </button>
          <button type="button" className="secondary" onClick={onClose}>
            {t('rewardSkip')}
          </button>
        </div>
      </form>
    </Modal>
  );
}
