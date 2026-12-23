import { useState } from 'react';
import type { AssetKind, LibraryAsset } from '@vtt/shared';
import { api, assetUrl } from '../lib/api';
import { useGame } from '../lib/store';
import { t } from '../i18n';
import { Icon } from './Icon';
import { useAssetFilter } from './AssetFilter';
import { AnimatedBadge } from './ui';

type LoadState = 'idle' | 'loading' | 'error';

/** Dateien aus anderen eigenen Abenteuern anzeigen und ins aktuelle übernehmen. */
export function LibraryPicker({ kinds }: { kinds: readonly AssetKind[] }) {
  const adventureId = useGame((s) => s.adventure?.id);
  const coGm = useGame((s) => s.me?.coGm === true);
  const [items, setItems] = useState<LibraryAsset[] | null>(null);
  const [state, setState] = useState<LoadState>('idle');
  const [taken, setTaken] = useState<string[]>([]);

  const { shown, bar } = useAssetFilter(items ?? []);
  const pictures = !kinds.includes('audio');

  const load = () => {
    if (!adventureId) return;
    setState('loading');
    api
      .get<{ assets: LibraryAsset[] }>(`/api/adventures/${adventureId}/library`)
      .then((r) => {
        setItems(r.assets.filter((a) => kinds.includes(a.kind)));
        setState('idle');
      })
      .catch(() => setState('error'));
  };

  const take = (id: string) => {
    if (!adventureId) return;
    api
      .post(`/api/adventures/${adventureId}/library/${id}`)
      .then(() => setTaken((x) => [...x, id]))
      .catch(() => setState('error'));
  };

  // Andere Abenteuer gehören dem Besitzer, nicht der zweiten Spielleitung.
  if (coGm) return null;

  if (items === null) {
    return (
      <button type="button" className="secondary small" onClick={load} data-testid="library-open">
        <Icon name="books" /> {state === 'loading' ? t('loading') : t('library')}
      </button>
    );
  }

  const groups = new Map<string, LibraryAsset[]>();
  for (const a of shown) groups.set(a.adventureName, [...(groups.get(a.adventureName) ?? []), a]);

  return (
    <div className="library" data-testid="library">
      <div className="row">
        <strong className="grow">
          <Icon name="books" /> {t('library')}
        </strong>
        <button
          type="button"
          className="icon"
          aria-label={t('close')}
          onClick={() => setItems(null)}
        >
          ✕
        </button>
      </div>
      {state === 'error' && <p className="error-text">{t('error')}</p>}
      {items.length === 0 && <p className="empty">{t('libraryEmpty')}</p>}
      {bar}
      {[...groups].map(([name, list]) => (
        <div key={name}>
          <div className="muted small">{name}</div>
          <ul className={pictures ? 'image-grid library-grid' : 'tracks'}>
            {list.map((a) => (
              <li key={a.id} title={a.name}>
                {pictures && <img src={assetUrl(a.id, true)} alt={a.name} />}
                <AnimatedBadge id={a.id} />
                <span className="small clamp grow">{a.name}</span>
                <button
                  type="button"
                  className="small"
                  disabled={taken.includes(a.id)}
                  aria-label={`${t('libraryTake')}: ${a.name}`}
                  onClick={() => take(a.id)}
                >
                  {taken.includes(a.id) ? '✓' : t('libraryTake')}
                </button>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}
