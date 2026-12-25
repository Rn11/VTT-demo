import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { DEFAULT_EDITION, EDITIONS, type Edition, type StorageTotals } from '@vtt/shared';
import { api, copyText, inviteUrl, type AdventureSummary, type Gm } from '../lib/api';
import { navigate } from '../lib/router';
import { lang, t } from '../i18n';
import { AccountSettings } from '../components/AccountSettings';
import { BackupSettings } from '../components/BackupSettings';
import { LanguageToggle } from '../components/ui';
import { Icon } from '../components/Icon';
import { MyTables, type MyTable } from '../components/MyTables';
import { VersionLine } from '../components/ReleaseNotes';
import { copyName } from '../lib/copyName';
import { fileSize } from '../lib/fileSize';

function AdventureRow({
  a,
  size,
  onChange,
  onError,
}: {
  a: AdventureSummary;
  /** Speicherbedarf in Byte; fehlt, solange der Server misst. */
  size: number | undefined;
  onChange: () => void;
  onError: (message: string | null) => void;
}) {
  const [copying, setCopying] = useState(false);
  const [copied, setCopied] = useState(false);
  const rename = async () => {
    const name = window.prompt(t('adventureName'), a.name);
    if (!name?.trim()) return;
    await api.patch(`/api/adventures/${a.id}`, { name: name.trim() });
    onChange();
  };
  const copy = async () => {
    const name = window.prompt(t('copyAdventureName'), copyName(a.name));
    if (!name?.trim()) return;
    setCopying(true);
    onError(null);
    try {
      await api.post(`/api/adventures/${a.id}/copy`, { name: name.trim().slice(0, 120) });
      onChange();
    } catch (err) {
      onError((err as Error).message);
    } finally {
      setCopying(false);
    }
  };
  const remove = async () => {
    if (!window.confirm(t('confirmDelete', { name: a.name }))) return;
    await api.del(`/api/adventures/${a.id}`);
    onChange();
  };
  const renew = async () => {
    if (!window.confirm(t('renewInviteConfirm'))) return;
    await api.post(`/api/adventures/${a.id}/invite`);
    onChange();
  };
  return (
    <li className="card adventure" data-testid="adventure">
      <div className="grow">
        <a
          href={`/a/${a.id}`}
          className="adv-title"
          onClick={(e) => {
            e.preventDefault();
            navigate(`/a/${a.id}`);
          }}
        >
          {a.name}
        </a>
        {size !== undefined && (
          <span
            className="muted small nowrap"
            data-testid="adventure-size"
            title={t('storageSize')}
          >
            {' '}
            {fileSize(size)}
          </span>
        )}
        <div className="row invite">
          <code className="invite-url" data-testid="invite-url">
            {inviteUrl(a.inviteToken)}
          </code>
          <button
            type="button"
            className="small secondary"
            onClick={() => {
              void copyText(inviteUrl(a.inviteToken));
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            }}
          >
            {copied ? t('copied') : t('copyInvite')}
          </button>
          <button type="button" className="link small" onClick={() => void renew()}>
            {t('renewInvite')}
          </button>
        </div>
      </div>
      <div className="row">
        <button type="button" onClick={() => navigate(`/a/${a.id}`)}>
          {t('open')}
        </button>
        <a className="button secondary" href={`/api/adventures/${a.id}/export`} download>
          {t('export')}
        </a>
        <button type="button" className="link" disabled={copying} onClick={() => void copy()}>
          {copying ? t('loading') : t('copy')}
        </button>
        <button type="button" className="link" onClick={() => void rename()}>
          {t('rename')}
        </button>
        <button type="button" className="link danger" onClick={() => void remove()}>
          {t('delete')}
        </button>
      </div>
    </li>
  );
}

function AddGm() {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/api/gms', { name: name.trim(), password });
      setMsg(t('gmCreated', { name: name.trim() }));
      setName('');
      setPassword('');
    } catch (err) {
      setMsg((err as Error).message);
    }
  };
  if (!open)
    return (
      <button type="button" className="link" onClick={() => setOpen(true)}>
        + {t('addGm')}
      </button>
    );
  return (
    <form className="row" onSubmit={(e) => void submit(e)}>
      <input
        placeholder={t('name')}
        aria-label={t('name')}
        value={name}
        onChange={(e) => setName(e.target.value)}
        required
        maxLength={40}
      />
      <input
        type="password"
        placeholder={`${t('password')} (${t('passwordHint')})`}
        aria-label={t('password')}
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        required
        minLength={8}
        autoComplete="new-password"
      />
      <button type="submit">{t('create')}</button>
      {msg && <span className="muted">{msg}</span>}
    </form>
  );
}

interface DashboardProps {
  gm: Gm;
  /** Fremde Abenteuer, die dieser Browser als zweite Spielleitung mitleitet. */
  led?: MyTable[];
  onLogout: () => void;
}

/** Fertige Einstiegsabenteuer (Kennungen wie im Server, `starter/index.ts`). */
const STARTERS = [
  { key: 'mill', name: 'starterMill', hint: 'starterMillHint' },
  { key: 'bell', name: 'starterBell', hint: 'starterBellHint' },
] as const;
type StarterKey = (typeof STARTERS)[number]['key'];

export function Dashboard({ gm, led = [], onLogout }: DashboardProps) {
  const [list, setList] = useState<AdventureSummary[] | null>(null);
  const [sizes, setSizes] = useState<StorageTotals['sizes']>({});
  const [name, setName] = useState('');
  const [samples, setSamples] = useState(true);
  const [edition, setEdition] = useState<Edition>(DEFAULT_EDITION);
  const [starterEdition, setStarterEdition] = useState<Edition>(DEFAULT_EDITION);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [loadingStarter, setLoadingStarter] = useState<StarterKey | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const load = useCallback(() => {
    api
      .get<{ adventures: AdventureSummary[] }>('/api/adventures')
      .then((r) => setList(r.adventures))
      .catch((e: Error) => setError(e.message));
    api
      .get<StorageTotals>('/api/storage')
      .then((r) => setSizes(r.sizes))
      // Nur eine Zusatzangabe: Ohne sie bleibt die Liste voll nutzbar.
      .catch(() => setSizes({}));
  }, []);

  useEffect(() => {
    load();
    document.title = t('appName');
  }, [load]);

  const create = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await api.post('/api/adventures', { name: name.trim(), samples, edition });
      setName('');
      load();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const createStarter = async (key: StarterKey) => {
    const rules = key === 'mill' ? { edition: starterEdition } : {};
    setBusy(true);
    setLoadingStarter(key);
    setError(null);
    try {
      await api.post('/api/adventures/starter', { key, lang, ...rules });
      load();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
      setLoadingStarter(null);
    }
  };

  const importZip = async (files: FileList | null) => {
    const f = files?.[0];
    if (!f) return;
    setBusy(true);
    setError(null);
    try {
      const form = new FormData();
      form.append('file', f, f.name);
      await api.post('/api/import', form);
      load();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
      if (fileInput.current) fileInput.current.value = '';
    }
  };

  const logout = async () => {
    await api.post('/api/logout');
    onLogout();
  };

  const total = Object.values(sizes).reduce((a, b) => a + b, 0);

  return (
    <div className="dashboard">
      <header className="topbar">
        <strong>
          <Icon name="dice" /> {t('appName')}
        </strong>
        <span className="grow" />
        <span className="muted">{gm.name}</span>
        <button type="button" className="link" onClick={() => void logout()}>
          {t('logout')}
        </button>
        <LanguageToggle />
      </header>
      <div className="dashboard-body">
        <h1>{t('dashboardTitle')}</h1>
        <form className="card stack" onSubmit={(e) => void create(e)}>
          <h2>{t('newAdventure')}</h2>
          <div className="row">
            <input
              className="grow"
              placeholder={t('adventureName')}
              aria-label={t('adventureName')}
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={120}
              required
            />
            <button type="submit" disabled={busy}>
              {t('create')}
            </button>
          </div>
          <label className="check">
            <input
              type="checkbox"
              checked={samples}
              onChange={(e) => setSamples(e.target.checked)}
            />{' '}
            {t('withSamples')}
          </label>
          <label className="check new-edition">
            {t('newEdition')}
            <select
              value={edition}
              data-testid="new-edition"
              onChange={(e) => setEdition(e.target.value as Edition)}
            >
              {EDITIONS.map((x) => (
                <option key={x} value={x}>
                  {x}
                </option>
              ))}
            </select>
            <span className="muted">{t('newEditionHint')}</span>
          </label>
        </form>
        <section className="card stack" aria-labelledby="starter-title">
          <h2 id="starter-title">{t('starterTitle')}</h2>
          <p className="muted small">{t('starterHint')}</p>
          {STARTERS.map(({ key, name, hint }) => (
            <div key={key} className="row starter">
              <div className="grow">
                <h3 id={`starter-${key}`}>{t(name)}</h3>
                <p className="muted small">{t(hint)}</p>
                {key === 'mill' && (
                  <label className="check">
                    {t('newEdition')}
                    <select
                      value={starterEdition}
                      aria-describedby={`starter-${key}`}
                      data-testid="starter-edition"
                      onChange={(e) => setStarterEdition(e.target.value as Edition)}
                    >
                      {EDITIONS.map((x) => (
                        <option key={x} value={x}>
                          {x}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </div>
              <button
                type="button"
                className="secondary"
                disabled={busy}
                aria-busy={loadingStarter === key}
                aria-describedby={`starter-${key}`}
                onClick={() => void createStarter(key)}
              >
                {t(loadingStarter === key ? 'loading' : 'starterLoad')}
              </button>
            </div>
          ))}
        </section>
        {error && (
          <p className="error-text" role="alert">
            {error}
          </p>
        )}
        {list === null ? (
          <p>{t('loading')}</p>
        ) : list.length === 0 ? (
          <p className="empty">{t('noAdventures')}</p>
        ) : (
          <ul className="cards">
            {list.map((a) => (
              <AdventureRow
                key={a.id}
                a={a}
                size={sizes[a.id]}
                onChange={load}
                onError={setError}
              />
            ))}
          </ul>
        )}
        {total > 0 && (
          <p className="muted small" data-testid="storage-all">
            {t('storageAll', { size: fileSize(total) })}
          </p>
        )}
        <MyTables tables={led} />
        <div className="card stack">
          <div className="row">
            <button
              type="button"
              className="secondary"
              disabled={busy}
              onClick={() => fileInput.current?.click()}
            >
              {t('import')}
            </button>
            <input
              ref={fileInput}
              type="file"
              accept=".zip,application/zip"
              hidden
              onChange={(e) => void importZip(e.target.files)}
            />
          </div>
          <p className="muted small">{t('importHint')}</p>
          <AddGm />
          <AccountSettings name={gm.name} />
          <BackupSettings name={gm.name} />
        </div>
        <VersionLine />
      </div>
    </div>
  );
}
