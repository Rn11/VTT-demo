import { useEffect, useState, type FormEvent } from 'react';
import { api } from '../lib/api';
import { navigate } from '../lib/router';
import { t } from '../i18n';
import { Icon } from '../components/Icon';
import { ReturnWait } from './ReturnWait';

interface Invite {
  adventureId: string;
  adventureName: string;
  playerName: string | null;
  /** Nummer der eigenen offenen Anfrage „Ich war schon dabei“. */
  returnCode: string | null;
}

export function JoinPage({ token }: { token: string }) {
  const [invite, setInvite] = useState<Invite | null>(null);
  const [invalid, setInvalid] = useState(false);
  const [name, setName] = useState('');
  const [spectator, setSpectator] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [returnCode, setReturnCode] = useState<string | null>(null);
  const url = `/api/join/${encodeURIComponent(token)}`;

  useEffect(() => {
    api
      .get<Invite>(url)
      .then((r) => {
        setInvite(r);
        setName(r.playerName ?? '');
        setReturnCode(r.returnCode);
      })
      .catch(() => setInvalid(true));
  }, [url]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    const { submitter } = e.nativeEvent as SubmitEvent;
    try {
      if (submitter?.getAttribute('name') === 'return') {
        const asked = await api.post<{ code: string }>(`${url}/return`, { name: name.trim() });
        return setReturnCode(asked.code);
      }
      const r = await api.post<{ adventureId: string }>(url, {
        name: name.trim(),
        spectator,
      });
      navigate(`/a/${r.adventureId}`, true);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (invalid) return <div className="center-msg">{t('inviteInvalid')}</div>;
  if (!invite) return <div className="center-msg">{t('loading')}</div>;

  if (returnCode)
    return (
      <div className="auth">
        <div className="card stack">
          <h1>
            <Icon name="dice" /> {t('joinTitle', { name: invite.adventureName })}
          </h1>
          <ReturnWait
            url={`${url}/return`}
            code={returnCode}
            onEnd={(answered) => {
              setReturnCode(null);
              setError(answered ? t('returnNone') : null);
            }}
          />
        </div>
      </div>
    );

  return (
    <div className="auth">
      <form className="card stack" onSubmit={(e) => void submit(e)}>
        <h1>
          <Icon name="dice" /> {t('joinTitle', { name: invite.adventureName })}
        </h1>
        <p className="muted">{t('joinHint')}</p>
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
        {!invite.playerName && (
          <label className="check" title={t('spectatorHint')}>
            <input
              type="checkbox"
              checked={spectator}
              onChange={(e) => setSpectator(e.target.checked)}
            />{' '}
            {t('joinSpectator')}
          </label>
        )}
        {error && (
          <p className="error-text" role="alert">
            {error}
          </p>
        )}
        <button type="submit" disabled={busy}>
          {invite.playerName && name === invite.playerName ? t('rejoin', { name }) : t('join')}
        </button>
        <p className="muted small">{t('joinReturnHint')}</p>
        <button type="submit" name="return" className="secondary" disabled={busy}>
          {t('joinReturn')}
        </button>
      </form>
    </div>
  );
}
