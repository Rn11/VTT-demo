import { openRows, type RollTable } from '@vtt/shared';
import { send } from '../lib/socket';
import { t } from '../i18n';

/** Ziehen ohne Zurücklegen: Schalter, Liste zum Abhaken und „Alle zurücklegen“. */
export function TableChecks({ table }: { table: RollTable }) {
  const drawn = table.rows.length - openRows(table).length;
  return (
    <>
      <label className="inline" title={t('tableOnceHint')}>
        <input
          type="checkbox"
          checked={table.once}
          onChange={(e) => send({ type: 'table.update', id: table.id, once: e.target.checked })}
        />
        {t('tableOnce')}
      </label>
      {table.once && table.rows.length > 0 && (
        <details>
          <summary>{t('tableDrawn', { n: drawn, max: table.rows.length })}</summary>
          <ul className="table-checks">
            {table.rows.map((row, i) => (
              <li key={i}>
                <label className="inline">
                  <input
                    type="checkbox"
                    checked={table.used[i] ?? false}
                    onChange={(e) =>
                      send({ type: 'table.mark', id: table.id, index: i, used: e.target.checked })
                    }
                  />
                  <span>{row}</span>
                </label>
              </li>
            ))}
          </ul>
        </details>
      )}
      {table.once && drawn > 0 && (
        <button
          type="button"
          className="small secondary"
          onClick={() => send({ type: 'table.reset', id: table.id })}
        >
          {t('tableReset')}
        </button>
      )}
    </>
  );
}
