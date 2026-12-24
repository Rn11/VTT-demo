import { useMemo, useState, type FormEvent } from 'react';
import {
  PARTY_ITEM_NAME_MAX,
  PARTY_ITEM_NOTE_MAX,
  PARTY_QTY_MAX,
  PARTY_COINS_MAX,
  bardLevel,
  bardicDieAt,
  bardicUses,
  clearedBardic,
  hasCharges,
  partyMembers,
  partyRow,
  type Character,
  type PartyItem,
  type PartyRow,
} from '@vtt/shared';
import { send } from '../lib/socket';
import { editionOf, editionText } from '../lib/edition';
import { useGame } from '../lib/store';
import { actorId, useSpectator } from '../lib/rights';
import { t } from '../i18n';
import { Section, confirmDelete } from './ui';
import { LUCK_NAME } from './LuckReroll';
import { SessionPlanner } from './SessionPlanner';
import { ItemOffers } from './ItemOffers';
import { Shops } from './Shops';
import { statsText } from '../lib/itemText';
import { AidFor } from './AidButtons';
import { Unidentified } from './Unidentified';
import { ConditionChip } from './ConditionChip';

/** Gruppenübersicht (#91): Spielerbögen auf einen Blick, Gruppenkasse, Gruppeninventar. */

const dash = '–';

function hpClass(r: PartyRow): string {
  if (r.hp === null || !r.hpMax) return '';
  if (r.hp <= 0) return 'down';
  const share = r.hp / r.hpMax;
  // „critical“ färbt nur im Muster-Modus anders, gleiche Grenze wie der LP-Bogen der Figur.
  if (share <= 0.25) return 'low critical';
  return share <= 0.5 ? 'low' : '';
}

/** Inspiration bzw. Glücksmarke: SL vergibt und nimmt sie hier, Spieler sehen sie nur. */
function LuckChip({ r, isGm }: { r: PartyRow; isGm: boolean }) {
  const edition = useGame(editionOf);
  if (!r.luck) return null;
  const { kind, held } = r.luck;
  const name = t(editionText(LUCK_NAME[kind], edition));
  if (!isGm)
    return held ? (
      <div className="party-conds">
        <span className="chip" data-testid="party-luck">
          ✨ {name}
        </span>
      </div>
    ) : null;
  return (
    <button
      type="button"
      className={held ? 'small party-luck' : 'small secondary party-luck'}
      aria-pressed={held}
      aria-label={`${r.name}: ${name}`}
      title={t(held ? 'luckTake' : 'luckGive')}
      data-testid="party-luck"
      onClick={() => send({ type: 'character.update', id: r.id, values: { [kind]: !held } })}
    >
      ✨ {name}
    </button>
  );
}

/** Bardische Inspiration: gehaltener Würfel, sonst Knopf je eigenem Barden zum Geben. */
function BardicChip({ r, isGm, bards }: { r: PartyRow; isGm: boolean; bards: Character[] }) {
  if (r.templateId !== 'dnd5e') return null;
  if (r.bardic) {
    const held = `🎵 ${t('bardicHeldChip', { die: r.bardic })}`;
    return isGm ? (
      <button
        type="button"
        className="small party-luck"
        aria-label={`${r.name}: ${t('bardicHeldChip', { die: r.bardic })}`}
        title={t('luckTake')}
        data-testid="party-bardic"
        onClick={() => send({ type: 'character.update', id: r.id, values: { ...clearedBardic } })}
      >
        {held}
      </button>
    ) : (
      <div className="party-conds">
        <span className="chip" title={t('bardicHint')} data-testid="party-bardic">
          {held}
        </span>
      </div>
    );
  }
  const givers = bards.filter((c) => c.id !== r.id);
  if (!givers.length) return null;
  return (
    <div className="party-conds">
      {givers.map((c) => {
        const left = bardicUses(c);
        return (
          <button
            key={c.id}
            type="button"
            className="small secondary party-luck"
            disabled={left === 0}
            title={t('bardicGiveHint')}
            data-testid="bardic-give"
            onClick={() => send({ type: 'bardic.give', as: c.id, targetId: r.id })}
          >
            🎵 {(isGm || givers.length > 1) && `${c.name}: `}
            {t('bardicGive', { die: bardicDieAt(bardLevel(c)) })}
            {left !== null && ` · ${left}×`}
          </button>
        );
      })}
    </div>
  );
}

interface MemberProps {
  r: PartyRow;
  c: Character;
  isGm: boolean;
  bards: Character[];
  helpers: Character[];
}

function MemberCard({ r, c, isGm, bards, helpers }: MemberProps) {
  const pct = r.hp !== null && r.hpMax ? Math.max(0, Math.min(100, (r.hp / r.hpMax) * 100)) : null;
  return (
    <li className="party-card" data-testid="party-member">
      <div className="party-head">
        <strong>{r.name}</strong>
        <span className="party-stats">
          {r.ac !== null && (
            <span title={t('partyAc')}>
              {t('partyAcShort')} {r.ac}
            </span>
          )}
          {r.passive !== null && (
            <span title={t('partyPassive')}>
              {t('partyPassiveShort')} {r.passive}
            </span>
          )}
          {r.coins !== null && (
            <span title={t('partyCoins')} aria-label={`${t('partyCoins')} ${r.coins}`}>
              <span aria-hidden="true">🪙</span> {r.coins}
            </span>
          )}
        </span>
      </div>
      {(r.hp !== null || r.hpMax !== null) && (
        <div
          className={`party-hp ${hpClass(r)}`}
          title={t('partyHp')}
          role="meter"
          aria-label={t('partyHp')}
          aria-valuemin={0}
          aria-valuemax={r.hpMax ?? undefined}
          aria-valuenow={r.hp ?? undefined}
        >
          {pct !== null && <span className="bar" style={{ width: `${pct}%` }} />}
          <span className="txt">
            {t('partyHpShort')} {r.hp ?? dash}/{r.hpMax ?? dash}
            {r.hpTemp > 0 ? ` (+${r.hpTemp})` : ''}
          </span>
        </div>
      )}
      {(r.conditions.length > 0 || r.exhaustion > 0 || r.hunger > 0) && (
        <div className="party-conds">
          {r.conditions.map((c) => (
            <ConditionChip key={c} condition={c} />
          ))}
          {r.hunger > 0 && <span className="chip">{t('hunger', { n: r.hunger })}</span>}
          {r.exhaustion > 0 && (
            <span className="chip">{t('partyExhaustion', { n: r.exhaustion })}</span>
          )}
        </div>
      )}
      <AidFor target={c} helpers={helpers} />
      <LuckChip r={r} isGm={isGm} />
      <BardicChip r={r} isGm={isGm} bards={bards} />
      {r.slots.length > 0 && (
        <div className="party-line small">
          <span className="muted">{t('partySlots')}</span>{' '}
          {r.slots.map((s) => `${s.level}: ${s.left}/${s.max}`).join(' · ')}
        </div>
      )}
      {r.hitDice.length > 0 && (
        <div className="party-line small">
          <span className="muted">{t('partyHitDice')}</span>{' '}
          {r.hitDice.map((h) => `W${h.die} ${h.left}/${h.max}`).join(' · ')}
        </div>
      )}
    </li>
  );
}

/** Charaktere, mit denen der Betrachter Münzen/Gegenstände tauschen darf. */
function useMovers(members: Character[]): Character[] {
  const me = useGame((s) => s.me);
  return useMemo(
    () =>
      me?.role === 'gm'
        ? members
        : members
            .filter((c) => c.ownerPlayerId === actorId(me))
            // Vorausgewählt ist der erste: eigene vor vertretenen.
            .sort((a, b) => Number(!!a.standInFor) - Number(!!b.standInFor)),
    [members, me],
  );
}

function CharacterSelect({
  movers,
  value,
  onChange,
  none,
  label,
}: {
  movers: Character[];
  value: string;
  onChange: (id: string) => void;
  none?: string;
  label: string;
}) {
  return (
    <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
      {none !== undefined && <option value="">{none}</option>}
      {movers.map((c) => (
        <option key={c.id} value={c.id}>
          {c.name}
        </option>
      ))}
    </select>
  );
}

function Coins({ movers, isGm }: { movers: Character[]; isGm: boolean }) {
  const coins = useGame((s) => s.party.coins);
  const spectator = useSpectator();
  const [amount, setAmount] = useState('');
  const [chosen, setFrom] = useState('');
  // Charaktere laden nach oder wechseln den Besitzer: Auswahl immer aus der aktuellen Liste.
  const from = movers.some((c) => c.id === chosen) ? chosen : isGm ? '' : (movers[0]?.id ?? '');
  const n = Math.trunc(Number(amount));
  const valid = Number.isFinite(n) && n > 0 && n <= PARTY_COINS_MAX;
  const move = (sign: 1 | -1) => {
    if (!valid) return;
    send({ type: 'party.coins', delta: sign * n, ...(from ? { characterId: from } : {}) });
    setAmount('');
  };
  return (
    <Section title={t('partyFund')}>
      <p className="party-total" data-testid="party-coins">
        <span aria-hidden="true">🪙</span> <strong>{coins}</strong>{' '}
        <span className="muted small">{t('partyCoinsUnit')}</span>
      </p>
      {!spectator && (
        <>
          <div className="row wrap">
            <input
              type="number"
              min={1}
              inputMode="numeric"
              aria-label={t('partyAmount')}
              placeholder={t('partyAmount')}
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="narrow"
            />
            {(isGm || movers.length > 0) && (
              <CharacterSelect
                movers={movers}
                value={from}
                onChange={setFrom}
                none={isGm ? t('partyNoSheet') : undefined}
                label={t('partyWho')}
              />
            )}
          </div>
          <div className="row wrap">
            <button type="button" className="small" disabled={!valid} onClick={() => move(1)}>
              {t('partyDeposit')}
            </button>
            <button
              type="button"
              className="secondary small"
              disabled={!valid || n > coins}
              onClick={() => move(-1)}
            >
              {t('partyWithdraw')}
            </button>
            {isGm && (
              <button
                type="button"
                className="secondary small"
                disabled={coins <= 0}
                onClick={() => send({ type: 'party.split' })}
              >
                {t('partySplit')}
              </button>
            )}
          </div>
        </>
      )}
    </Section>
  );
}

function ItemRow({ it, movers }: { it: PartyItem; movers: Character[] }) {
  const [to, setTo] = useState(movers[0]?.id ?? '');
  const spectator = useSpectator();
  const target = movers.some((c) => c.id === to) ? to : (movers[0]?.id ?? '');
  const setQty = (qty: number) =>
    qty >= 1 && send({ type: 'party.item.save', item: { ...it, qty } });
  // „unerkannt“ steht schon an den Knöpfen darunter; Zuschauer haben keine.
  const stats = statsText(
    spectator || !it.stats ? it : { stats: { ...it.stats, secret: undefined } },
  );
  return (
    <li className="party-item" data-testid="party-item">
      <div className="row">
        <span className="grow">
          <strong>{it.name}</strong>
          {stats && <span className="muted small"> {stats}</span>}
          {it.note && <span className="muted small"> – {it.note}</span>}
        </span>
        {!spectator && (
          <button
            type="button"
            className="secondary small"
            aria-label={`${it.name}: ${t('partyLess')}`}
            disabled={it.qty <= 1}
            onClick={() => setQty(it.qty - 1)}
          >
            −
          </button>
        )}
        <span className="qty" aria-label={`${it.name}: ${it.qty}`}>
          {it.qty}×
        </span>
        {!spectator && (
          <button
            type="button"
            className="secondary small"
            aria-label={`${it.name}: ${t('partyMore')}`}
            disabled={it.qty >= PARTY_QTY_MAX || !!it.stats?.secret || hasCharges(it.stats)}
            onClick={() => setQty(it.qty + 1)}
          >
            +
          </button>
        )}
      </div>
      {!spectator && <Unidentified goods={it} at={{ in: 'party', itemId: it.id }} />}
      {!spectator && (
        <div className="row">
          {movers.length > 0 && (
            <>
              <CharacterSelect
                movers={movers}
                value={target}
                onChange={setTo}
                label={t('partyGiveTo')}
              />
              <button
                type="button"
                className="secondary small"
                disabled={!target}
                onClick={() =>
                  send({ type: 'party.item.give', id: it.id, characterId: target, qty: 1 })
                }
              >
                {t('partyTakeOne')}
              </button>
            </>
          )}
          <button
            type="button"
            className="secondary small danger"
            onClick={() => confirmDelete(it.name) && send({ type: 'party.item.remove', id: it.id })}
          >
            {t('delete')}
          </button>
        </div>
      )}
    </li>
  );
}

function Inventory({ movers }: { movers: Character[] }) {
  const items = useGame((s) => s.party.items);
  const spectator = useSpectator();
  const [name, setName] = useState('');
  const [qty, setQty] = useState('1');
  const [note, setNote] = useState('');
  const add = (e: FormEvent) => {
    e.preventDefault();
    const q = Math.max(1, Math.min(PARTY_QTY_MAX, Math.trunc(Number(qty)) || 1));
    if (!name.trim()) return;
    send({ type: 'party.item.save', item: { name: name.trim(), qty: q, note: note.trim() } });
    setName('');
    setQty('1');
    setNote('');
  };
  return (
    <Section title={t('partyInventory')}>
      {!spectator && (
        <form className="row wrap" onSubmit={add}>
          <input
            aria-label={t('partyItemName')}
            placeholder={t('partyItemName')}
            maxLength={PARTY_ITEM_NAME_MAX}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <input
            type="number"
            min={1}
            className="narrow"
            aria-label={t('partyQty')}
            value={qty}
            onChange={(e) => setQty(e.target.value)}
          />
          <input
            aria-label={t('partyItemNote')}
            placeholder={t('partyItemNote')}
            maxLength={PARTY_ITEM_NOTE_MAX}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
          <button type="submit" className="small" disabled={!name.trim()}>
            {t('partyAdd')}
          </button>
        </form>
      )}
      {items.length === 0 ? (
        <p className="muted small">{t('partyInventoryEmpty')}</p>
      ) : (
        <ul className="party-items">
          {items.map((it) => (
            <ItemRow key={it.id} it={it} movers={movers} />
          ))}
        </ul>
      )}
    </Section>
  );
}

export function PartyPanel() {
  const characters = useGame((s) => s.characters);
  const isGm = useGame((s) => s.me?.role === 'gm');
  const members = useMemo(() => partyMembers(Object.values(characters)), [characters]);
  const rows = useMemo(() => members.map(partyRow), [members]);
  const movers = useMovers(members);
  const spectator = useSpectator();
  const bards = spectator ? [] : movers.filter((c) => bardLevel(c) > 0);
  return (
    <div className="panel party-panel">
      <ItemOffers />
      <SessionPlanner />
      <Section title={t('partyOverview')}>
        {rows.length === 0 ? (
          <p className="muted small">{t('partyNone')}</p>
        ) : (
          <ul className="party-cards">
            {rows.map((r, i) => (
              <MemberCard
                key={r.id}
                r={r}
                c={members[i]!}
                isGm={isGm}
                bards={bards}
                helpers={spectator ? [] : movers}
              />
            ))}
          </ul>
        )}
      </Section>
      <Shops movers={movers} isGm={isGm} />
      <Coins movers={movers} isGm={isGm} />
      <Inventory movers={movers} />
    </div>
  );
}
