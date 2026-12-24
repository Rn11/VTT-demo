import { useRef, useState, type FormEvent } from 'react';
import { api } from '../lib/api';
import { t } from '../i18n';

const EMPTY = { current: '', next: '', repeat: '' };
type Field = keyof typeof EMPTY;

const FIELDS = [
  { key: 'current', label: 'currentPassword', minLength: 1, autoComplete: 'current-password' },
  { key: 'next', label: 'newPassword', minLength: 8, autoComplete: 'new-password' },
  { key: 'repeat', label: 'repeatPassword', minLength: 8, autoComplete: 'new-password' },
] as const;

/** Eigenes Konto auf der Übersicht: Passwort ändern, andere Geräte abmelden. */
export function AccountSettings({ name }: { name: string }) {
  const [open, setOpen] = useState(false);
  const [values, setValues] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = async (action: () => Promise<unknown>, success: string): Promise<boolean> => {
    setBusy(true);
    setDone(null);
    setError(null);
    try {
      await action();
      setDone(success);
      return true;
    } catch (err) {
      setError((err as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const { current, next, repeat } = values;
    if (next !== repeat) {
      setDone(null);
      return setError(t('passwordMismatch'));
    }
    if (!(await run(() => api.post('/api/password', { current, next }), t('passwordChanged'))))
      return;
    setValues(EMPTY);
    setOpen(false);
    toggle.current?.focus();
  };

  const set = (key: Field, value: string) => setValues((v) => ({ ...v, [key]: value }));

  return (
    <div className="stack" data-testid="account">
      <div className="row">
        <button
          ref={toggle}
          type="button"
          className="link"
          aria-expanded={open}
          onClick={() => {
            setOpen(!open);
            setValues(EMPTY);
            setError(null);
            setDone(null);
          }}
        >
          {t('changePassword')}
        </button>
        <button
          type="button"
          className="link"
          disabled={busy}
          onClick={() => void run(() => api.post('/api/logout-others'), t('logoutOthersDone'))}
        >
          {t('logoutOthers')}
        </button>
      </div>
      {open && (
        <form className="stack" onSubmit={(e) => void submit(e)}>
          {/* Für Passwortverwaltungen: zu welchem Konto das neue Passwort gehört. */}
          <input type="text" value={name} autoComplete="username" readOnly hidden />
          {FIELDS.map(({ key, label, minLength, autoComplete }) => (
            <label key={key}>
              {t(label)}
              {key === 'next' && <span className="muted"> ({t('passwordHint')})</span>}
              <input
                type="password"
                value={values[key]}
                onChange={(e) => set(key, e.target.value)}
                required
                minLength={minLength}
                maxLength={200}
                autoComplete={autoComplete}
              />
            </label>
          ))}
          <p className="muted small">{t('passwordChangeHint')}</p>
          <div className="row">
            <button type="submit" disabled={busy}>
              {t('changePassword')}
            </button>
          </div>
        </form>
      )}
      <p role="status" className="muted small">
        {done}
      </p>
      {error && (
        <p role="alert" className="error-text">
          {error}
        </p>
      )}
    </div>
  );
}
