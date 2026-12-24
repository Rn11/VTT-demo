import { useState, type FormEvent } from 'react';
import {
  SHOPS_MAX,
  SHOP_NAME_MAX,
  SHOP_PRESETS,
  type Character,
  type Shop,
  type ShopPreset,
} from '@vtt/shared';
import { PRESET_LABEL, presetWares } from '../lib/shop';
import { send } from '../lib/socket';
import { useGame } from '../lib/store';
import { editionOf } from '../lib/edition';
import { t } from '../i18n';
import { ShopDialog } from './ShopDialog';
import { Section } from './ui';

const PRESETS = Object.keys(SHOP_PRESETS) as ShopPreset[];

function NewShop() {
  const [name, setName] = useState('');
  const [preset, setPreset] = useState<ShopPreset | ''>('');
  const create = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const wares = preset ? presetWares(preset, editionOf(useGame.getState())) : [];
    send({ type: 'shop.create', name: name.trim(), wares });
    setName('');
    setPreset('');
  };
  return (
    <form className="row wrap" onSubmit={create}>
      <input
        aria-label={t('shopNew')}
        placeholder={t('shopNew')}
        maxLength={SHOP_NAME_MAX}
        value={name}
        onChange={(e) => setName(e.target.value)}
      />
      <label className="row">
        {t('shopPreset')}
        <select value={preset} onChange={(e) => setPreset(e.target.value as ShopPreset | '')}>
          <option value="">{t('shopPresetEmpty')}</option>
          {PRESETS.map((p) => (
            <option key={p} value={p}>
              {t(PRESET_LABEL[p])}
            </option>
          ))}
        </select>
      </label>
      <button type="submit" className="small" disabled={!name.trim()}>
        {t('shopCreate')}
      </button>
    </form>
  );
}

function ShopRow({ shop, isGm, onOpen }: { shop: Shop; isGm: boolean; onOpen: () => void }) {
  const label = t(isGm ? 'shopManage' : 'shopEnter');
  return (
    <li className="party-item" data-testid="shop">
      <div className="row">
        <strong className="grow">{shop.name}</strong>
        <button
          type="button"
          className="small"
          aria-label={`${shop.name}: ${label}`}
          onClick={onOpen}
        >
          {label}
        </button>
      </div>
      {isGm && (
        <label className="check">
          <input
            type="checkbox"
            checked={shop.open}
            onChange={(e) => send({ type: 'shop.set', id: shop.id, open: e.target.checked })}
          />
          {t('shopIsOpen')}
        </label>
      )}
    </li>
  );
}

/** Händler im Reiter Gruppe: SL legt an, öffnet und bestückt; Spieler sehen nur offene Läden. */
export function Shops({ movers, isGm }: { movers: Character[]; isGm: boolean }) {
  const shops = useGame((s) => s.shops);
  const [openId, setOpenId] = useState<string | null>(null);
  const shown = shops.find((s) => s.id === openId);
  // Geschlossen oder gelöscht: beim nächsten Öffnen nicht von selbst wieder aufklappen.
  if (openId && !shown) setOpenId(null);
  if (!isGm && shops.length === 0) return null;
  return (
    <Section title={t('shops')}>
      {shops.length === 0 && <p className="muted small">{t('shopsNone')}</p>}
      {shops.length > 0 && (
        <ul className="party-items">
          {shops.map((s) => (
            <ShopRow key={s.id} shop={s} isGm={isGm} onOpen={() => setOpenId(s.id)} />
          ))}
        </ul>
      )}
      {isGm && shops.length < SHOPS_MAX && <NewShop />}
      {shown && (
        <ShopDialog
          key={shown.id}
          shop={shown}
          movers={movers}
          isGm={isGm}
          onClose={() => setOpenId(null)}
        />
      )}
    </Section>
  );
}
