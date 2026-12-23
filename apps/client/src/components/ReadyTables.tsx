import { findTable, type RollTable } from '@vtt/shared';
import { READY_GROUPS, READY_TABLES, type ReadyGroup, type ReadyTable } from '../i18n/tables';
import { lang, t, type TextKey } from '../i18n';
import { withParts } from '../lib/readyTables';
import { Icon } from './Icon';

const GROUP_KEYS: Record<ReadyGroup, TextKey> = {
  people: 'readyPeople',
  places: 'readyPlaces',
  story: 'readyStory',
  loot: 'readyLoot',
  doom: 'readyDoom',
};

interface Props {
  tables: readonly RollTable[];
  onAdd: (table: ReadyTable, roll: boolean) => void;
}

/** Mitgelieferte Tabellen: übernehmen (samt Bausteinen) und auf Wunsch gleich würfeln. */
export function ReadyTables({ tables, onAdd }: Props) {
  const all = READY_TABLES[lang];
  return (
    <div className="stack" data-testid="ready-tables">
      <p className="muted small">{t('readyHint')}</p>
      {READY_GROUPS.map((group) => (
        <section key={group} className="stack">
          <h3>{t(GROUP_KEYS[group])}</h3>
          <ul className="cards">
            {all
              .filter((x) => x.group === group)
              .map((x) => (
                <ReadyRow key={x.id} table={x} all={all} tables={tables} onAdd={onAdd} />
              ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function ReadyRow({
  table,
  all,
  tables,
  onAdd,
}: Props & { table: ReadyTable; all: readonly ReadyTable[] }) {
  const parts = withParts(table, all).length - 1;
  const present = !!findTable(tables, table.name);
  return (
    <li className="card ready-table">
      <div className="grow">
        <strong>{table.name}</strong>
        <div className="muted small">
          {parts > 0 ? t('readyParts', { n: parts }) : t('tableCount', { n: table.rows.length })}
          {table.once && ` · ${t('tableOnce')}`}
        </div>
      </div>
      {present ? (
        <span className="muted small">{t('readyPresent')}</span>
      ) : (
        <button
          type="button"
          className="small secondary"
          aria-label={`${table.name}: ${t('readyAdd')}`}
          onClick={() => onAdd(table, false)}
        >
          {t('readyAdd')}
        </button>
      )}
      <button
        type="button"
        className="small"
        aria-label={`${table.name}: ${t('tableRollOpen')}`}
        onClick={() => onAdd(table, true)}
      >
        <Icon name="dice" /> {t('tableRollOpen')}
      </button>
    </li>
  );
}
