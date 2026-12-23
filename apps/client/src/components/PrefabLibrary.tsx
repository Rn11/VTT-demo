import { useState } from 'react';
import type { LibraryPrefab } from '@vtt/shared';
import { api } from '../lib/api';
import { useGame } from '../lib/store';
import { t } from '../i18n';
import { Icon } from './Icon';
import { prefabSummary } from './prefabSummary';

/** Bausteine aus anderen eigenen Abenteuern ansehen und samt Bildern übernehmen. */
export function PrefabLibrary() {
  const adventureId = useGame((s) => s.adventure?.id);
  const coGm = useGame((s) => s.me?.coGm === true);
  const [items, setItems] = useState<LibraryPrefab[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [taken, setTaken] = useState<readonly string[]>([]);
  const [error, setError] = useState<string | null>(null);
  // Andere Abenteuer gehören dem Besitzer, nicht der zweiten Spielleitung.
  if (coGm || !adventureId) return null;
  const url = `/api/adventures/${adventureId}/library-prefabs`;

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('error'));
    } finally {
      setBusy(false);
    }
  };
  const load = () =>
    run(async () => setItems((await api.get<{ prefabs: LibraryPrefab[] }>(url)).prefabs));
  const take = (id: string) =>
    run(async () => {
      await api.post(`${url}/${id}`);
      setTaken((list) => [...list, id]);
    });
  const problem = error && (
    <p className="error-text" role="alert">
      {error}
    </p>
  );

  if (items === null)
    return (
      <>
        <button
          type="button"
          className="secondary small"
          disabled={busy}
          onClick={() => void load()}
          data-testid="prefab-library-open"
        >
          <Icon name="books" /> {busy ? t('loading') : t('library')}
        </button>
        {problem}
      </>
    );
  const names = new Map(items.map((p) => [p.adventureId, p.adventureName]));
  return (
    <div className="library" data-testid="prefab-library">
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
      {problem}
      {items.length === 0 && <p className="empty">{t('prefabLibraryEmpty')}</p>}
      {[...names].map(([id, name]) => (
        <div key={id}>
          <div className="muted small">{name}</div>
          <ul className="encounters">
            {items
              .filter((p) => p.adventureId === id)
              .map((p) => (
                <li key={p.id} className="encounter">
                  <div className="row">
                    <span className="grow clamp">{p.name}</span>
                    <button
                      type="button"
                      className="small"
                      disabled={busy || taken.includes(p.id)}
                      aria-label={`${t('libraryTake')}: ${p.name}`}
                      onClick={() => void take(p.id)}
                    >
                      {taken.includes(p.id) ? '✓' : t('libraryTake')}
                    </button>
                  </div>
                  <span className="muted small">{prefabSummary(p)}</span>
                </li>
              ))}
          </ul>
        </div>
      ))}
    </div>
  );
}
