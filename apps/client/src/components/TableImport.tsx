import { useRef, useState, type FormEvent } from 'react';
import { MAX_TABLE_NAME, MAX_TABLE_ROWS, parseTableText, type RollTable } from '@vtt/shared';
import { send } from '../lib/socket';
import { diceExpr, t } from '../i18n';

const PREVIEW_ROWS = 5;

interface Props {
  tables: RollTable[];
  onDone: () => void;
}

/** Zeilen aus Text, CSV oder Tabellenkalkulation als neue Tabelle oder ans Ende einer vorhandenen. */
export function TableImport({ tables, onDone }: Props) {
  const [targetId, setTargetId] = useState('');
  const [name, setName] = useState('');
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);

  const target = tables.find((x) => x.id === targetId);
  const parsed = parseTableText(text);
  const room = MAX_TABLE_ROWS - (target?.rows.length ?? 0);
  const rows = parsed.rows.slice(0, room);
  const dropped = parsed.dropped + parsed.rows.length - rows.length;
  // Angehängte Zeilen ändern den Würfel einer vorhandenen Tabelle nicht.
  const dice = target ? '' : parsed.dice;

  const open = async (f: File | undefined) => {
    if (!f) return;
    try {
      setText(await f.text());
      setError(null);
      if (!name) setName(f.name.replace(/\.[^.]+$/, '').slice(0, MAX_TABLE_NAME));
    } catch {
      setError(t('tableImportFileError'));
    }
    if (file.current) file.current.value = '';
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (rows.length === 0) return;
    const sent = target
      ? send({ type: 'table.update', id: target.id, rows: [...target.rows, ...rows] })
      : send({ type: 'table.create', name: name.trim() || t('newTable'), rows, dice });
    // Ohne Verbindung bleibt der Dialog mit dem Text offen.
    if (sent) onDone();
  };

  return (
    <form className="stack" onSubmit={submit}>
      <label>
        {t('tableImportTarget')}
        <select value={targetId} onChange={(e) => setTargetId(e.target.value)}>
          <option value="">{t('newTable')}</option>
          {tables.map((x) => (
            <option key={x.id} value={x.id}>
              {x.name}
            </option>
          ))}
        </select>
      </label>
      {!target && (
        <label>
          {t('tableName')}
          <input
            value={name}
            maxLength={MAX_TABLE_NAME}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
      )}
      <label>
        {t('tableImportText')}
        <textarea rows={8} value={text} onChange={(e) => setText(e.target.value)} autoFocus />
      </label>
      <p className="muted small">{t('tableImportHint')}</p>
      <div className="row">
        <button type="button" className="secondary small" onClick={() => file.current?.click()}>
          {t('tableImportFile')}
        </button>
        <input
          ref={file}
          type="file"
          accept=".csv,.tsv,.txt,text/plain,text/csv"
          hidden
          onChange={(e) => void open(e.target.files?.[0])}
        />
        {error && <span className="error-text">{error}</span>}
      </div>
      {rows.length > 0 && (
        <div data-testid="table-import-preview">
          <strong>
            {t('tableCount', { n: rows.length })}
            {dice && ` · ${diceExpr(dice)}`}
          </strong>
          <ul className="muted small">
            {rows.slice(0, PREVIEW_ROWS).map((row, i) => (
              <li key={i}>{row}</li>
            ))}
            {rows.length > PREVIEW_ROWS && <li>…</li>}
          </ul>
        </div>
      )}
      {dropped > 0 && (
        <p className="error-text">{t('tableImportDropped', { n: dropped, max: MAX_TABLE_ROWS })}</p>
      )}
      <div className="row end">
        <button type="button" className="secondary" onClick={onDone}>
          {t('cancel')}
        </button>
        <button type="submit" disabled={rows.length === 0}>
          {target ? t('tableImportAppend') : t('create')}
        </button>
      </div>
    </form>
  );
}
