import { describe, expect, it } from 'vitest';
import {
  SHOP_ADD_MAX,
  SHOP_PRESETS,
  basePriceOf,
  builtinEntry,
  buyTotal,
  clientMessage,
  entryPrice,
  normalizeShops,
  playerShops,
  presetEntryIds,
  sellTotal,
  wareOfEntry,
  type Shop,
  type ShopPreset,
  type ShopWare,
} from '../src';

const ware = (p: Partial<ShopWare>): ShopWare => ({
  id: 'w',
  name: 'Seil',
  note: '',
  price: 1,
  stock: null,
  ...p,
});
const shop = (p: Partial<Shop> = {}): Shop => ({
  id: 's',
  name: 'Krämer',
  open: true,
  buyPct: 100,
  sellPct: 50,
  wares: [],
  ...p,
});

describe('Händler: Preise', () => {
  it('rundet beim Kauf auf und beim Verkauf ab, ohne Rechenfehler bei Bruchteilen', () => {
    expect(buyTotal(shop(), ware({ price: 0.01 }), 1)).toBe(1);
    expect(buyTotal(shop(), ware({ price: 0.01 }), 100)).toBe(1);
    expect(buyTotal(shop(), ware({ price: 0.1 }), 30)).toBe(3);
    expect(buyTotal(shop({ buyPct: 110 }), ware({ price: 10 }), 1)).toBe(11);
    expect(buyTotal(shop({ buyPct: 80 }), ware({ price: 15 }), 1)).toBe(12);
    expect(sellTotal(shop(), 15, 1)).toBe(7);
    expect(sellTotal(shop(), 0.01, 1)).toBe(0);
  });

  it('ohne Preis unverkäuflich, geschenkt ist erlaubt', () => {
    expect(buyTotal(shop(), ware({ price: null }), 1)).toBeNull();
    expect(buyTotal(shop(), ware({ price: 0 }), 5)).toBe(0);
  });

  it('kauft nie teurer an, als er verkauft', () => {
    const s = shop({ buyPct: 50, sellPct: 200 });
    expect(sellTotal(s, 10, 3)).toBeLessThanOrEqual(buyTotal(s, ware({ price: 10 }), 3)!);
  });

  it('kennt Preise aus Sortiment und SRD-Liste, Magie nur aus dem Sortiment', () => {
    const plain = { name: 'langschwert', note: 'geerbt', stats: { roll: '1d8' } };
    const magic = { ...plain, stats: { roll: '1d8', magic: { bonus: 1 } } };
    expect(basePriceOf(shop(), plain, 'dnd5e')).toBe(15);
    expect(basePriceOf(shop(), { ...plain, name: 'Longsword' }, 'dnd5e')).toBe(15);
    expect(basePriceOf(shop(), plain, 'coc7')).toBeNull();
    expect(basePriceOf(shop(), magic, 'dnd5e')).toBeNull();
    const own = shop({ wares: [ware({ name: 'Langschwert', price: 20 })] });
    expect(basePriceOf(own, plain, 'coc7')).toBe(20);
    expect(basePriceOf(own, magic, 'dnd5e')).toBeNull();
  });

  it('nimmt nichts Angebrochenes an', () => {
    const kit = (uses: number) => ({
      name: 'Heilerausrüstung',
      note: '',
      stats: { uses, usesMax: 10 },
    });
    expect(basePriceOf(shop(), kit(10), 'dnd5e')).toBe(5);
    expect(basePriceOf(shop(), kit(9), 'dnd5e')).toBeNull();
  });
});

describe('Händler: Sortiment und Nachrichten', () => {
  it.each(Object.keys(SHOP_PRESETS) as ShopPreset[])('Vorlage %s: alles mit Preis', (preset) => {
    const wares = presetEntryIds(preset).map((id) => wareOfEntry(builtinEntry(id)!));
    expect(wares.length).toBeLessThanOrEqual(SHOP_ADD_MAX);
    expect(wares.every((w) => w.price !== null)).toBe(true);
    const msg = { type: 'shop.create', name: 'Laden', wares };
    expect(clientMessage.safeParse(msg).success).toBe(true);
    // Muss durch die WebSocket-Grenze von 64 KiB passen.
    expect(JSON.stringify(msg).length).toBeLessThan(64 * 1024);
  });

  it('Magisches hat keinen Listenpreis', () => {
    expect(entryPrice({ id: 'srd-i-flame-tongue' })).toBeNull();
    expect(entryPrice({ id: 'sd-i-torch' })).toBeNull();
  });

  it('Spieler kennen nur offene Läden, Unbrauchbares fällt weg', () => {
    const closed = shop({ id: 'zu', open: false });
    expect(playerShops([shop(), closed]).map((s) => s.id)).toEqual(['s']);
    expect(normalizeShops([shop(), { id: 'kaputt' }, 7]).map((s) => s.id)).toEqual(['s']);
    expect(normalizeShops(null)).toEqual([]);
  });

  it('lehnt unsinnige Mengen und Preise ab', () => {
    const buy = { type: 'shop.buy', id: 's', wareId: 'w', to: 'c', total: 1 };
    expect(clientMessage.safeParse({ ...buy, qty: 1 }).success).toBe(true);
    for (const qty of [0, -1, 1.5, 1000])
      expect(clientMessage.safeParse({ ...buy, qty }).success).toBe(false);
    const set = { type: 'shop.ware.set', id: 's', wareId: 'w' };
    expect(clientMessage.safeParse({ ...set, price: -1 }).success).toBe(false);
    expect(clientMessage.parse({ ...set, price: 0.019 })).toMatchObject({ price: 0.02 });
  });
});
