import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import {
  acceptFiles,
  applyDrop,
  cancelDrop,
  clearFailed,
  closeSetup,
  closeTexts,
  useFileDrop,
  type DropUse,
} from '../lib/fileDrop';
import { useGame } from '../lib/store';
import { UVTT_ACCEPT } from '../lib/tableFiles';
import { t, type TextKey } from '../i18n';
import { Icon, type IconName } from './Icon';
import { mapCenter, pageToMap } from './MapView';
import { SceneSetup } from './SceneSetup';
import { IMAGE_ACCEPT, Modal } from './ui';

/** Samt Entpacker erst laden, wenn jemand Texte einliest. */
const TextImportDialog = lazy(() => import('./TextImportDialog'));

const currentScene = () => {
  const s = useGame.getState();
  return s.viewSceneId ? s.scenes[s.viewSceneId] : undefined;
};

/** Zieht jemand gerade Dateien ins Fenster? Fängt sie ab, sonst öffnete der Browser das Bild. */
function useFileDrag(): boolean {
  const [over, setOver] = useState(false);
  useEffect(() => {
    // Ein Bild aus der Seite selbst meldet sich auch als „Files“.
    let ownDrag = false;
    const isFiles = (e: DragEvent) => !ownDrag && !!e.dataTransfer?.types.includes('Files');
    const isBlocked = () =>
      !!document.querySelector('[aria-modal="true"]') || !!useFileDrop.getState().progress;
    const onStart = () => {
      ownDrag = true;
    };
    const onEnd = () => {
      ownDrag = false;
    };
    const onOver = (e: DragEvent) => {
      if (!isFiles(e)) return;
      e.preventDefault();
      const blocked = isBlocked();
      e.dataTransfer!.dropEffect = blocked ? 'none' : 'copy';
      setOver(!blocked);
    };
    // Ohne Ziel hat der Zeiger das Fenster verlassen.
    const onLeave = (e: DragEvent) => {
      if (!e.relatedTarget) setOver(false);
    };
    const onDrop = (e: DragEvent) => {
      if (!isFiles(e)) return;
      e.preventDefault();
      setOver(false);
      if (isBlocked()) return;
      const onMap = e.target instanceof Element && !!e.target.closest('.map-canvas');
      const at = onMap ? pageToMap(e.clientX, e.clientY) : mapCenter();
      void acceptFiles([...e.dataTransfer!.files], { sceneId: currentScene()?.id ?? null, at });
    };
    const listeners = {
      dragstart: onStart,
      dragend: onEnd,
      dragenter: onOver,
      dragover: onOver,
      dragleave: onLeave,
      drop: onDrop,
    };
    const all = Object.entries(listeners) as [keyof typeof listeners, (e: DragEvent) => void][];
    for (const [type, fn] of all) window.addEventListener(type, fn);
    // Verschwindet das gezogene Bild, bleibt „dragend“ aus; beim Ziehen selbst ruht der Zeiger.
    window.addEventListener('pointermove', onEnd);
    return () => {
      window.removeEventListener('pointermove', onEnd);
      for (const [type, fn] of all) window.removeEventListener(type, fn);
    };
  }, []);
  return over;
}

const USES: { use: DropUse; label: TextKey; hint: TextKey; icon: IconName }[] = [
  { use: 'scene', label: 'dropAsScene', hint: 'dropAsSceneHint', icon: 'map' },
  { use: 'token', label: 'dropAsToken', hint: 'dropAsTokenHint', icon: 'people' },
  { use: 'prop', label: 'dropAsProp', hint: 'dropAsPropHint', icon: 'chest' },
  { use: 'handout', label: 'dropAsHandout', hint: 'dropAsHandoutHint', icon: 'envelope' },
];

/** Bild auf eine offene Szene gezogen: Was soll daraus werden? */
function DropChoice({ files, sceneId }: { files: File[]; sceneId: string }) {
  const [hidden, setHidden] = useState(true);
  const scene = useGame((s) => s.scenes[sceneId]);
  const choose = (use: DropUse) => void applyDrop(use, hidden);
  return (
    <Modal title={t('dropTitle')} onClose={cancelDrop}>
      <div className="stack" data-testid="drop-choice">
        <p className="muted small drop-names">{files.map((f) => f.name).join(', ')}</p>
        <div className="drop-uses">
          {scene && !scene.mapAssetId && files.length === 1 && (
            <button type="button" className="secondary" onClick={() => choose('map')}>
              <Icon name="map" size={22} />
              <strong>{t(scene.zones ? 'sceneBackdrop' : 'dropAsMap')}</strong>
              <span className="muted small">
                {t(scene.zones ? 'sceneBackdropHint' : 'dropAsMapHint', { name: scene.name })}
              </span>
            </button>
          )}
          {USES.filter(({ use }) => use !== 'prop' || !scene?.zones).map(
            ({ use, label, hint, icon }) => (
              <button key={use} type="button" className="secondary" onClick={() => choose(use)}>
                <Icon name={icon} size={22} />
                <strong>{t(label)}</strong>
                <span className="muted small">{t(hint)}</span>
              </button>
            ),
          )}
        </div>
        <label className="check">
          <input type="checkbox" checked={hidden} onChange={(e) => setHidden(e.target.checked)} />
          {t('dropHidden')}
        </label>
      </div>
    </Modal>
  );
}

/** Dateien auf den Tisch ziehen (nur SL): Hinweis, Rückfrage, Fortschritt und Einrichten der Szenen. */
export function FileDrop() {
  const over = useFileDrag();
  const { asking, progress, failed, setup, texts } = useFileDrop();
  // Vom Tisch gegangen: keine alten Fragen beim nächsten Abenteuer.
  useEffect(
    () => () => {
      cancelDrop();
      clearFailed();
      closeSetup();
      closeTexts();
    },
    [],
  );
  return (
    <>
      {over && (
        <div className="file-drop-hint" data-testid="file-drop-hint" aria-hidden="true">
          <Icon name="map" size={40} />
          <strong>{t('fileDropHint')}</strong>
          <span>{t('fileDropHintMore')}</span>
        </div>
      )}
      <div className={progress ? 'comp-drop-done' : 'sr-only'} role="status">
        {progress && t('fileDropProgress', { n: progress.done + 1, total: progress.total })}
      </div>
      {asking && <DropChoice files={asking.files} sceneId={asking.sceneId} />}
      {!asking && !progress && failed.length > 0 && (
        <Modal title={t('fileDropFailed')} onClose={clearFailed}>
          <ul className="drop-failed" role="alert">
            {failed.map((f, i) => (
              <li key={i}>
                <strong>{f.name}</strong>: {f.reason}
              </li>
            ))}
          </ul>
        </Modal>
      )}
      {!asking && !progress && failed.length === 0 && setup.length > 0 && (
        <SceneSetup key={setup.join()} sceneIds={setup} onClose={closeSetup} />
      )}
      {!asking && !progress && failed.length === 0 && setup.length === 0 && texts.length > 0 && (
        <Suspense fallback={null}>
          <TextImportDialog files={texts} onClose={closeTexts} />
        </Suspense>
      )}
    </>
  );
}

/** Dasselbe ohne Ziehen (Handy): Kartendateien auswählen, jede wird eine Szene. */
export function MapFilesButton() {
  const input = useRef<HTMLInputElement>(null);
  const busy = useFileDrop((s) => s.progress !== null);
  return (
    <>
      <button
        type="button"
        className="secondary"
        disabled={busy}
        title={t('mapFilesHint')}
        onClick={() => input.current?.click()}
      >
        🗺️ {busy ? t('loading') : t('mapFiles')}
      </button>
      <input
        ref={input}
        type="file"
        accept={`${IMAGE_ACCEPT},${UVTT_ACCEPT}`}
        multiple
        hidden
        data-testid="map-files"
        onChange={(e) => {
          // Kopie: Beim Leeren des Felds verschwindet die Liste.
          const files = [...(e.target.files ?? [])];
          e.target.value = '';
          void acceptFiles(files, { sceneId: null, at: null });
        }}
      />
    </>
  );
}
