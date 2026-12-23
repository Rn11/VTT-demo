import { useState, type ReactNode } from 'react';
import { matchesAsset, tagsOf, type Asset } from '@vtt/shared';
import { t } from '../i18n';

/** Ab so vielen Dateien lohnt sich ein Suchfeld. */
const SEARCH_FROM = 7;

/** Dateien nach Name und Schlagwort eingrenzen; liefert die Treffer und die Bedienleiste. */
export function useAssetFilter<T extends Pick<Asset, 'name' | 'tags'>>(
  items: readonly T[],
): { shown: T[]; bar: ReactNode } {
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState<string | null>(null);
  const tags = tagsOf(items);
  // Trägt keine Datei das Schlagwort mehr, gilt es nicht länger (sonst bliebe die Liste leer).
  const tag = picked !== null && tags.includes(picked) ? picked : null;
  const shown = items.filter(
    (a) =>
      matchesAsset(a, query) &&
      (tag === null || a.tags.some((x) => x.toLowerCase() === tag.toLowerCase())),
  );
  const bar =
    items.length < SEARCH_FROM && tags.length === 0 && query === '' ? null : (
      <div className="asset-filter">
        <input
          type="search"
          value={query}
          placeholder={t('assetSearch')}
          aria-label={t('assetSearch')}
          onChange={(e) => setQuery(e.target.value)}
        />
        {tags.length > 0 && (
          <div className="tag-list" role="group" aria-label={t('assetTags')}>
            {tags.map((x) => (
              <button
                key={x}
                type="button"
                className={`small ${x === tag ? '' : 'secondary'}`}
                aria-pressed={x === tag}
                onClick={() => setPicked(x === tag ? null : x)}
              >
                {x}
              </button>
            ))}
          </div>
        )}
        {items.length > 0 && shown.length === 0 && <p className="empty">{t('searchEmpty')}</p>}
      </div>
    );
  return { shown, bar };
}
