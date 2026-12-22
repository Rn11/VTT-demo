import { useMemo, useState } from 'react';
import { PARTY_TARGET, partyMembers, type Character, type SheetItem } from '@vtt/shared';
import { offerLabel } from '../lib/offers';
import { actorId, useSpectator } from '../lib/rights';
import { send } from '../lib/socket';
import { useGame } from '../lib/store';
import { t } from '../i18n';

/** Offene Angebote: annehmen, ablehnen oder zurückziehen. Mit `characterId` nur die eines Bogens. */
export function ItemOffers({ characterId }: { characterId?: string }) {
  const offers = useGame((s) => s.offers);
  const characters = useGame((s) => s.characters);
  const me = useGame((s) => actorId(s.me));
  const spectator = useSpectator();
  const shown = offers.filter(
    (o) => !characterId || o.fromId === characterId || o.toId === characterId,
  );
  if (shown.length === 0) return null;
  return (
    <ul className="item-offers" aria-label={t('offersTitle')} data-testid="item-offers">
      {shown.map((o) => {
        const p = {
          from: characters[o.fromId]?.name ?? '?',
          name: characters[o.toId]?.name ?? '?',
          item: offerLabel(o),
        };
        const receives = !!me && characters[o.toId]?.ownerPlayerId === me;
        return (
          <li key={o.id} className="party-item">
            <span>
              {t(receives ? 'offerIncoming' : 'offerOutgoing', p)}
              {o.note && <span className="muted small"> – {o.note}</span>}
            </span>
            {!spectator && (
              <div className="row">
                {receives && (
                  <button
                    type="button"
                    className="small"
                    aria-label={`${t('offerAccept')}: ${p.item}`}
                    onClick={() => send({ type: 'item.accept', id: o.id })}
                  >
                    {t('offerAccept')}
                  </button>
                )}
                <button
                  type="button"
                  className="secondary small"
                  aria-label={`${t(receives ? 'offerDecline' : 'offerWithdraw')}: ${p.item}`}
                  onClick={() => send({ type: 'item.decline', id: o.id })}
                >
                  {t(receives ? 'offerDecline' : 'offerWithdraw')}
                </button>
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** Gegenstand aus dem Bogen weitergeben: Empfänger und Anzahl wählen. */
export function GiveItem({
  c,
  it,
  index,
  onDone,
}: {
  c: Character;
  it: SheetItem;
  index: number;
  onDone: () => void;
}) {
  const characters = useGame((s) => s.characters);
  const me = useGame((s) => s.me);
  const others = useMemo(
    () => partyMembers(Object.values(characters)).filter((x) => x.id !== c.id),
    [characters, c.id],
  );
  const [chosen, setChosen] = useState('');
  const [qty, setQty] = useState('1');
  const to = others.some((x) => x.id === chosen) ? chosen : PARTY_TARGET;
  const n = it.qty > 1 ? Number(qty) : 1;
  const valid = Number.isInteger(n) && n >= 1 && n <= it.qty;
  const asks =
    to !== PARTY_TARGET && me?.role !== 'gm' && characters[to]?.ownerPlayerId !== actorId(me);
  return (
    <div className="give-item" role="group" aria-label={`${t('itemGive')}: ${it.name}`}>
      <div className="row">
        <select
          className="grow"
          aria-label={t('itemGiveTo')}
          value={to}
          onChange={(e) => setChosen(e.target.value)}
        >
          <option value={PARTY_TARGET}>{t('lootParty')}</option>
          {others.map((x) => (
            <option key={x.id} value={x.id}>
              {x.name}
            </option>
          ))}
        </select>
        {it.qty > 1 && (
          <input
            type="number"
            className="num"
            min={1}
            max={it.qty}
            aria-label={t('itemGiveQty')}
            value={qty}
            onFocus={(e) => e.target.select()}
            onChange={(e) => setQty(e.target.value)}
          />
        )}
        <button
          type="button"
          className="small"
          disabled={!valid}
          onClick={() => {
            send({ type: 'item.give', characterId: c.id, index, name: it.name, qty: n, to });
            onDone();
          }}
        >
          {t(asks ? 'itemOffer' : 'itemGive')}
        </button>
        <button type="button" className="secondary small" onClick={onDone}>
          {t('cancel')}
        </button>
      </div>
      {asks && <p className="muted small">{t('itemOfferHint')}</p>}
    </div>
  );
}
