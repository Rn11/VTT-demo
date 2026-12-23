import { useMemo, useState, type ReactNode } from 'react';
import {
  PARTY_TARGET,
  SHOP_QTY_MAX,
  buyTotal,
  type Character,
  type PartyItem,
  type Shop,
  type ShopWare,
} from '@vtt/shared';
import { statsText } from '../lib/itemText';
import { useSpectator } from '../lib/rights';
import { maxBuy, purseOf, sellables, type Sellable } from '../lib/shop';
import { currentSpeaker } from '../lib/speaker';
import { send } from '../lib/socket';
import { useGame } from '../lib/store';
import { t, type TextKey } from '../i18n';
import { ShopEditor } from './ShopEditor';
import { Modal } from './ui';

type Tab = 'stock' | 'buy' | 'sell';
const TAB_LABEL: Record<Tab, TextKey> = {
  stock: 'shopTabStock',
  buy: 'shopTabBuy',
  sell: 'shopTabSell',
};

/** Name, Werte und Notiz einer Ware. */
function WareName({ item }: { item: Pick<PartyItem, 'name' | 'note' | 'stats'> }) {
  return (
    <span className="shop-name">
      <strong>{item.name}</strong>
      {statsText(item) && <span className="muted small"> {statsText(item)}</span>}
      {item.note && (
        <span className="muted small shop-note" title={item.note}>
          {item.note}
        </span>
      )}
    </span>
  );
}

/** Anzahl wählen und handeln; der Knopf nennt den Gesamtpreis. */
function Deal({
  name,
  max,
  total,
  label,
  purse,
  onDeal,
}: {
  name: string;
  max: number;
  total: (n: number) => number;
  label: 'shopBuyFor' | 'shopSellFor';
  /** Verfügbares Geld beim Kaufen; null = unbekannt, der Server prüft. */
  purse?: number | null;
  onDeal: (n: number, total: number) => void;
}) {
  const [text, setText] = useState('1');
  // Ohne Feld (nur noch ein Stück) gilt eine früher getippte Anzahl nicht mehr.
  const n = max > 1 ? Number(text) : 1;
  const valid = Number.isInteger(n) && n >= 1 && n <= max;
  const sum = total(valid ? n : 1);
  const short = purse !== undefined && purse !== null && sum > purse;
  const caption = t(label, { n: sum });
  return (
    <>
      {max > 1 && (
        <input
          type="number"
          min={1}
          max={max}
          aria-label={`${name}: ${t('partyQty')}`}
          value={text}
          onFocus={(e) => e.target.select()}
          onChange={(e) => setText(e.target.value)}
        />
      )}
      <button
        type="button"
        className="small"
        aria-label={`${name}: ${caption}`}
        disabled={!valid || short || (label === 'shopSellFor' && sum <= 0)}
        onClick={() => {
          onDeal(n, sum);
          setText('1');
        }}
      >
        {caption}
      </button>
    </>
  );
}

function BuyRow({
  shop,
  ware,
  to,
  purse,
  canTrade,
}: {
  shop: Shop;
  ware: ShopWare;
  to: string;
  purse: number | null;
  canTrade: boolean;
}) {
  const max = maxBuy(ware);
  const price = buyTotal(shop, ware, 1);
  return (
    <li data-testid="shop-ware">
      <WareName item={ware} />
      <span className="shop-act">
        {ware.stock !== null && (
          <span className="muted small">
            {ware.stock > 0 ? t('shopLeft', { n: ware.stock }) : t('shopSoldOutTag')}
          </span>
        )}
        {price === null && <span className="muted small">{t('shopNoPriceTag')}</span>}
        {price !== null && !canTrade && <strong>{t('shopPurse', { n: price })}</strong>}
        {price !== null && canTrade && max > 0 && (
          <Deal
            name={ware.name}
            max={max}
            total={(n) => buyTotal(shop, ware, n) ?? 0}
            label="shopBuyFor"
            purse={purse}
            onDeal={(qty, total) =>
              send({ type: 'shop.buy', id: shop.id, wareId: ware.id, qty, to, total })
            }
          />
        )}
      </span>
    </li>
  );
}

function SellRow({ shop, row }: { shop: Shop; row: Sellable }) {
  const max = Math.min(row.item.qty, SHOP_QTY_MAX);
  return (
    <li data-testid="shop-sell">
      <WareName item={row.item} />
      <span className="shop-act">
        {row.item.qty > 1 && <span className="muted small">{row.item.qty}×</span>}
        {row.gain(max) > 0 ? (
          <Deal
            name={row.item.name}
            max={max}
            total={row.gain}
            label="shopSellFor"
            onDeal={(qty, total) =>
              send({ type: 'shop.sell', id: shop.id, from: row.from, qty, total })
            }
          />
        ) : (
          <span className="muted small" title={t('shopWontBuyHint')}>
            {t('shopWontBuy')}
          </span>
        )}
      </span>
    </li>
  );
}

/** Kaufen und Verkaufen für einen Charakter oder die Gruppe. */
function Trade({ shop, tab, movers }: { shop: Shop; tab: 'buy' | 'sell'; movers: Character[] }) {
  const party = useGame((s) => s.party);
  const characters = useGame((s) => s.characters);
  const spectator = useSpectator();
  const [chosen, setChosen] = useState(() => currentSpeaker() ?? '');
  const mover =
    chosen === PARTY_TARGET ? undefined : (movers.find((c) => c.id === chosen) ?? movers[0]);
  const target = mover?.id ?? PARTY_TARGET;
  const purse = mover ? purseOf(mover) : party.coins;
  const canTrade = shop.open && !spectator;
  const rows = useMemo(
    () =>
      tab === 'sell'
        ? sellables(shop, mover ?? PARTY_TARGET, party, Object.values(characters))
        : [],
    [tab, shop, mover, party, characters],
  );
  let list: ReactNode;
  if (tab === 'buy')
    list =
      shop.wares.length === 0 ? (
        <p className="muted small">{t('shopEmpty')}</p>
      ) : (
        <ul className="shop-list">
          {shop.wares.map((w) => (
            <BuyRow key={w.id} shop={shop} ware={w} to={target} purse={purse} canTrade={canTrade} />
          ))}
        </ul>
      );
  else
    list =
      rows.length === 0 ? (
        <p className="muted small">{t('shopNothingToSell')}</p>
      ) : (
        <ul className="shop-list">
          {canTrade && rows.map((r) => <SellRow key={r.key} shop={shop} row={r} />)}
        </ul>
      );
  return (
    <div className="shop-pane">
      {!shop.open && <p className="muted small">{t('shopClosedNote')}</p>}
      {canTrade && (
        <div className="row">
          <label className="row grow">
            {t(tab === 'buy' ? 'shopFor' : 'shopFrom')}
            <select className="grow" value={target} onChange={(e) => setChosen(e.target.value)}>
              {movers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
              <option value={PARTY_TARGET}>{t('lootParty')}</option>
            </select>
          </label>
          {purse !== null && (
            <span data-testid="shop-purse">
              <span aria-hidden="true">🪙</span> {t('shopPurse', { n: purse })}
            </span>
          )}
        </div>
      )}
      {list}
      {canTrade && <p className="muted small">{t('shopRounding')}</p>}
    </div>
  );
}

/** Laden: Spieler kaufen und verkaufen, die SL pflegt dazu Sortiment und Preise. */
export function ShopDialog({
  shop,
  movers,
  isGm,
  onClose,
}: {
  shop: Shop;
  movers: Character[];
  isGm: boolean;
  onClose: () => void;
}) {
  const spectator = useSpectator();
  const [tab, setTab] = useState<Tab>(isGm ? 'stock' : 'buy');
  const tabs: Tab[] = [
    ...(isGm ? (['stock'] as const) : []),
    'buy',
    ...(spectator ? [] : (['sell'] as const)),
  ];
  return (
    <Modal title={shop.name} onClose={onClose}>
      {tabs.length > 1 && (
        <div className="shop-tabs" role="group" aria-label={shop.name}>
          {tabs.map((x) => (
            <button
              key={x}
              type="button"
              className={x === tab ? 'small' : 'small secondary'}
              aria-pressed={x === tab}
              onClick={() => setTab(x)}
            >
              {t(TAB_LABEL[x])}
            </button>
          ))}
        </div>
      )}
      {tab === 'stock' ? (
        <ShopEditor shop={shop} onClose={onClose} />
      ) : (
        <Trade shop={shop} tab={tab} movers={movers} />
      )}
    </Modal>
  );
}
