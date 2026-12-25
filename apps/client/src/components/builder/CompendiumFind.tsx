import { useMemo, useState } from 'react';
import type { CompendiumEntry, CompendiumKind, CompendiumSystem } from '@vtt/shared';
import { entryName, filterEntries } from '../../lib/compendium';
import { editionOf } from '../../lib/edition';
import { useGame } from '../../lib/store';
import { t } from '../../i18n';

const HITS_MAX = 6;

/** Kurze Suche im Kompendium; ein Treffer wandert per Klick in den Inhalt. */
export function CompendiumFind({
  kind,
  label,
  system,
  onPick,
}: {
  kind: CompendiumKind;
  label: string;
  system: CompendiumSystem;
  onPick: (entry: CompendiumEntry) => void;
}) {
  const custom = useGame((s) => s.compendium);
  const edition = useGame(editionOf);
  const [query, setQuery] = useState('');
  const hits = useMemo(
    () =>
      query.trim()
        ? filterEntries(Object.values(custom), kind, query, { system, edition }).slice(0, HITS_MAX)
        : [],
    [custom, kind, query, system, edition],
  );
  return (
    <div className="builder-find">
      <input
        type="search"
        aria-label={label}
        placeholder={label}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      {query.trim() && hits.length === 0 && (
        <p className="builder-hint" role="status">
          {t('shopNoHits')}
        </p>
      )}
      {hits.length > 0 && (
        <ul className="builder-items" data-testid="builder-hits">
          {hits.map((e) => (
            <li key={e.id}>
              <button
                type="button"
                aria-label={`${t('partyAdd')}: ${entryName(e)}`}
                onClick={() => onPick(e)}
              >
                + {entryName(e)}
                {e.monster && ` (${t('compCr')} ${e.monster.cr})`}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
