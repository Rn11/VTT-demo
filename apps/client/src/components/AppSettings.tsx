import { useState, useSyncExternalStore } from 'react';
import { useAlertSignal } from '../lib/alertCenter';
import { askInstall, isIos, isStandalone, isTouch, useInstall } from '../lib/install';
import { enableNotify, isGranted, notifyProblem, useNotify } from '../lib/notify';
import { useGame } from '../lib/store';
import { canKeepAwake, useKeepAwake } from '../lib/wakeLock';
import { useSpeechShown } from '../lib/speech';
import { t } from '../i18n';

function Switch(props: { label: string; on: boolean; onChange: (on: boolean) => void }) {
  return (
    <label className="check">
      <input
        type="checkbox"
        checked={props.on}
        onChange={(e) => props.onChange(e.target.checked)}
      />
      {props.label}
    </label>
  );
}

const onFullscreen = (cb: () => void) => {
  document.addEventListener('fullscreenchange', cb);
  return () => document.removeEventListener('fullscreenchange', cb);
};

/** iPhones kennen kein Vollbild für Seiten; dort hilft nur der Startbildschirm. */
export function FullscreenSwitch() {
  const on = useSyncExternalStore(onFullscreen, () => document.fullscreenElement !== null);
  if (!document.fullscreenEnabled) return null;
  const toggle = (want: boolean) => {
    const done = want ? document.documentElement.requestFullscreen() : document.exitFullscreen();
    // Abgelehnt: Häkchen folgt dem echten Zustand.
    done.catch(() => undefined);
  };
  return <Switch label={t('appFullscreen')} on={on} onChange={toggle} />;
}

function InstallHint() {
  const offer = useInstall((s) => s.offer);
  if (isStandalone()) return null;
  if (offer)
    return (
      <button type="button" className="secondary small" onClick={() => void askInstall()}>
        {t('appInstall')}
      </button>
    );
  if (!isTouch()) return null;
  return <p className="small muted">{t(isIos() ? 'appInstallIos' : 'appInstallMenu')}</p>;
}

function NotifySwitch({ isGm }: { isGm: boolean }) {
  const { on, set } = useNotify();
  const [problem, setProblem] = useState(notifyProblem);
  const toggle = async (want: boolean) => {
    if (!want) return set(false);
    try {
      await enableNotify();
      setProblem(notifyProblem());
    } catch {
      setProblem(t('appNotifyMissing'));
    }
  };
  return (
    <>
      {!problem && (
        <Switch
          label={t(isGm ? 'appNotifyGm' : 'appNotify')}
          on={on && isGranted()}
          onChange={(v) => void toggle(v)}
        />
      )}
      <p className="small muted">{problem ?? t('appNotifyHint')}</p>
    </>
  );
}

/** Menü „Mehr“: Handy-Einstellungen, alle nur für dieses Gerät. */
export function AppSettings() {
  const awake = useKeepAwake();
  const alert = useAlertSignal();
  const speech = useSpeechShown();
  // Hinweise bekommt, wer eigene Figuren führt, und die SL bei der X-Karte.
  const isGm = useGame((s) => s.me?.role === 'gm');
  const plays = useGame((s) => !s.me?.spectator);
  return (
    <div className="app-settings" role="group" aria-label={t('appSettings')}>
      <InstallHint />
      <FullscreenSwitch />
      {canKeepAwake() && <Switch label={t('appKeepAwake')} on={awake.on} onChange={awake.set} />}
      <Switch label={t('appSpeech')} on={speech.on} onChange={speech.set} />
      {plays && (
        <>
          <Switch label={t(isGm ? 'appAlertGm' : 'appAlert')} on={alert.on} onChange={alert.set} />
          <NotifySwitch isGm={isGm} />
        </>
      )}
    </div>
  );
}
