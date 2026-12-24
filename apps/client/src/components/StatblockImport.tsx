import { useState, type FormEvent } from 'react';
import {
  STATBLOCK_MAX_LENGTH,
  parseStatblock,
  type CompendiumEntry,
  type StatblockGap,
  type StatblockResult,
} from '@vtt/shared';
import { t, type TextKey } from '../i18n';
import { CompendiumEditor } from './CompendiumEditor';
import { Modal } from './ui';

const GAP_LABEL: Record<StatblockGap, TextKey> = {
  name: 'name',
  type: 'compType',
  ac: 'compAc',
  hp: 'compHp',
  speed: 'compSpeedM',
  abilities: 'statblockAbilities',
  cr: 'compCr',
  level: 'compLevelShort',
  actions: 'compActions',
};

/** So viele nicht zugeordnete Zeilen stehen im Hinweis; alle stehen in der Beschreibung. */
const UNKNOWN_SHOWN = 6;

/** Hinweis über dem Editor: was fehlt, was übrig blieb. */
function ImportNote({ result, onBack }: { result: StatblockResult; onBack: () => void }) {
  const { missing, unknown } = result;
  return (
    <div className="statblock-note stack" role="status" data-testid="statblock-note">
      <div className="row wrap">
        <strong className="grow">{t('statblockCheck')}</strong>
        <button type="button" className="small secondary" onClick={onBack}>
          {t('statblockBack')}
        </button>
      </div>
      {missing.length > 0 && (
        <p>{t('statblockMissing', { list: missing.map((k) => t(GAP_LABEL[k])).join(', ') })}</p>
      )}
      {unknown.length > 0 && (
        <>
          <p>{t('statblockUnknown')}</p>
          <ul className="small">
            {unknown.slice(0, UNKNOWN_SHOWN).map((line, i) => (
              <li key={i}>{line}</li>
            ))}
            {unknown.length > UNKNOWN_SHOWN && <li>…</li>}
          </ul>
        </>
      )}
    </div>
  );
}

/** Werteblock einfügen, auslesen und im Editor prüfen; gespeichert wird erst dort. */
export function StatblockImport({ onClose }: { onClose: () => void }) {
  const [text, setText] = useState('');
  const [failed, setFailed] = useState(false);
  const [result, setResult] = useState<StatblockResult | null>(null);

  if (result) {
    const entry: CompendiumEntry = { ...result.entry, id: '', source: 'custom' };
    return (
      <CompendiumEditor
        entry={entry}
        onClose={onClose}
        note={<ImportNote result={result} onBack={() => setResult(null)} />}
      />
    );
  }

  const read = (e: FormEvent) => {
    e.preventDefault();
    const found = parseStatblock(text);
    setFailed(!found);
    setResult(found);
  };
  return (
    <Modal title={t('statblockImport')} onClose={onClose}>
      <form className="stack" onSubmit={read}>
        <label>
          {t('statblockText')}
          <textarea
            rows={14}
            value={text}
            maxLength={STATBLOCK_MAX_LENGTH}
            autoFocus
            onChange={(e) => {
              setText(e.target.value);
              setFailed(false);
            }}
          />
        </label>
        <p className="muted small">{t('statblockHint')}</p>
        {failed && (
          <p className="error-text" role="alert">
            {t('statblockFailed')}
          </p>
        )}
        <div className="row end">
          <button type="button" className="secondary" onClick={onClose}>
            {t('cancel')}
          </button>
          <button type="submit" disabled={!text.trim()}>
            {t('statblockRead')}
          </button>
        </div>
      </form>
    </Modal>
  );
}
