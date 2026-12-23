import { Suspense, lazy, useEffect, useState } from 'react';
import { api, type Gm } from './lib/api';
import { parsePopout } from './lib/popout';
import { usePath } from './lib/router';
import { t } from './i18n';
import { LanguageToggle } from './components/ui';
import { ErrorBoundary } from './components/ErrorBoundary';
import type { MyTable } from './components/MyTables';
import { AuthPage } from './pages/Auth';
import { CoGmJoinPage } from './pages/CoGmJoin';
import { Dashboard } from './pages/Dashboard';
import { JoinPage } from './pages/Join';
import { RejoinPage } from './pages/Rejoin';

/** Spieltisch samt PixiJS erst laden, wenn er gebraucht wird: Anmelde- und Beitrittsseite starten schneller. */
const loadTable = () => import('./pages/Table');
const TablePage = lazy(() => loadTable().then((m) => ({ default: m.TablePage })));
const PopoutPage = lazy(() => import('./pages/Popout').then((m) => ({ default: m.PopoutPage })));
/** Nach dem ersten Bild im Leerlauf vorladen, damit der Wechsel an den Tisch sofort geht. */
const prefetchTable = () => {
  const idle = window.requestIdleCallback ?? ((cb: () => void) => window.setTimeout(cb, 1500));
  idle(() => void loadTable().catch(() => undefined));
};

type Me = { gm: Gm | null; needsSetup: boolean; tables?: MyTable[] };

function Home() {
  const [me, setMe] = useState<Me | null>(null);
  const [error, setError] = useState(false);
  const load = () =>
    api
      .get<Me>('/api/me')
      .then(setMe)
      .catch(() => setError(true));
  useEffect(() => {
    void load();
  }, []);

  if (error) return <div className="center-msg">{t('error')}</div>;
  if (!me) return <div className="center-msg">{t('loading')}</div>;
  if (me.needsSetup)
    return <AuthPage mode="setup" onDone={(gm) => setMe({ gm, needsSetup: false })} />;
  if (!me.gm)
    return <AuthPage mode="login" tables={me.tables} onDone={(gm) => setMe({ ...me, gm })} />;
  return (
    <Dashboard
      gm={me.gm}
      led={me.tables?.filter((x) => x.coGm)}
      onLogout={() => setMe({ ...me, gm: null })}
    />
  );
}

export function App() {
  const path = usePath();
  const isTable = /^\/a\//.test(path);
  useEffect(prefetchTable, []);
  const page = (
    // Neuer Pfad = neuer Versuch nach einem Fehler.
    <ErrorBoundary key={path}>
      <Page path={path} />
    </ErrorBoundary>
  );
  // Spieltisch hat eigene Bereiche (Kopf, Karte als <main>, Seitenleiste).
  if (isTable) return page;
  return (
    <main>
      {page}
      <LanguageToggle className="secondary small lang-corner" />
    </main>
  );
}

function Page({ path }: { path: string }) {
  const join = /^\/join\/([^/]+)$/.exec(path);
  if (join) return <JoinPage token={decodeURIComponent(join[1]!)} />;
  const rejoin = /^\/rejoin\/([^/]+)$/.exec(path);
  if (rejoin) return <RejoinPage code={decodeURIComponent(rejoin[1]!)} />;
  const coGm = /^\/cogm\/([^/]+)$/.exec(path);
  if (coGm) return <CoGmJoinPage code={decodeURIComponent(coGm[1]!)} />;
  const popout = parsePopout(path);
  if (popout)
    return (
      <Suspense fallback={<div className="center-msg">{t('loading')}</div>}>
        <PopoutPage {...popout} />
      </Suspense>
    );
  const table = /^\/a\/([^/]+)$/.exec(path);
  if (table)
    return (
      <Suspense fallback={<div className="center-msg">{t('loading')}</div>}>
        <TablePage key={table[1]} adventureId={decodeURIComponent(table[1]!)} />
      </Suspense>
    );
  return <Home />;
}
