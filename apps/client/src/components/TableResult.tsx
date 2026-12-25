import { useEffect, useRef } from 'react';
import type { RollTable, TableStep } from '@vtt/shared';
import { assetUrl } from '../lib/api';
import { send } from '../lib/socket';
import { useGame } from '../lib/store';
import { diceExpr, t } from '../i18n';
import { isNpcTable } from '../lib/npc';
import { Icon } from './Icon';
import { EncounterFromTable } from './EncounterFromTable';
import { NpcFromTable } from './NpcFromTable';

interface Props {
  table: RollTable;
  onReroll: (hidden: boolean) => void;
}

const stepText = (s: TableStep) => `${s.dice ? diceExpr(s.label) : s.label}: ${s.total}`;

/** Vorschlag nach dem Würfeln: nur lokal bei der SL, bis er übernommen wird. */
export function TableResult({ table, onReroll }: Props) {
  const result = useGame((s) => (s.tableResult?.tableId === table.id ? s.tableResult : null));
  const setResult = useGame((s) => s.setTableResult);
  const box = useRef<HTMLDivElement>(null);
  const shownId = result?.resultId;
  // Lange Tabellen (vor allem am Handy): Das Ergebnis läge sonst unter dem Bildrand.
  const showBox = () => box.current?.scrollIntoView({ block: 'nearest' });
  useEffect(() => {
    if (shownId) showBox();
  }, [shownId]);
  if (!result) return null;
  const { hidden, resultId } = result;
  const accept = () => {
    if (send({ type: 'table.accept', id: table.id, resultId, hidden })) setResult(null);
  };
  return (
    <div
      ref={box}
      className="table-result"
      role="group"
      aria-label={t('tableResultTitle')}
      data-testid="table-result"
    >
      <span className="muted">{t('tableResultTitle')}</span>
      <strong className="table-result-text">{result.text}</strong>
      {result.image && (
        <img
          className="table-result-image"
          src={assetUrl(result.image)}
          alt={result.text}
          onLoad={showBox}
        />
      )}
      {result.steps.length > 0 && (
        <span className="muted small">{result.steps.map(stepText).join(' · ')}</span>
      )}
      <select
        value={result.index}
        aria-label={t('tableResultPick')}
        onChange={(e) =>
          send({ type: 'table.roll', id: table.id, hidden, index: Number(e.target.value) })
        }
      >
        {table.rows.map((row, i) => (
          <option key={i} value={i}>
            {table.once && table.used[i] ? '✓ ' : ''}
            {i + 1}. {row}
          </option>
        ))}
      </select>
      <label className="inline">
        <input
          type="checkbox"
          checked={hidden}
          onChange={(e) => setResult({ ...result, hidden: e.target.checked })}
        />
        {t('tableResultHidden')}
      </label>
      <div className="row">
        <button type="button" className="small" onClick={accept}>
          {t('tableAccept')}
        </button>
        <button type="button" className="small secondary" onClick={() => onReroll(hidden)}>
          <Icon name="dice" /> {t('tableReroll')}
        </button>
        <button type="button" className="link" onClick={() => setResult(null)}>
          {t('tableDiscard')}
        </button>
      </div>
      {isNpcTable(table.name) ? (
        <NpcFromTable key={resultId} result={result} onDone={() => setResult(null)} />
      ) : (
        <EncounterFromTable key={resultId} result={result} onDone={() => setResult(null)} />
      )}
    </div>
  );
}
