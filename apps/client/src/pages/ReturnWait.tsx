import { useEffect, useRef } from 'react';
import { api, ApiError } from '../lib/api';
import { navigate } from '../lib/router';
import { t } from '../i18n';

type Status = { status: 'none' | 'waiting' } | { status: 'confirmed'; adventureId: string };

const CHECK_MS = 3000;

/** Rückkehrer wartet auf die Spielleitung; fragt nach, bis sie entschieden hat. */
export function ReturnWait({
  url,
  code,
  onEnd,
}: {
  url: string;
  code: string;
  /** `answered`: Anfrage abgelehnt oder abgelaufen, sonst selbst abgebrochen. */
  onEnd: (answered: boolean) => void;
}) {
  const end = useRef(onEnd);
  end.current = onEnd;
  // Der gedrückte Knopf ist weg: Fokus auf den Text, damit Vorleseprogramme ihn melden.
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => box.current?.focus(), []);

  useEffect(() => {
    let gone = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const check = async () => {
      try {
        const r = await api.post<Status>(`${url}/check`);
        if (gone) return;
        if (r.status === 'confirmed') return navigate(`/a/${r.adventureId}`, true);
        if (r.status === 'none') return end.current(true);
      } catch (e) {
        if (gone) return;
        // Einladung erneuert oder Abenteuer gelöscht: Warten ist zwecklos. Sonst weiter versuchen.
        if (e instanceof ApiError && e.status === 404) return end.current(true);
      }
      timer = setTimeout(() => void check(), CHECK_MS);
    };
    timer = setTimeout(() => void check(), CHECK_MS);
    return () => {
      gone = true;
      clearTimeout(timer);
    };
  }, [url]);

  const cancel = () => {
    // Scheitert das Zurückziehen, läuft die Anfrage von selbst ab.
    api.del(url).catch((e: unknown) => console.warn('Anfrage nicht zurückgezogen', e));
    onEnd(false);
  };

  return (
    <div ref={box} tabIndex={-1} className="stack return-waiting" data-testid="return-waiting">
      <p>{t('returnWaiting')}</p>
      <p>
        <strong>{t('returnCode', { code })}</strong>
      </p>
      <button type="button" className="secondary" onClick={cancel}>
        {t('cancel')}
      </button>
    </div>
  );
}
