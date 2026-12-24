import { useState, type FormEvent } from 'react';
import {
  STATBLOCK_MAX_LENGTH,
  parseItemText,
  parseSpellText,
  parseStatblock,
  type BuildKind,
  type CompendiumData,
  type CompendiumEntry,
  type CompendiumKind,
  type EntryGap,
  type StatblockGap,
} from '@vtt/shared';
import { t, type TextKey } from '../i18n';
import { CompendiumEditor } from './CompendiumEditor';
import { Modal } from './ui';

interface TextResult {
  entry: CompendiumData;
  missing: readonly (StatblockGap | EntryGap)[];
  unknown: readonly string[];
}

/** Eigene Klassen, Völker und Hintergründe entstehen nur im Editor. */
export type TextKind = Exclude<CompendiumKind, BuildKind>;

/** Was eingefügt werden kann: je Art eigener Leser und eigene Hinweise. */
const READERS: Record<
  TextKind,
  { read: (text: string) => TextResult | null; label: TextKey; hint: TextKey; failed: TextKey }
> = {
  monster: {
    read: parseStatblock,
    label: 'statblockText',
    hint: 'statblockHint',
    failed: 'statblockFailed',
  },
  spell: {
    read: parseSpellText,
    label: 'compText',
    hint: 'spellTextHint',
    failed: 'spellTextFailed',
  },
  item: { read: parseItemText, label: 'compText', hint: 'itemTextHint', failed: 'itemTextFailed' },
};

const GAP_LABEL: Record<StatblockGap | EntryGap, TextKey> = {
  name: 'name',
  type: 'compType',
  ac: 'compAc',
  hp: 'compHp',
  speed: 'compSpeedM',
  abilities: 'statblockAbilities',
  cr: 'compCr',
  level: 'compLevelShort',
  actions: 'compActions',
  school: 'entryTextSchool',
  range: 'entryTextRange',
  duration: 'entryTextDuration',
  rarity: 'entryTextRarity',
};

/** So viele nicht zugeordnete Zeilen stehen im Hinweis; alle stehen in der Beschreibung. */
const UNKNOWN_SHOWN = 6;

/** Hinweis über dem Editor: was fehlt, was übrig blieb. */
function ImportNote({ result, onBack }: { result: TextResult; onBack: () => void }) {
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

/** Werteblock, Zauber oder Gegenstand einfügen, auslesen und im Editor prüfen; gespeichert wird erst dort. */
export function StatblockImport({ kind, onClose }: { kind: TextKind; onClose: () => void }) {
  const reader = READERS[kind];
  const [text, setText] = useState('');
  const [failed, setFailed] = useState(false);
  const [result, setResult] = useState<TextResult | null>(null);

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
    const found = reader.read(text);
    setFailed(!found);
    setResult(found);
  };
  return (
    <Modal title={t('statblockImport')} onClose={onClose}>
      <form className="stack" onSubmit={read}>
        <label>
          {t(reader.label)}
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
        <p className="muted small">{t(reader.hint)}</p>
        {failed && (
          <p className="error-text" role="alert">
            {t(reader.failed)}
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
