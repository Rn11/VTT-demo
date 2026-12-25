import { useRef } from 'react';
import { LOOT_TITLE_MAX } from '@vtt/shared';
import { LAYOUT_MAX_ITEMS, spaceAround, type LayoutItem, type MapLayout } from '@vtt/shared/mapgen';
import { t } from '../../i18n';
import { EncounterItemFields } from './EncounterItemFields';
import { LootItemFields } from './LootItemFields';
import { TextField } from './TextField';
import { TrapItemFields } from './TrapItemFields';
import type { BuilderParty } from './itemEdit';
import { ITEM_ICON, ITEM_KINDS, ITEM_LABEL, type ItemKind } from './palette';

const itemName = (item: LayoutItem): string => item.name || t(ITEM_LABEL[item.kind]);

type Props = {
  layout: MapLayout;
  party: BuilderParty;
  /** Bestehende Szene: Ihr Inhalt steht nicht im Bauplan. */
  inScene: boolean;
  /** Was der nächste Tipp auf freien Boden setzt; null = nur auswählen. */
  placing: ItemKind | null;
  onPlacing: (kind: ItemKind | null) => void;
  selected: number;
  onSelect: (index: number) => void;
  /** null = entfernen. */
  onChange: (index: number, item: LayoutItem | null) => void;
};

/** Werkzeug „Inhalt“: Fallen, Beute und Begegnungen setzen, durchsehen, ändern, entfernen. */
export function ContentTool({
  layout,
  party,
  inScene,
  placing,
  onPlacing,
  selected,
  onSelect,
  onChange,
}: Props) {
  const items = layout.items ?? [];
  const full = items.length >= LAYOUT_MAX_ITEMS;
  const item = items[selected];
  const list = useRef<HTMLUListElement>(null);
  const change = (next: LayoutItem) => onChange(selected, next);
  return (
    <>
      <div className="builder-place" role="group" aria-label={t('builderPlace')}>
        {ITEM_KINDS.map((k) => (
          <button
            key={k}
            type="button"
            className={placing === k ? 'active' : ''}
            aria-pressed={placing === k}
            disabled={full}
            onClick={() => onPlacing(placing === k ? null : k)}
          >
            <span aria-hidden="true">{ITEM_ICON[k]}</span> {t(ITEM_LABEL[k])}
          </button>
        ))}
      </div>
      {full ? (
        <p className="builder-hint">{t('builderContentFull', { max: LAYOUT_MAX_ITEMS })}</p>
      ) : (
        placing && <p className="builder-hint">{t('builderPlaceHint')}</p>
      )}
      {inScene && <p className="builder-hint">{t('builderContentScene')}</p>}
      {item && (
        <div
          key={`${selected}:${item.kind}`}
          className="builder-item"
          data-testid="builder-item"
          tabIndex={-1}
        >
          <TextField
            aria-label={t('builderItemName')}
            value={item.name}
            maxLength={LOOT_TITLE_MAX}
            onCommit={(name) => change({ ...item, name })}
          />
          {item.kind === 'trap' && <TrapItemFields item={item} party={party} onChange={change} />}
          {item.kind === 'loot' && <LootItemFields item={item} party={party} onChange={change} />}
          {item.kind === 'encounter' && (
            <EncounterItemFields
              item={item}
              party={party}
              space={spaceAround(layout, item.x, item.y)}
              onChange={change}
            />
          )}
          <button
            type="button"
            className="small secondary"
            onClick={() => {
              onChange(selected, null);
              // Der Knopf verschwindet; die Tastatur soll in der Liste weitermachen.
              list.current?.focus();
            }}
          >
            {t('delete')}
          </button>
        </div>
      )}
      <h3>{t('builderContent')}</h3>
      {items.length === 0 && <p className="builder-hint">{t('builderNoContent')}</p>}
      <ul className="builder-items" ref={list} tabIndex={-1}>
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
