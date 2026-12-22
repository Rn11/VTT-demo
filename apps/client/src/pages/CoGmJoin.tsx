import { useEffect, useState, type FormEvent } from 'react';
import { api, ApiError } from '../lib/api';
import { navigate } from '../lib/router';
import { t } from '../i18n';
import { Icon } from '../components/Icon';

interface CoGmInvite {
  adventureId: string;
  adventureName: string;
  /** Dieser Browser leitet das Abenteuer schon. */
  leads: boolean;
}

/** Einmal-Link zur zweiten Spielleitung: Name eingeben, dann direkt an den Tisch. */
export function CoGmJoinPage({ code }: { code: string }) {
  const [invite, setInvite] = useState<CoGmInvite | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const url = `/api/cogm/${encodeURIComponent(code)}`;

  useEffect(() => {
    api
      .get<CoGmInvite>(url)
      .then((r) => (r.leads ? navigate(`/a/${r.adventureId}`, true) : setInvite(r)))
      .catch((e: Error) =>
        setFailed(e instanceof ApiError && e.status === 404 ? t('coGmInvalid') : e.message),
      );
  }, [url]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const r = await api.post<{ adventureId: string }>(url, { name: name.trim() });
      navigate(`/a/${r.adventureId}`, true);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };

  if (failed) return <div className="center-msg">{failed}</div>;
  if (!invite) return <div className="center-msg">{t('loading')}</div>;

  return (
    <div className="auth">
      <form className="card stack" onSubmit={(e) => void submit(e)}>
        <h1>
          <Icon name="dice" /> {t('coGmJoinTitle', { name: invite.adventureName })}
        </h1>
        <p className="muted">{t('coGmJoinHint')}</p>
        <label>
          {t('yourName')}
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            maxLength={40}
            autoFocus
          />
        </label>
        {error && (
          <p className="error-text" role="alert">
            {error}
          </p>
        )}
        <button type="submit" disabled={busy}>
          {t('coGmJoin')}
        </button>
      </form>
    </div>
  );
}
