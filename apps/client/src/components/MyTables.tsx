import { t } from '../i18n';

/** Tisch, an dem dieser Browser schon als Spieler oder zweite Spielleitung sitzt. */
export interface MyTable {
  id: string;
  name: string;
  playerName: string;
  coGm?: true;
}

export function MyTables({ tables }: { tables: MyTable[] }) {
  if (tables.length === 0) return null;
  return (
    <nav className="card stack my-tables" aria-label={t('myTablesTitle')}>
      <p className="muted">{t('myTablesTitle')}</p>
      {tables.map((x) => (
        <a key={x.id} className="button" href={`/a/${encodeURIComponent(x.id)}`}>
          {t(x.coGm ? 'myTablesLead' : 'myTablesOpen', { name: x.name, player: x.playerName })}
        </a>
      ))}
    </nav>
  );
}
