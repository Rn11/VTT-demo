import { useEffect, useState } from 'react';
import type { DieStats, RollerStats, StatsResponse } from '@vtt/shared';
import { api, asViewer } from '../lib/api';
import { averageText, rollerName } from '../lib/recap';
import { useGame } from '../lib/store';
import { t } from '../i18n';
import { Modal } from './ui';

function DieCells({ s }: { s: DieStats }) {
  return (
    <>
      <td>{averageText(s)}</td>
      <td>{s.count > 0 ? s.crits : '–'}</td>
      <td>{s.count > 0 ? s.fumbles : '–'}</td>
    </>
  );
}

function StatsTable({ rows }: { rows: RollerStats[] }) {
  const dice = (['d20', 'd100'] as const).filter((d) => rows.some((r) => r[d].count > 0));
  if (rows.length === 0) return <p className="empty">{t('statsEmpty')}</p>;
  return (
    <div className="stats-scroll">
      <table className="stats-table" data-testid="stats-table">
        <thead>
          <tr>
            <th scope="col" rowSpan={2}>
              {t('statsWho')}
            </th>
            <th scope="col" rowSpan={2}>
              {t('statsRolls')}
            </th>
            {dice.map((d) => (
              <th key={d} scope="colgroup" colSpan={3}>
                {t('diceLetter')}
                {d.slice(1)}
              </th>
            ))}
          </tr>
          <tr>
            {dice.flatMap((d) => [
              <th key={`${d}-avg`} scope="col">
                {t('statsAverage')}
              </th>,
              <th key={`${d}-crit`} scope="col">
                {t('statsCrits')}
              </th>,
              <th key={`${d}-fumble`} scope="col">
                {t('statsFumbles')}
              </th>,
            ])}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} data-testid="stats-row">
              <th scope="row">{rollerName(r)}</th>
              <td>{r.rolls}</td>
              {dice.map((d) => (
                <DieCells key={d} s={r[d]} />
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Würfelstatistik je Spieler: letzte Sitzung oder alles im Protokoll. */
export function StatsDialog({
  adventureId,
  onClose,
}: {
  adventureId: string;
  onClose: () => void;
}) {
  const [stats, setStats] = useState<StatsResponse | null>(null);
  const [failed, setFailed] = useState(false);
  const [all, setAll] = useState(false);

  useEffect(() => {
    let alive = true;
    api
      .get<StatsResponse>(asViewer(`/api/adventures/${adventureId}/stats`))
      .then((r) => alive && setStats(r))
      .catch((e: Error) => {
        if (!alive) return;
        setFailed(true);
        useGame.getState().pushError(e.message);
      });
    return () => {
      alive = false;
    };
  }, [adventureId]);

  return (
    <Modal title={t('statsTitle')} onClose={onClose}>
      <div className="advantage" role="group" aria-label={t('statsRange')}>
        {[false, true].map((x) => (
          <button
            key={String(x)}
            type="button"
            className={`small ${all === x ? '' : 'secondary'}`}
            aria-pressed={all === x}
            onClick={() => setAll(x)}
          >
            {t(x ? 'statsAll' : 'statsSession')}
          </button>
        ))}
      </div>
      {stats ? (
        <StatsTable rows={all ? stats.totalRolls : stats.sessionRolls} />
      ) : (
        !failed && <p className="muted">{t('loading')}</p>
      )}
      <p className="muted small">{t('statsHint')}</p>
    </Modal>
  );
}
