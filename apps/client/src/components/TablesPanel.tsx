import { useEffect, useState } from 'react';
import type { RollTable } from '@vtt/shared';
import { send } from '../lib/socket';
import { useGame } from '../lib/store';
import { macroDragProps } from '../lib/macroDrag';
import { tableMacro } from '../lib/macros';
import { t } from '../i18n';
import { useReveal, scrollToItem } from '../lib/reveal';
import { Section, confirmDelete } from './ui';
import { Icon } from './Icon';

const toText = (rows: string[]) => rows.join('\n');

function TableEditor({ table }: { table: RollTable }) {
  const [name, setName] = useState(table.name);
  const [rows, setRows] = useState(toText(table.rows));

  // Änderungen von außen übernehmen (z. B. aus einem zweiten Fenster).
  useEffect(() => setName(table.name), [table.name]);
  useEffect(() => setRows(toText(table.rows)), [table.rows]);

  const saveName = () =>
    name.trim() &&
    name !== table.name &&
    send({ type: 'table.update', id: table.id, name: name.trim() });
  const saveRows = () =>
    rows !== toText(table.rows) &&
    send({ type: 'table.update', id: table.id, rows: rows.split('\n').slice(0, 200) });
  const count = table.rows.length;
  const roll = (hidden: boolean) => send({ type: 'table.roll', id: table.id, hidden });

  return (
    <li className="card roll-table" data-testid="roll-table" data-item-id={table.id}>
      <div className="grow stack">
        <input
          className="title-input"
          value={name}
          maxLength={80}
          onChange={(e) => setName(e.target.value)}
          onBlur={saveName}
          aria-label={t('tableName')}
        />
        <textarea
          rows={6}
          value={rows}
          placeholder={t('tableRowsHint')}
          onChange={(e) => setRows(e.target.value)}
          onBlur={saveRows}
          aria-label={`${t('tableRows')}: ${table.name}`}
        />
        <div className="row">
          <span className="muted grow nowrap">{t('tableCount', { n: count })}</span>
          <button
            type="button"
            className="small"
            disabled={count === 0}
            onClick={() => roll(false)}
            {...macroDragProps(() => tableMacro(table.id, table.name, false))}
          >
            <Icon name="dice" /> {t('tableRollOpen')}
          </button>
          <button
            type="button"
            className="small secondary"
            disabled={count === 0}
            onClick={() => roll(true)}
            {...macroDragProps(() => tableMacro(table.id, table.name, true))}
          >
            <Icon name="lock" /> {t('tableRollHidden')}
          </button>
          <button
            type="button"
            className="link danger"
            onClick={() =>
              confirmDelete(table.name) && send({ type: 'table.delete', id: table.id })
            }
          >
            {t('delete')}
          </button>
        </div>
        <TableResult table={table} onReroll={roll} />
      </div>
    </li>
  );
}

interface TableResultProps {
  table: RollTable;
  onReroll: (hidden: boolean) => void;
}

/** Vorschlag nach dem Würfeln: nur lokal bei der SL, bis er übernommen wird. */
function TableResult({ table, onReroll }: TableResultProps) {
  const result = useGame((s) => (s.tableResult?.tableId === table.id ? s.tableResult : null));
  const setResult = useGame((s) => s.setTableResult);
  if (!result || result.index >= table.rows.length) return null;
  const update = (patch: Partial<typeof result>) => setResult({ ...result, ...patch });
  const accept = () => {
    send({ type: 'table.accept', id: table.id, index: result.index, hidden: result.hidden });
    setResult(null);
  };
  return (
    <div
      className="table-result"
      role="group"
      aria-label={t('tableResultTitle')}
      data-testid="table-result"
    >
      <span className="muted">{t('tableResultTitle')}</span>
      <strong className="table-result-text">{table.rows[result.index]}</strong>
      <select
        value={result.index}
        aria-label={t('tableResultPick')}
        onChange={(e) => update({ index: Number(e.target.value) })}
      >
        {table.rows.map((row, i) => (
          <option key={i} value={i}>
            {i + 1}. {row}
          </option>
        ))}
      </select>
      <label className="row">
        <input
          type="checkbox"
          checked={result.hidden}
          onChange={(e) => update({ hidden: e.target.checked })}
        />
        {t('tableResultHidden')}
      </label>
      <div className="row">
        <button type="button" className="small" onClick={accept}>
          {t('tableAccept')}
        </button>
        <button type="button" className="small secondary" onClick={() => onReroll(result.hidden)}>
          <Icon name="dice" /> {t('tableReroll')}
        </button>
        <button type="button" className="link" onClick={() => setResult(null)}>
          {t('tableDiscard')}
        </button>
      </div>
    </div>
  );
}

export function TablesPanel() {
  const tables = useGame((s) => s.rollTables);
  useReveal('tables', scrollToItem);
  const sorted = Object.values(tables).sort((a, b) => a.name.localeCompare(b.name, 'de'));
  return (
    <div className="panel">
      <Section
        title={t('tabTables')}
        actions={
          <button
            type="button"
            onClick={() => send({ type: 'table.create', name: t('newTable'), rows: [] })}
          >
            + {t('newTable')}
          </button>
        }
      >
        <p className="muted">{t('tablesHint')}</p>
        <p className="muted">{t('tableFlowHint')}</p>
        {sorted.length === 0 && <p className="empty">{t('noTables')}</p>}
        <ul className="cards">
          {sorted.map((x) => (
            <TableEditor key={x.id} table={x} />
          ))}
        </ul>
      </Section>
    </div>
  );
}
