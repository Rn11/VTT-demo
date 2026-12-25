import { useEffect, useState } from 'react';
import type { TextKey } from '../i18n';
import { api } from './api';
import { socket } from './socket';
import { useGame } from './store';

/**
 * Zugang prüfen, verbinden und beim Verlassen aufräumen. `startServices` startet, was neben der
 * Verbindung läuft (Ton, Hinweise …), und muss stabil sein (Modulebene).
 * Liefert den Hinweis (Textschlüssel), der statt der Seite steht, oder `null`, wenn der Zustand da ist.
 */
export function useTableSession(
  adventureId: string,
  startServices: (adventureId: string) => () => void,
): TextKey | null {
  const status = useGame((s) => s.status);
  const [access, setAccess] = useState<'checking' | 'ok' | 'denied'>('checking');

  useEffect(() => {
    let alive = true;
    void api
      .get<{ role: string | null }>(`/api/adventures/${adventureId}/access`)
      .then((r) => alive && setAccess(r.role ? 'ok' : 'denied'))
      .catch(() => alive && setAccess('denied'));
    return () => {
      alive = false;
    };
  }, [adventureId]);

  useEffect(() => {
    if (access !== 'ok') return;
    useGame.getState().reset();
    socket.connect(adventureId);
    const stop = startServices(adventureId);
    return () => {
      socket.disconnect();
      stop();
      useGame.getState().reset();
    };
  }, [access, adventureId, startServices]);

  if (access === 'denied' || status === 'denied') return 'noAccess';
  if (status === 'gone') return 'adventureGone';
  if (status === 'kicked') return 'kicked';
  if (status === 'full') return 'tooManyWindows';
  if (access === 'checking' || status === 'idle' || status === 'connecting') return 'connecting';
  return null;
}
