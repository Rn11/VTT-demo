import { t } from '../i18n';
import { useGame } from './store';

/*
 * Bogen, Protokoll oder Handout im eigenen Browserfenster (z. B. auf dem zweiten Bildschirm).
 * Jedes Fenster ist eine eigene Seite mit eigener Verbindung: Es übersteht Neuladen und das
 * Schließen des Spieltischs, der Server filtert wie sonst auch.
 */

export type PopoutTarget =
  { kind: 'log' } | { kind: 'character'; id: string } | { kind: 'handout'; id: string };

const FEATURES: Record<PopoutTarget['kind'], string> = {
  log: 'popup,width=440,height=820',
  character: 'popup,width=840,height=900',
  handout: 'popup,width=820,height=860',
};

export function popoutPath(adventureId: string, target: PopoutTarget): string {
  const base = `/a/${encodeURIComponent(adventureId)}/window/${target.kind}`;
  return target.kind === 'log' ? base : `${base}/${encodeURIComponent(target.id)}`;
}

/** Fenster aus der Adresse lesen; `null` = keine Fensteradresse. */
export function parsePopout(path: string): { adventureId: string; target: PopoutTarget } | null {
  const m = /^\/a\/([^/]+)\/window\/(?:(log)|(character|handout)\/([^/]+))$/.exec(path);
  if (!m) return null;
  try {
    const adventureId = decodeURIComponent(m[1]!);
    if (m[2]) return { adventureId, target: { kind: 'log' } };
    const kind = m[3] as 'character' | 'handout';
    return { adventureId, target: { kind, id: decodeURIComponent(m[4]!) } };
  } catch {
    return null; // kaputte Prozent-Kodierung
  }
}

const showsPath = (w: Window, path: string): boolean => {
  try {
    return w.location.pathname === path;
  } catch {
    return false; // dort läuft inzwischen eine fremde Seite
  }
};

/** Fenster öffnen oder das schon offene nach vorn holen; `false` = vom Browser blockiert. */
export function openPopout(adventureId: string, target: PopoutTarget): boolean {
  const path = popoutPath(adventureId, target);
  // Leere Adresse: Ein offenes Fenster gleichen Namens lädt nicht neu, Getipptes bleibt stehen.
  const w = window.open('', `vtt:${path}`, FEATURES[target.kind]);
  if (!w) {
    useGame.getState().pushError(t('popoutBlocked'));
    return false;
  }
  if (!showsPath(w, path)) w.location.replace(path);
  w.focus();
  return true;
}
