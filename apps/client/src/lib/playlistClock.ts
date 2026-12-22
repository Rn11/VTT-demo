import { channelPosition } from '@vtt/shared';
import { assetUrl } from './api';
import { useSound } from './audio';
import { silentPlaylists, type SilentPlaylist } from './sceneAudio';
import { send } from './socket';
import { useGame } from './store';

/**
 * Playlists weiterschalten, die die SL gerade nicht hört (Ton einer anderen Teilgruppe oder „Ton an“ fehlt): Der Server
 * kennt keine Titellängen, also lädt dieses Gerät nur die Metadaten und meldet das Ende per Uhr.
 */

interface Watch {
  probe: HTMLAudioElement;
  timer?: ReturnType<typeof setTimeout>;
}

const keyOf = ({ sceneId, channel, ch }: SilentPlaylist): string =>
  [sceneId ?? '', channel, ch.assetId, ch.index, ch.anchor, ch.position].join('|');

/** Beim Betreten des Spieltischs starten; liefert die Aufräumfunktion. */
export function startPlaylistClock(): () => void {
  const watches = new Map<string, Watch>();

  const drop = (key: string, w: Watch): void => {
    clearTimeout(w.timer);
    w.probe.removeAttribute('src');
    watches.delete(key);
  };

  const watch = (key: string, { sceneId, channel, ch }: SilentPlaylist): void => {
    const w: Watch = { probe: new Audio() };
    watches.set(key, w);
    w.probe.preload = 'metadata';
    w.probe.addEventListener('loadedmetadata', () => {
      if (watches.get(key) !== w || !Number.isFinite(w.probe.duration)) return;
      const now = Date.now() + useGame.getState().serverOffset;
      const left = Math.max(0, w.probe.duration - channelPosition(ch, now)) * 1000;
      w.timer = setTimeout(
        () =>
          send({ type: 'audio.next', channel, from: ch.index, ...(sceneId ? { sceneId } : {}) }),
        left,
      );
    });
    w.probe.src = assetUrl(ch.assetId!);
  };

  const sync = (): void => {
    const s = useGame.getState();
    const wanted = new Map(
      s.me?.role === 'gm'
        ? silentPlaylists(s, useSound.getState().enabled).map((p) => [keyOf(p), p] as const)
        : [],
    );
    for (const [key, w] of watches) if (!wanted.has(key)) drop(key, w);
    for (const [key, p] of wanted) if (!watches.has(key)) watch(key, p);
  };

  const stopSound = useSound.subscribe((s, prev) => {
    if (s.enabled !== prev.enabled) sync();
  });
  const stop = useGame.subscribe((s, prev) => {
    // Neuer Gesamtzustand (Neuverbindung): Eine Meldung kann verloren sein, alle Uhren neu stellen.
    if (s.me !== prev.me) for (const [key, w] of watches) drop(key, w);
    if (
      s.me !== prev.me ||
      s.audio !== prev.audio ||
      s.sceneAudio !== prev.sceneAudio ||
      s.viewSceneId !== prev.viewSceneId
    )
      sync();
  });
  sync();
  return () => {
    stop();
    stopSound();
    for (const [key, w] of watches) drop(key, w);
  };
}
