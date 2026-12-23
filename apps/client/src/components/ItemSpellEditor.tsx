import { useId, useState } from 'react';
import {
  BUILTIN_ENTRIES,
  ITEM_SPELLS_MAX,
  ITEM_SPELL_COST_MAX,
  findEntryByName,
  itemSpellOf,
  localizeEntry,
  type ItemSpell,
} from '@vtt/shared';
import { useGame } from '../lib/store';
import { entryName } from '../lib/compendium';
import { lang, t } from '../i18n';
import { CommitInput, parseCount } from './CommitInput';

const SPELL_NAMES = BUILTIN_ENTRIES.filter((e) => e.kind === 'spell' && e.system === 'dnd5e')
  .map(entryName)
  .sort((a, b) => a.localeCompare(b));

interface Props {
  spells: readonly ItemSpell[];
  onChange: (spells: ItemSpell[]) => void;
  /** Zauber, die das Kompendium für diesen Gegenstand kennt (Stab aus einer älteren Fassung). */
  suggested?: ItemSpell[];
}

/** Zauber eines Gegenstands: Kosten ändern, entfernen, aus dem Kompendium ergänzen. */
export function ItemSpellEditor({ spells, onChange, suggested }: Props) {
  const custom = useGame((s) => s.compendium);
  const listId = useId();
  const [name, setName] = useState('');
  const [unknown, setUnknown] = useState(false);
  const add = () => {
    const found = findEntryByName('spell', name, {
      custom: Object.values(custom),
      system: 'dnd5e',
    });
    if (!found) return setUnknown(true);
    const shown = localizeEntry(found, lang);
    const next = itemSpellOf({ ...shown, name: entryName(shown) }, { cost: 1 });
    setName('');
    if (!spells.some((s) => s.name === next.name)) onChange([...spells, next]);
  };
  return (
    <details className="item-spell-editor">
      <summary className="small muted">{t('itemSpellsEdit')}</summary>
      {spells.map((s, i) => (
        <div key={s.name} className="row small">
          <span className="grow">{s.name}</span>
          <label className="inline">
            {t('magicCharges')}
            <CommitInput
              className="num"
              aria-label={`${t('magicCharges')}: ${s.name}`}
              inputMode="numeric"
              value={String(s.cost)}
              onCommit={(v) => {
                const cost = parseCount(v, ITEM_SPELL_COST_MAX) ?? 0;
                onChange(spells.map((x, j) => (j === i ? { ...x, cost } : x)));
              }}
            />
          </label>
          <button
            type="button"
            className="icon"
            aria-label={`${t('delete')}: ${s.name}`}
            onClick={() => onChange(spells.filter((_, j) => j !== i))}
          >
            ✕
          </button>
        </div>
      ))}
      {spells.length < ITEM_SPELLS_MAX && (
        <div className="row small">
          <input
            className="grow"
            list={listId}
            aria-label={t('itemSpellName')}
            placeholder={t('itemSpellName')}
            value={name}
            maxLength={80}
            onChange={(e) => {
              setName(e.target.value);
              setUnknown(false);
            }}
          />
          <datalist id={listId}>
            {SPELL_NAMES.map((n) => (
              <option key={n} value={n} />
            ))}
          </datalist>
          <button type="button" className="small" disabled={!name.trim()} onClick={add}>
            {t('itemSpellAdd')}
          </button>
        </div>
      )}
      {unknown && (
        <p className="error-text small" role="alert">
          {t('itemSpellUnknown')}
        </p>
      )}
      {!spells.length && !!suggested?.length && (
        <button type="button" className="small secondary" onClick={() => onChange(suggested)}>
          {t('itemSpellsSuggested', { names: suggested.map((s) => s.name).join(', ') })}
        </button>
      )}
    </details>
  );
}
