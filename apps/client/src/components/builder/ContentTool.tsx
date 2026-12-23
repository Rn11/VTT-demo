import {
  LOOT_NOTE_MAX,
  LOOT_TITLE_MAX,
  MAX_GROUP_COUNT,
  PARTY_COINS_MAX,
  PARTY_ITEM_NAME_MAX,
  PARTY_QTY_MAX,
} from '@vtt/shared';
import type { LayoutEncounter, LayoutItem, LayoutLoot, LayoutTrap } from '@vtt/shared/mapgen';
import { findCompendiumEntry, entryName } from '../../lib/compendium';
import { t } from '../../i18n';
import { NumField } from '../NumField';
import { ITEM_ICON, ITEM_LABEL } from './palette';

type Edit<T> = { item: T; onChange: (item: T) => void };

const itemName = (item: LayoutItem): string => item.name || t(ITEM_LABEL[item.kind]);

function TrapFields({ item, onChange }: Edit<LayoutTrap>) {
  return (
    <>
      <label className="row">
        <span className="grow">{t('regionTrapDc')}</span>
        <NumField
          className="narrow"
          value={item.dc}
          min={1}
          max={40}
          onCommit={(v) => v !== null && onChange({ ...item, dc: v })}
        />
      </label>
      <label className="builder-field">
        {t('regionTrapDamage')}
        <input
          value={item.damage}
          maxLength={60}
          onChange={(e) => onChange({ ...item, damage: e.target.value })}
        />
      </label>
    </>
  );
}

function LootFields({ item, onChange }: Edit<LayoutLoot>) {
  type Row = LayoutLoot['items'][number];
  const patch = (index: number, change: Partial<Row> | null) =>
    onChange({
      ...item,
      items: item.items.flatMap((r, i) =>
        i !== index ? [r] : change ? [{ ...r, ...change }] : [],
      ),
    });
  return (
    <>
      <label className="row">
        <span className="grow">{t('partyCoinsUnit')}</span>
        <NumField
          className="narrow"
          value={item.coins}
          min={0}
          max={PARTY_COINS_MAX}
          onCommit={(v) => v !== null && onChange({ ...item, coins: v })}
        />
      </label>
      {item.items.map((r, i) => (
        // Zeilen haben keine eigene Kennung; der Name darf doppelt vorkommen.
        <div key={i} className="builder-loot">
          <input
            aria-label={t('partyItemName')}
            value={r.name}
            maxLength={PARTY_ITEM_NAME_MAX}
            onChange={(e) => patch(i, { name: e.target.value })}
          />
          <NumField
            aria-label={t('partyQty')}
            value={r.qty}
            min={1}
            max={PARTY_QTY_MAX}
            onCommit={(v) => v !== null && patch(i, { qty: v })}
          />
          <button
            type="button"
            className="icon-btn"
            aria-label={`${t('rewardRemoveItem')}: ${r.name}`}
            title={t('rewardRemoveItem')}
            onClick={() => patch(i, null)}
          >
            ×
          </button>
          {r.note && (
            <input
              className="note"
              aria-label={t('partyItemNote')}
              value={r.note}
              maxLength={LOOT_NOTE_MAX}
              onChange={(e) => patch(i, { note: e.target.value })}
            />
          )}
        </div>
      ))}
    </>
  );
}

function EncounterFields({ item, onChange }: Edit<LayoutEncounter>) {
  return (
    <>
      {item.groups.map((g, i) => {
        const entry = findCompendiumEntry(g.entryId);
        const cr = entry?.monster?.cr;
        return (
          <label key={g.entryId} className="row">
            <span className="grow">
              {entry ? entryName(entry) : '?'}
              {cr && ` (${t('compCr')} ${cr})`}
            </span>
            <NumField
              className="narrow"
              value={g.count}
              min={1}
              max={MAX_GROUP_COUNT}
              onCommit={(v) =>
                v !== null &&
                onChange({
                  ...item,
                  groups: item.groups.map((x, j) => (j === i ? { ...x, count: v } : x)),
                })
              }
            />
          </label>
        );
      })}
    </>
  );
}

type Props = {
  items: readonly LayoutItem[];
  selected: number;
  onSelect: (index: number) => void;
  /** null = entfernen. */
  onChange: (index: number, item: LayoutItem | null) => void;
};

/** Werkzeug „Inhalt“: Fallen, Beute und Begegnungen durchsehen, ändern, entfernen. */
export function ContentTool({ items, selected, onSelect, onChange }: Props) {
  const item = items[selected];
  if (items.length === 0) return <p className="builder-hint">{t('builderNoContent')}</p>;
  const change = (next: LayoutItem) => onChange(selected, next);
  return (
    <>
      {item && (
        <div key={selected} className="builder-item" data-testid="builder-item">
          <input
            aria-label={t('builderItemName')}
            value={item.name}
            maxLength={LOOT_TITLE_MAX}
            onChange={(e) => change({ ...item, name: e.target.value })}
          />
          {item.kind === 'trap' && <TrapFields item={item} onChange={change} />}
          {item.kind === 'loot' && <LootFields item={item} onChange={change} />}
          {item.kind === 'encounter' && <EncounterFields item={item} onChange={change} />}
          <button
            type="button"
            className="small secondary"
            onClick={() => onChange(selected, null)}
          >
            {t('delete')}
          </button>
        </div>
      )}
      <h3>{t('builderContent')}</h3>
      <ul className="builder-items">
        {items.map((it, i) => (
          <li key={i}>
            <button
              type="button"
              className={i === selected ? 'active' : ''}
              aria-pressed={i === selected}
              onClick={() => onSelect(i === selected ? -1 : i)}
            >
              <span aria-hidden="true">{ITEM_ICON[it.kind]}</span> {itemName(it)}
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}
