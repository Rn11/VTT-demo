import { useDeferredValue, useEffect, useId, useMemo, useState, type KeyboardEvent } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { search, type SearchHit } from '../lib/search';
import { openHit } from '../lib/searchJump';
import { useGame } from '../lib/store';
import { t } from '../i18n';
import { Icon } from './Icon';
import { Modal } from './ui';

/** Ein Suchfeld über alles, was dieser Client kennt; Enter springt zum Treffer. */
export function SearchDialog({ onClose, onOpen }: { onClose: () => void; onOpen: () => void }) {
  const known = useGame(
    useShallow((s) => ({
      me: s.me,
      adventure: s.adventure,
      players: s.players,
      scenes: s.scenes,
      characters: s.characters,
      handouts: s.handouts,
      notes: s.notes,
      journal: s.journal,
      rollTables: s.rollTables,
      compendium: s.compendium,
    })),
  );
  const [query, setQuery] = useState('');
  const [chosen, setChosen] = useState(0);
  const wanted = useDeferredValue(query);
  const hits = useMemo(() => search(known, wanted), [known, wanted]);
  const active = Math.min(chosen, hits.length - 1);
  const listId = useId();
  const optionId = (i: number) => `${listId}-${i}`;

  useEffect(() => {
    document.getElementById(`${listId}-${active}`)?.scrollIntoView({ block: 'nearest' });
  }, [listId, active]);

  const open = (hit: SearchHit | undefined) => {
    if (!hit) return;
    onOpen();
    onClose();
    openHit(hit);
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === 'ArrowDown') setChosen(Math.min(active + 1, hits.length - 1));
    else if (e.key === 'ArrowUp') setChosen(Math.max(active - 1, 0));
    // Schnell getippt: nicht den Treffer zur vorigen Eingabe öffnen.
    else if (e.key === 'Enter') open(search(known, query)[wanted === query ? active : 0]);
    else return;
    e.preventDefault();
  };

  return (
    <Modal title={t('searchOpen')} onClose={onClose}>
      <input
        type="search"
        role="combobox"
        aria-label={t('searchOpen')}
        aria-expanded={hits.length > 0}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={hits.length > 0 ? optionId(active) : undefined}
        placeholder={t(known.me?.role === 'gm' ? 'searchPlaceholderGm' : 'searchPlaceholder')}
        value={query}
        autoFocus
        onChange={(e) => {
          setQuery(e.target.value);
          setChosen(0);
        }}
        onKeyDown={onKeyDown}
      />
      <p className="muted small" role="status">
        {wanted.trim() && hits.length === 0 ? t('searchEmpty') : t('searchHint')}
      </p>
      <ul className="search-hits" id={listId} role="listbox" aria-label={t('searchResults')}>
        {hits.map((h, i) => (
          <li
            key={`${h.kind}:${h.id}`}
            id={optionId(i)}
            role="option"
            aria-selected={i === active}
            data-testid="search-hit"
            onClick={() => open(h)}
          >
            <Icon name={h.icon} />
            <span className="hit-text">
              <strong>{h.title}</strong>
              {h.detail && <span className="muted small">{h.detail}</span>}
            </span>
            <span className="tag">{t(h.label)}</span>
          </li>
        ))}
      </ul>
    </Modal>
  );
}
