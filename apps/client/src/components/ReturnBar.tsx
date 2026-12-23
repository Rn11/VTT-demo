import { useState } from 'react';
import type { SeatReturn } from '@vtt/shared';
import { api } from '../lib/api';
import { seatFor } from '../lib/seatReturn';
import { useGame } from '../lib/store';
import { t } from '../i18n';

/** Mehr Anfragen auf einmal würden den Tisch verdecken; die übrigen rücken nach. */
const MAX_SHOWN = 3;

function ReturnRow({ request }: { request: SeatReturn }) {
  const adventureId = useGame((s) => s.adventure?.id);
  const players = useGame((s) => s.players);
  const online = useGame((s) => s.online);
  const [chosen, setChosen] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const seats = Object.values(players);
  const wanted = chosen ?? seatFor(request.name, seats)?.id ?? '';
  const seat = players[wanted] ? wanted : '';

  const answer = async (playerId: string | null) => {
    setBusy(true);
    setError(null);
    try {
      // Danach schickt der Server die neue Liste, und die Zeile verschwindet.
      await api.post(`/api/adventures/${adventureId}/returns/${request.id}`, { playerId });
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <div className="safety-bar return-bar" data-testid="return-request">
      <span role="alert">
        <strong>
          <bdi>{t('returnAsks', { name: request.name })}</bdi>
        </strong>{' '}
        <span className="badge">{t('returnNumber', { code: request.code })}</span>
      </span>
      <select
        aria-label={`${t('returnSeat')}: ${request.name}`}
        value={seat}
        onChange={(e) => setChosen(e.target.value)}
      >
        <option value="">{t('returnSeatChoose')}</option>
        {seats.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
      </select>
      <button
        type="button"
        className="small"
        disabled={busy || !seat}
        onClick={() => void answer(seat)}
      >
        {t('returnConfirm')}
      </button>
      <button
        type="button"
        className="secondary small"
        disabled={busy}
        onClick={() => void answer(null)}
      >
        {t('returnDecline')}
      </button>
      <p className="small">{t('returnAskNumber')}</p>
      {seat && online.includes(seat) && <p className="small">⚠ {t('returnOnline')}</p>}
      {error && (
        <p className="error-text" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

/** Leiste über dem Tisch: Jemand möchte mit neuem Gerät zurück auf seinen Platz (nur Besitzer). */
export function ReturnBar() {
  const requests = useGame((s) => s.seatReturns);
  const more = requests.length - MAX_SHOWN;
  return (
    <>
      {requests.slice(0, MAX_SHOWN).map((r) => (
        <ReturnRow key={r.id} request={r} />
      ))}
      {more > 0 && (
        <div className="safety-bar return-bar small">{t('returnMore', { n: String(more) })}</div>
      )}
    </>
  );
}
