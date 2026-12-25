import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { BackupStatus } from '@vtt/shared';
import { api } from '../lib/api';
import { t } from '../i18n';

/** So oft fragt die Übersicht nach, ob die Datei fertig ist. */
const POLL_MS = 3000;

const loadStatus = async () =>
  (await api.get<{ backup: BackupStatus | null }>('/api/backup')).backup;

const when = (at: number) =>
  new Date(at).toLocaleString(t('timeLocale'), { dateStyle: 'medium', timeStyle: 'short' });

/** Über einen Link statt `fetch`: Der Browser schreibt gleich auf die Platte, auch mehrere GB. */
function startDownload(path: string): void {
  const link = document.createElement('a');
  link.href = path;
  link.download = '';
  document.body.appendChild(link);
  link.click();
  link.remove();
}

function DailyLine({ daily }: { daily: BackupStatus['daily'] }) {
  if (!daily) return <p className="muted small">{t('backupDailyOff')}</p>;
  const last = daily.lastAt === null ? t('backupNever') : when(daily.lastAt);
  return (
    <>
      <p className="muted small">{t('backupDaily', { when: last })}</p>
      {daily.failedAt !== null && (
        <p className="error-text">{t('backupDailyFailed', { when: when(daily.failedAt) })}</p>
      )}
    </>
  );
}

/** Sicherungen auf der Übersicht; der Server liefert sie nur dem zuerst angelegten Konto. */
export function BackupSettings({ name }: { name: string }) {
  const [backup, setBackup] = useState<BackupStatus | null>(null);
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<'started' | 'finished' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const toggle = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    let stale = false;
    loadStatus().then(
      (r) => !stale && setBackup(r),
      (err: Error) => !stale && setError(err.message),
    );
    return () => {
      stale = true;
    };
  }, []);

  // Den Download selbst sieht die Seite nicht: Der Server weiß, ob alles angekommen ist.
  const before = backup?.fullAt ?? null;
  useEffect(() => {
    if (progress !== 'started') return;
    let stale = false;
    const timer = setInterval(() => {
      loadStatus().then(
        (r) => {
          if (stale || !r || r.fullActive) return;
          setBackup(r);
          setProgress(r.fullAt === before ? null : 'finished');
          if (r.fullAt === before) setError(t('backupAborted'));
        },
        // Kurz ohne Verbindung: beim nächsten Mal wieder.
        () => {},
      );
    }, POLL_MS);
    return () => {
      stale = true;
      clearInterval(timer);
    };
  }, [progress, before]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setProgress(null);
    setError(null);
    try {
      const { path } = await api.post<{ path: string }>('/api/backup', { password });
      startDownload(path);
      setProgress('started');
      setOpen(false);
      toggle.current?.focus();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setPassword('');
      setBusy(false);
    }
  };

  if (!backup)
    return error ? (
      <p role="alert" className="error-text">
        {error}
      </p>
    ) : null;

  return (
    <section className="stack" data-testid="backup" aria-label={t('backupTitle')}>
      <strong>{t('backupTitle')}</strong>
      <DailyLine daily={backup.daily} />
      <p className="muted small">
        {t('backupFull', { when: backup.fullAt === null ? t('backupNever') : when(backup.fullAt) })}
      </p>
      <div className="row">
        <button
          ref={toggle}
          type="button"
          className="link"
          aria-expanded={open}
          onClick={() => {
            setOpen(!open);
            setPassword('');
            setError(null);
            if (progress === 'finished') setProgress(null);
          }}
        >
          {t('backupLoad')}
        </button>
      </div>
      {open && (
        <form className="stack" onSubmit={(e) => void submit(e)}>
          {/* Für Passwortverwaltungen: zu welchem Konto das Passwort gehört. */}
          <input type="text" value={name} autoComplete="username" readOnly hidden />
          <p className="muted small">{t('backupHint')}</p>
          <label>
            {t('backupPassword')}
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              maxLength={200}
              autoComplete="current-password"
            />
          </label>
          <div className="row">
            <button type="submit" disabled={busy}>
              {t('backupStart')}
            </button>
          </div>
        </form>
      )}
      <p role="status" className="muted small">
        {progress && t(progress === 'started' ? 'backupStarted' : 'backupFinished')}
      </p>
      {error && (
        <p role="alert" className="error-text">
          {error}
        </p>
      )}
    </section>
  );
}
