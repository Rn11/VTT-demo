import { useState, type FormEvent } from 'react';
import { api, type Gm } from '../lib/api';
import { t } from '../i18n';
import { Icon } from '../components/Icon';
import { OpenLink } from '../components/OpenLink';
import { MyTables, type MyTable } from '../components/MyTables';

interface AuthPageProps {
  mode: 'setup' | 'login';
  tables?: MyTable[];
  onDone: (gm: Gm) => void;
}

export function AuthPage({ mode, tables = [], onDone }: AuthPageProps) {
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const r = await api.post<{ gm: Gm }>(mode === 'setup' ? '/api/setup' : '/api/login', {
        name: name.trim(),
        password,
      });
      onDone(r.gm);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth">
      <MyTables tables={tables} />
      {mode === 'login' && <OpenLink />}
      <form className="card stack" onSubmit={(e) => void submit(e)}>
        <h1>
          <Icon name="dice" /> {t('appName')}
        </h1>
        <h2>{mode === 'setup' ? t('setupTitle') : t('loginTitle')}</h2>
        <p className="muted">{mode === 'setup' ? t('setupHint') : t('loginHint')}</p>
        <label>
          {t('name')}
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            maxLength={40}
            autoFocus
            autoComplete="username"
          />
        </label>
        <label>
          {t('password')} {mode === 'setup' && <span className="muted">({t('passwordHint')})</span>}
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            minLength={mode === 'setup' ? 8 : 1}
            autoComplete={mode === 'setup' ? 'new-password' : 'current-password'}
          />
        </label>
        {error && (
          <p className="error-text" role="alert">
            {error}
          </p>
        )}
        <button type="submit" disabled={busy}>
          {mode === 'setup' ? t('setupSubmit') : t('login')}
        </button>
        {mode === 'login' && (
          <p className="muted small">
            {t('forgotPassword', {
              command: 'npm run passwort',
              docker: 'docker compose exec vtt npm run passwort',
            })}
          </p>
        )}
      </form>
    </div>
  );
}
