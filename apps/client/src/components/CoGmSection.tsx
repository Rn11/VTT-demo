import { useCallback, useEffect, useRef, useState } from 'react';
import type { CoGm } from '@vtt/shared';
import { api, copyText } from '../lib/api';
import { useGame } from '../lib/store';
import { lang, t } from '../i18n';
import { Section } from './ui';
import { Icon } from './Icon';

const dateText = (ms: number) =>
  new Date(ms).toLocaleDateString(lang, { day: 'numeric', month: 'long' });

/** Zweite Spielleitung einladen und wieder entfernen (nur Besitzer des Abenteuers). */
export function CoGmSection() {
  const adventureId = useGame((s) => s.adventure?.id);
  const [list, setList] = useState<CoGm[]>([]);
  const [link, setLink] = useState<{ id: string; url: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Nummer der letzten Abfrage: ältere Antworten verwerfen. */
  const latest = useRef(0);
  const url = `/api/adventures/${adventureId}/cogms`;

  const load = useCallback(async () => {
    const n = ++latest.current;
    try {
      const r = await api.get<{ coGms: CoGm[] }>(url);
      if (n === latest.current) setList(r.coGms);
    } catch (e) {
      if (n === latest.current) setError((e as Error).message);
    }
  }, [url]);

  useEffect(() => {
    void load();
    // Angenommen wird der Link woanders: beim Zurückkommen in dieses Fenster nachsehen.
    const onFocus = () => void load();
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [load]);

  const run = async (action: () => Promise<void>) => {
    setError(null);
    setBusy(true);
    try {
      await action();
    } catch (e) {
      setError((e as Error).message);
    }
    await load();
    setBusy(false);
  };

  const invite = () =>
    run(async () => {
      const r = await api.post<{ id: string; path: string }>(url);
      setLink({ id: r.id, url: `${location.origin}${r.path}` });
      setCopied(false);
    });

  const remove = (c: CoGm) => {
    if (c.name !== null && !window.confirm(t('coGmRemoveConfirm', { name: c.name }))) return;
    void run(async () => {
      await api.del(`${url}/${c.id}`);
    });
  };

  // Link nur zeigen, solange er noch einlösbar ist.
  const open = link && list.some((c) => c.id === link.id && c.name === null) ? link : null;

  return (
    <Section title={t('coGmTitle')}>
      <p className="muted small">{t('coGmHint')}</p>
      <ul className="cards">
        {list.map((c) => (
          <li key={c.id} className="row" data-testid="co-gm">
            <span className={c.name === null ? 'grow muted' : 'grow'}>
              {c.name ?? t('coGmOpen', { date: dateText(c.expiresAt ?? 0) })}
            </span>
            <button
              type="button"
              className="secondary small danger"
              disabled={busy}
              aria-label={
                c.name === null
                  ? `${t('coGmWithdraw')}: ${dateText(c.expiresAt ?? 0)}`
                  : `${t('coGmRemove')}: ${c.name}`
              }
              onClick={() => remove(c)}
            >
              {c.name === null ? t('coGmWithdraw') : t('coGmRemove')}
            </button>
          </li>
        ))}
      </ul>
      {open && (
        <>
          <div className="row">
            <code className="invite-url grow" data-testid="co-gm-link">
              {open.url}
            </code>
            <button
              type="button"
              className="small"
              onClick={() => {
                void copyText(open.url);
                setCopied(true);
              }}
            >
              {copied ? t('copied') : t('coGmCopy')}
            </button>
          </div>
          <p className="muted small">{t('coGmLinkHint')}</p>
        </>
      )}
      <button type="button" className="small" disabled={busy} onClick={() => void invite()}>
        <Icon name="link" /> {t('coGmInvite')}
      </button>
      {error && (
        <p className="error-text" role="alert">
          {error}
        </p>
      )}
    </Section>
  );
}
