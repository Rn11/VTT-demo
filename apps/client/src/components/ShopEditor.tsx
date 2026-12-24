import { useMemo, useState, type FormEvent } from 'react';
import {
  PARTY_ITEM_NAME_MAX,
  PARTY_ITEM_NOTE_MAX,
  PARTY_QTY_MAX,
  SHOP_NAME_MAX,
  SHOP_PCT_MAX,
  SHOP_PRICE_MAX,
  SHOP_WARES_MAX,
  adventureSystem,
  entryPrice,
  wareOfEntry,
  type Shop,
  type ShopWare,
  type WareInput,
} from '@vtt/shared';
import { entryName, filterEntries } from '../lib/compendium';
import { statsText } from '../lib/itemText';
import { send } from '../lib/socket';
import { useGame } from '../lib/store';
import { editionOf } from '../lib/edition';
import { t } from '../i18n';
import { Icon } from './Icon';
import { Unidentified } from './Unidentified';
import { NumField } from './NumField';
import { confirmDelete } from './ui';

const HITS_MAX = 8;

const addWare = (shop: Shop, ware: WareInput) =>
  send({ type: 'shop.ware.add', id: shop.id, wares: [ware] });

/** Name, Öffnung und Preisniveau; gespeichert wird beim Verlassen des Felds. */
function ShopSettings({ shop, onClose }: { shop: Shop; onClose: () => void }) {
  const [name, setName] = useState(shop.name);
  const set = (patch: Partial<Pick<Shop, 'name' | 'open' | 'buyPct' | 'sellPct'>>) =>
    send({ type: 'shop.set', id: shop.id, ...patch });
  const rename = () => {
    const next = name.trim();
    if (!next) return setName(shop.name);
    if (next !== shop.name) set({ name: next });
  };
  const pct = (key: 'buyPct' | 'sellPct') => (v: number | null) => {
    if (v !== null && v !== shop[key]) set({ [key]: v });
  };
  return (
    <>
      <div className="row">
        <input
          className="grow"
          aria-label={t('shopNew')}
          maxLength={SHOP_NAME_MAX}
          value={name}
          onChange={(e) => setName(e.target.value)}
          onBlur={rename}
        />
        <button
          type="button"
          className="secondary small danger"
          onClick={() => {
            if (!confirmDelete(shop.name)) return;
            send({ type: 'shop.remove', id: shop.id });
            onClose();
          }}
        >
          <Icon name="trash" size={14} /> {t('delete')}
        </button>
      </div>
      <label className="check">
        <input
          type="checkbox"
          checked={shop.open}
          onChange={(e) => set({ open: e.target.checked })}
        />
        {t('shopIsOpen')}
      </label>
      <div className="shop-pct">
        <label>
          {t('shopBuyPct')}
          <NumField value={shop.buyPct} min={0} max={SHOP_PCT_MAX} onCommit={pct('buyPct')} />
        </label>
        <label>
          {t('shopSellPct')}
          <NumField value={shop.sellPct} min={0} max={SHOP_PCT_MAX} onCommit={pct('sellPct')} />
        </label>
      </div>
      <p className="muted small">{t('shopPctHint')}</p>
    </>
  );
}

function WareRow({ shop, ware }: { shop: Shop; ware: ShopWare }) {
  const set = (patch: Partial<Pick<ShopWare, 'price' | 'stock'>>) =>
    send({ type: 'shop.ware.set', id: shop.id, wareId: ware.id, ...patch });
  return (
    <li data-testid="shop-ware">
      <span className="shop-name" title={ware.note}>
        <strong>{ware.name}</strong>
        {statsText(ware) && <span className="muted small"> {statsText(ware)}</span>}
      </span>
      <span className="shop-act">
        <label className="small" title={t('shopPriceHint')}>
          {t('shopPrice')}
          <NumField
            aria-label={`${ware.name}: ${t('shopPrice')}`}
            value={ware.price}
            min={0}
            max={SHOP_PRICE_MAX}
            decimal
            nullable
            placeholder="–"
            onCommit={(price) => price !== ware.price && set({ price })}
          />
        </label>
        <label className="small" title={t('shopStockHint')}>
          {t('shopStock')}
          <NumField
            aria-label={`${ware.name}: ${t('shopStock')}`}
            value={ware.stock}
            min={0}
            max={PARTY_QTY_MAX}
            nullable
            placeholder="∞"
            onCommit={(stock) => stock !== ware.stock && set({ stock })}
          />
        </label>
        <button
          type="button"
          className="icon-btn"
          aria-label={`${t('shopRemoveWare')}: ${ware.name}`}
          title={t('shopRemoveWare')}
          onClick={() => send({ type: 'shop.ware.remove', id: shop.id, wareId: ware.id })}
        >
          ×
        </button>
      </span>
      <Unidentified goods={ware} at={{ in: 'shop', shopId: shop.id, itemId: ware.id }} />
    </li>
  );
}

/** Eigene Ware; Preis und Bestand stehen danach in der Liste. */
function OwnWare({ shop }: { shop: Shop }) {
  const [name, setName] = useState('');
  const [note, setNote] = useState('');
  const add = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    addWare(shop, { name: name.trim(), note: note.trim(), price: null, stock: null });
    setName('');
    setNote('');
  };
  return (
    <form className="row" onSubmit={add}>
      <input
        className="grow"
        aria-label={t('partyItemName')}
        placeholder={t('partyItemName')}
        maxLength={PARTY_ITEM_NAME_MAX}
        value={name}
        onChange={(e) => setName(e.target.value)}
      />
      <input
        className="grow"
        aria-label={t('partyItemNote')}
        placeholder={t('partyItemNote')}
        maxLength={PARTY_ITEM_NOTE_MAX}
        value={note}
        onChange={(e) => setNote(e.target.value)}
      />
      <button type="submit" className="small" disabled={!name.trim()}>
        {t('shopAddWare')}
      </button>
    </form>
  );
}

/** Gegenstände aus dem Kompendium samt Werten und Listenpreis übernehmen. */
function FindWare({ shop }: { shop: Shop }) {
  const custom = useGame((s) => s.compendium);
  const characters = useGame((s) => s.characters);
  const edition = useGame(editionOf);
  const [query, setQuery] = useState('');
  const hits = useMemo(() => {
    if (!query.trim()) return [];
    const system = adventureSystem(Object.values(characters));
    return filterEntries(Object.values(custom), 'item', query, {
      system: system ?? 'all',
      edition,
    }).slice(0, HITS_MAX);
  }, [custom, characters, query, edition]);
  return (
    <>
      <input
        type="search"
        aria-label={t('shopFindWare')}
        placeholder={t('shopFindWare')}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      {query.trim() && hits.length === 0 && (
        <p className="muted small" role="status">
          {t('shopNoHits')}
        </p>
      )}
      {hits.length > 0 && (
        <ul className="shop-list" data-testid="shop-hits">
          {hits.map((e) => {
            const price = entryPrice(e);
            return (
              <li key={e.id}>
                <span className="shop-name">
                  {entryName(e)} <span className="muted small">{e.meta}</span>
                </span>
                <span className="shop-act">
                  {price !== null && <span className="muted small">🪙 {price}</span>}
                  <button
                    type="button"
                    className="secondary small"
                    aria-label={`${t('partyAdd')}: ${entryName(e)}`}
                    onClick={() => addWare(shop, { ...wareOfEntry(e), name: entryName(e) })}
                  >
                    +
                  </button>
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}

/** SL: Laden einrichten und bestücken. Jede Änderung gilt sofort. */
export function ShopEditor({ shop, onClose }: { shop: Shop; onClose: () => void }) {
  return (
    <div className="shop-pane">
      <ShopSettings shop={shop} onClose={onClose} />
      {shop.wares.length === 0 ? (
        <p className="muted small">{t('shopEmpty')}</p>
      ) : (
        <ul className="shop-list">
          {shop.wares.map((w) => (
            <WareRow key={w.id} shop={shop} ware={w} />
          ))}
        </ul>
      )}
      {shop.wares.length < SHOP_WARES_MAX && (
        <>
          <FindWare shop={shop} />
          <OwnWare shop={shop} />
        </>
      )}
    </div>
  );
}
