import { useEffect, useState } from 'react';
import type { RollTable } from '@vtt/shared';
import { send } from '../lib/socket';
import { useGame } from '../lib/store';
import { t } from '../i18n';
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

  return (
    <li className="card roll-table" data-testid="roll-table">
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
            onClick={() => send({ type: 'table.roll', id: table.id, hidden: false })}
          >
            <Icon name="dice" /> {t('tableRollOpen')}
          </button>
          <button
            type="button"
            className="small secondary"
            disabled={count === 0}
            onClick={() => send({ type: 'table.roll', id: table.id, hidden: true })}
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
      </div>
    </li>
  );
}

export function TablesPanel() {
  const tables = useGame((s) => s.rollTables);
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
