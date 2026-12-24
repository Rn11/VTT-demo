import { useCallback, useEffect, useRef, useState } from 'react';
import {
  fold,
  type CompendiumKind,
  type LibraryEntry,
  type MaterialResult,
  type SameNameChoice,
} from '@vtt/shared';
import {
  assetUrl,
  importMaterialFile,
  libraryEntries,
  materialFileUrl,
  takeLibraryEntries,
} from '../lib/api';
import { entryName } from '../lib/compendium';
import { useGame } from '../lib/store';
import { t, type TextKey } from '../i18n';
import { Icon, type IconName } from './Icon';
import { Modal } from './ui';

const KIND_ICON: Record<CompendiumKind, IconName> = {
  monster: 'books',
  item: 'shield',
  spell: 'sparkle',
};

const CHOICES: { choice: SameNameChoice; label: TextKey }[] = [
  { choice: 'keep', label: 'materialKeep' },
  { choice: 'replace', label: 'materialReplace' },
  { choice: 'both', label: 'materialBoth' },
];

/** So viele gleichnamige nennt die Frage. */
const SAME_SHOWN = 8;

/** Übernahme, die auf Wunsch mit einer Entscheidung zu gleichnamigen wiederholt wird. */
type Take = (onSame?: SameNameChoice) => Promise<MaterialResult>;

const matches = (e: LibraryEntry, query: string): boolean =>
  fold(query)
    .split(/\s+/)
    .every((w) => fold(`${e.name} ${e.nameEn} ${e.meta}`).includes(w));

function SameQuestion({
  names,
  busy,
  onChoose,
  onCancel,
}: {
  names: readonly string[];
  busy: boolean;
  onChoose: (choice: SameNameChoice) => void;
  onCancel: () => void;
}) {
  const list = names.slice(0, SAME_SHOWN).join(', ') + (names.length > SAME_SHOWN ? ' …' : '');
  return (
    <div className="statblock-note stack" role="alert" data-testid="material-same">
      <p>{t('materialSame', { list })}</p>
      <strong>{t('materialSameAsk')}</strong>
      <div className="row wrap">
        {CHOICES.map(({ choice, label }) => (
          <button
            key={choice}
            type="button"
            className="small"
            disabled={busy}
            onClick={() => onChoose(choice)}
          >
            {t(label)}
          </button>
        ))}
        <button type="button" className="small secondary" disabled={busy} onClick={onCancel}>
          {t('cancel')}
        </button>
      </div>
    </div>
  );
}

/** Einträge der anderen Abenteuer, je Abenteuer einzeln oder alle. */
function LibraryList({
  items,
  busy,
  onTake,
}: {
  items: readonly LibraryEntry[];
  busy: boolean;
  onTake: (ids: string[]) => void;
}) {
  const [query, setQuery] = useState('');
  if (items.length === 0) return <p className="empty">{t('materialEmpty')}</p>;
  const shown = items.filter((e) => matches(e, query));
  const names = new Map(shown.map((e) => [e.adventureId, e.adventureName]));
  return (
    <>
      <input
        type="search"
        value={query}
        placeholder={t('compSearch')}
        aria-label={t('compSearch')}
        onChange={(e) => setQuery(e.target.value)}
      />
      {shown.length === 0 && <p className="muted">{t('compEmpty')}</p>}
      {[...names].map(([id, name]) => {
        const list = shown.filter((e) => e.adventureId === id);
        return (
          <section key={id} aria-label={name}>
            <div className="row">
              <strong className="grow clamp">{name}</strong>
              <button
                type="button"
                className="small secondary"
                disabled={busy}
                onClick={() => onTake(list.map((e) => e.id))}
              >
                {t('materialTakeAll', { n: list.length })}
              </button>
            </div>
            <ul className="comp-list">
              {list.map((e) => (
                <li key={e.id} className="comp-entry row" data-testid="material-entry">
                  {e.assetId ? (
                    <img
                      className="comp-thumb"
                      src={assetUrl(e.assetId, true)}
                      alt=""
                      loading="lazy"
                    />
                  ) : (
                    <span className="comp-thumb comp-icon" aria-hidden="true">
                      <Icon name={KIND_ICON[e.kind]} />
                    </span>
                  )}
                  <span className="grow stack tight">
                    <span className="comp-name">{entryName(e)}</span>
                    <span className="muted small">{e.meta}</span>
                  </span>
                  <button
                    type="button"
                    className="small"
                    disabled={busy}
                    aria-label={`${t('libraryTake')}: ${entryName(e)}`}
                    onClick={() => onTake([e.id])}
                  >
                    {t('libraryTake')}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </>
  );
}

/** Eigene Kompendium-Einträge aus anderen Abenteuern oder einer Datei übernehmen (nur SL). */
export function CompendiumMaterial({ onClose }: { onClose: () => void }) {
  const adventureId = useGame((s) => s.adventure?.id);
  // Andere Abenteuer gehören dem Besitzer, nicht der zweiten Spielleitung.
  const owner = useGame((s) => s.me?.coGm !== true);
  const hasOwn = useGame((s) => Object.keys(s.compendium).length > 0);
  const input = useRef<HTMLInputElement>(null);
  const [items, setItems] = useState<LibraryEntry[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<MaterialResult | null>(null);
  const [question, setQuestion] = useState<{ names: string[]; take: Take } | null>(null);

  const fail = useCallback(
    (err: unknown) => setError(err instanceof Error ? err.message : t('error')),
    [],
  );
  useEffect(() => {
    if (!adventureId || !owner) return;
    let current = true;
    libraryEntries(adventureId).then(
      (list) => current && setItems(list),
      (err: unknown) => current && fail(err),
    );
    return () => void (current = false);
  }, [adventureId, owner, fail]);
  if (!adventureId) return null;

  const run = async (take: Take, onSame?: SameNameChoice) => {
    setBusy(true);
    setError(null);
    setDone(null);
    try {
      const result = await take(onSame);
      setQuestion(result.same.length ? { names: result.same, take } : null);
      if (!result.same.length) setDone(result);
    } catch (err) {
      fail(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title={t('material')} onClose={onClose}>
      <div className="stack" data-testid="material">
        <p className="muted small">{t('materialHint')}</p>
        {question && (
          <SameQuestion
            names={question.names}
            busy={busy}
            onChoose={(choice) => void run(question.take, choice)}
            onCancel={() => setQuestion(null)}
          />
        )}
        {done && <p role="status">{t('materialDone', { ...done, same: '' })}</p>}
        {error && (
          <p className="error-text" role="alert">
            {error}
          </p>
        )}
        <h4>{t('materialFile')}</h4>
        <div className="row wrap">
          {hasOwn && (
            <a
              className="button secondary"
              href={materialFileUrl(adventureId)}
              title={t('materialSaveHint')}
              download
            >
              {t('materialSave')}
            </a>
          )}
          <button
            type="button"
            className="secondary"
            disabled={busy}
            onClick={() => input.current?.click()}
          >
            {busy ? t('loading') : t('materialLoad')}
          </button>
          <input
            ref={input}
            type="file"
            accept=".zip,application/zip"
            hidden
            data-testid="material-file"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void run((onSame) => importMaterialFile(adventureId, file, onSame));
              e.target.value = '';
            }}
          />
        </div>
        {owner && (
          <>
            <h4>{t('library')}</h4>
            {items ? (
              <LibraryList
                items={items}
                busy={busy}
                onTake={(ids) => void run((onSame) => takeLibraryEntries(adventureId, ids, onSame))}
              />
            ) : (
              !error && <p className="muted">{t('loading')}</p>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}
