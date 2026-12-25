import {
  LOOT_ITEMS_MAX,
  LOOT_NOTE_MAX,
  PARTY_COINS_MAX,
  PARTY_ITEM_NAME_MAX,
  PARTY_QTY_MAX,
  wareOfEntry,
  type CompendiumEntry,
} from '@vtt/shared';
import { LOOT_TIERS, type LayoutLoot } from '@vtt/shared/mapgen';
import { entryName } from '../../lib/compendium';
import { rollChest } from '../../lib/dungeon';
import { t } from '../../i18n';
import { NumField } from '../NumField';
import { CompendiumFind } from './CompendiumFind';
import { TextField } from './TextField';
import { focusForm, type ItemEdit } from './itemEdit';
import { newSeed } from './seed';

type Row = LayoutLoot['items'][number];

/** Kompendium-Eintrag samt Werten als Beutezeile. */
function rowOf(entry: CompendiumEntry): Row {
  const { note, stats } = wareOfEntry(entry);
  const name = entryName(entry).slice(0, PARTY_ITEM_NAME_MAX).trim();
  return { name, qty: 1, note: note.slice(0, LOOT_NOTE_MAX).trim(), ...(stats ? { stats } : {}) };
}

/** Münzen und Gegenstände einer Truhe: von Hand, aus dem Kompendium oder gewürfelt. */
export function LootItemFields({ item, party, onChange }: ItemEdit<LayoutLoot>) {
  const full = item.items.length >= LOOT_ITEMS_MAX;
  const add = (row: Row) => onChange({ ...item, items: [...item.items, row] });
  const addEntry = (entry: CompendiumEntry) => {
    const row = rowOf(entry);
    const known = item.items.findIndex((r) => r.name === row.name);
    if (known < 0) add(row);
    else patch(known, { qty: Math.min(PARTY_QTY_MAX, item.items[known]!.qty + 1) });
  };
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
          <TextField
            aria-label={t('partyItemName')}
            value={r.name}
            maxLength={PARTY_ITEM_NAME_MAX}
            onCommit={(name) => patch(i, { name })}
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
            onClick={(e) => {
              focusForm(e);
              patch(i, null);
            }}
          >
            ×
          </button>
          {r.note && (
            <TextField
              className="note"
              aria-label={t('partyItemNote')}
              value={r.note}
              maxLength={LOOT_NOTE_MAX}
              onCommit={(note) => patch(i, { note })}
            />
          )}
        </div>
      ))}
      {!full && (
        <>
          <button
            type="button"
            className="small secondary"
            onClick={() => add({ name: '', qty: 1, note: '' })}
          >
            + {t('rewardAddItem')}
          </button>
          <CompendiumFind
            kind="item"
            label={t('builderFindItem')}
            system={party.system}
            onPick={addEntry}
          />
        </>
      )}
      <div className="builder-roll" role="group" aria-label={t('builderRollLoot')}>
        <span>🎲 {t('builderRollLoot')}</span>
        {LOOT_TIERS.map((tier) => (
          <button
            key={tier}
            type="button"
            className="small secondary"
            onClick={() => onChange({ ...item, ...rollChest(tier, newSeed(), party) })}
          >
            {t(`builderLoot_${tier}`)}
          </button>
        ))}
      </div>
    </>
  );
}
