import { useEffect, useState } from 'react';
import {
  autoSides,
  isTableDice,
  MAX_TABLE_DICE,
  MAX_TABLE_NAME,
  MAX_TABLE_ROWS,
  missingTables,
  tableLayout,
  type RollTable,
  type TableIssue,
} from '@vtt/shared';
import { send } from '../lib/socket';
import { useGame } from '../lib/store';
import { macroDragProps } from '../lib/macroDrag';
import { tableMacro } from '../lib/macros';
import { diceExpr, t } from '../i18n';
import { useReveal, scrollToItem } from '../lib/reveal';
import { Modal, Section, confirmDelete } from './ui';
import { Icon } from './Icon';
import { TableImages } from './TableImages';
import { TableImport } from './TableImport';
import { TableResult } from './TableResult';

const toText = (rows: string[]) => rows.join('\n');

const ISSUE_KEYS = {
  partial: 'tableIssuePartial',
  overlap: 'tableIssueOverlap',
  gap: 'tableIssueGap',
} as const satisfies Record<TableIssue, string>;

/** Hinweise zu Bereichen und fehlenden Untertabellen (gespeicherter Stand). */
function TableHints({ table }: { table: RollTable }) {
  const tables = useGame((s) => s.rollTables);
  const { issue } = tableLayout(table.rows);
  const missing = missingTables(table.rows, Object.values(tables));
  return (
    <>
      {issue && <p className="muted small">{t(ISSUE_KEYS[issue])}</p>}
      {missing.length > 0 && (
        <p className="muted small">{t('tableMissing', { names: missing.join(', ') })}</p>
      )}
    </>
  );
}

function DiceField({ table }: { table: RollTable }) {
  const [dice, setDice] = useState(() => diceExpr(table.dice));
  useEffect(() => setDice(diceExpr(table.dice)), [table.dice]);
  const text = dice.trim();
  const valid = isTableDice(text);
  const save = () =>
    valid &&
    text !== diceExpr(table.dice) &&
    send({ type: 'table.update', id: table.id, dice: text });
  const auto = diceExpr(`d${autoSides(tableLayout(table.rows).entries)}`);
  return (
    <label className="row" title={t('tableDiceHint')}>
      {t('tableDice')}
      <input
        className="grow"
        value={dice}
        maxLength={MAX_TABLE_DICE}
        placeholder={table.rows.length > 0 ? t('tableDiceAuto', { dice: auto }) : ''}
        aria-invalid={!valid}
        onChange={(e) => setDice(e.target.value)}
        onBlur={save}
      />
    </label>
  );
}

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
    send({ type: 'table.update', id: table.id, rows: rows.split('\n').slice(0, MAX_TABLE_ROWS) });
  const count = table.rows.length;
  const roll = (hidden: boolean) => send({ type: 'table.roll', id: table.id, hidden });

  return (
    <li className="card roll-table" data-testid="roll-table" data-item-id={table.id}>
      <div className="grow stack">
        <input
          className="title-input"
          value={name}
          maxLength={MAX_TABLE_NAME}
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
        <TableHints table={table} />
        <DiceField table={table} />
        {count > 0 && <TableImages table={table} />}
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

export function TablesPanel() {
  const tables = useGame((s) => s.rollTables);
  const [importing, setImporting] = useState(false);
  useReveal('tables', scrollToItem);
  const sorted = Object.values(tables).sort((a, b) => a.name.localeCompare(b.name, 'de'));
  return (
    <div className="panel">
      <Section
        title={t('tabTables')}
        actions={
          <div className="row">
            <button type="button" className="secondary" onClick={() => setImporting(true)}>
              {t('tableImport')}
            </button>
            <button
              type="button"
              onClick={() => send({ type: 'table.create', name: t('newTable'), rows: [] })}
            >
              + {t('newTable')}
            </button>
          </div>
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
      {importing && (
        <Modal title={t('tableImport')} onClose={() => setImporting(false)}>
          <TableImport tables={sorted} onDone={() => setImporting(false)} />
        </Modal>
      )}
    </div>
  );
}
