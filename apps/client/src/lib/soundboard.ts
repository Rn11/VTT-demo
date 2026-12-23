import type { SoundTile } from '@vtt/shared';
import { audibleLoops, audioTarget, soundTarget } from './sceneAudio';
import { isTypingTarget, soundKeyFor } from './shortcuts';
import { send } from './socket';
import { useGame } from './store';

/**
 * Kachel für alle (bei aufgeteilter Gruppe: für die gerade gesteuerte Teilgruppe) abspielen.
 * Schleifen schaltet jeder weitere Druck aus und wieder ein.
 */
export function playTile({ id, assetId, volume, loop }: SoundTile): void {
  const s = useGame.getState();
  if (loop) {
    const on = !audibleLoops(s).some((l) => l.tileId === id);
    send({ type: 'sfx.loop', tileId: id, on, ...audioTarget(s) });
  } else send({ type: 'sfx.play', assetId, volume, ...soundTarget(s) });
}

/** Umschalt+Buchstabe löst Kacheln aus, egal welcher Reiter offen ist. */
export function startSoundboardKeys(): () => void {
  const onKey = (e: KeyboardEvent) => {
    if (e.isComposing || e.defaultPrevented) return;
    const key = soundKeyFor({
      key: e.key,
      shiftKey: e.shiftKey,
      ctrlKey: e.ctrlKey,
      altKey: e.altKey,
      metaKey: e.metaKey,
      typing: isTypingTarget(e.target),
    });
    const tile = key && useGame.getState().soundboard.find((x) => x.key === key);
    if (!tile || document.querySelector('[aria-modal="true"]')) return;
    e.preventDefault();
    if (!e.repeat) playTile(tile);
  };
  window.addEventListener('keydown', onKey);
  return () => window.removeEventListener('keydown', onKey);
}
