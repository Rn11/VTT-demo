import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { GRID_SIZE_MAX, GRID_SIZE_MIN, type Scene, type Wall } from '@vtt/shared';
import { pickProposal } from '../lib/mapScan/proposal';
import {
  proposalsFor,
  removeProposals,
  scanImageUrl,
  scanMap,
  useMapScan,
} from '../lib/mapScan/tool';
import type { Segment } from '../lib/mapScan/walls';
import { send } from '../lib/socket';
import { useGame } from '../lib/store';
import { t } from '../i18n';
import { MapScan } from './map/MapScan';
import { NumField } from './NumField';
import { SceneSky } from './SceneSky';
import { Modal } from './ui';

/** Linien in der Vorschau: Anteil der Kartenbreite. */
const LINE = 1 / 500;
/** So nah (Anteil der Kartenbreite) trifft ein Klick einen Wandvorschlag. */
const PICK = 1 / 50;

const pathOf = (list: readonly Wall[]): string =>
  list.map(([x1, y1, x2, y2]) => `M${x1} ${y1}L${x2} ${y2}`).join('');

/** Kartenbild mit Raster, Wänden, Vorschlag, Nebel und Dunkelheit; Klick löscht falsche Vorschläge. */
function Preview({ scene, proposals }: { scene: Scene; proposals: Segment[] }) {
  const svg = useRef<SVGSVGElement>(null);
  const { mapWidth: w, mapHeight: h, gridSize: g } = scene;
  if (!scene.mapAssetId) return null;
  const pick = (e: MouseEvent) => {
    const matrix = svg.current?.getScreenCTM();
    if (!matrix) return;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(matrix.inverse());
    removeProposals(pickProposal(proposals, p, w * PICK, g));
  };
  const line = w * LINE;
  return (
    <svg
      ref={svg}
      className="setup-preview"
      viewBox={`0 0 ${w} ${h}`}
      role="img"
      aria-label={t('setupPreview')}
      onClick={pick}
    >
      <image
        href={scanImageUrl({ ...scene, mapAssetId: scene.mapAssetId })}
        width={w}
        height={h}
        preserveAspectRatio="none"
      />
      {scene.gridVisible && scene.gridType === 'square' && (
        <>
          <pattern
            id="setup-grid"
            patternUnits="userSpaceOnUse"
            x={scene.gridOffsetX}
            y={scene.gridOffsetY}
            width={g}
            height={g}
          >
            <path d={`M${g} 0H0V${g}`} className="setup-grid" strokeWidth={line} />
          </pattern>
          <rect width={w} height={h} fill="url(#setup-grid)" data-testid="setup-grid" />
        </>
      )}
      <rect width={w} height={h} className="setup-dark" opacity={scene.darkness * 0.6} />
      {scene.fog?.enabled && <rect width={w} height={h} className="setup-fog" />}
      <path d={pathOf(scene.walls)} className="setup-wall" strokeWidth={line * 1.6} />
      <path d={pathOf(proposals)} className="setup-proposal" strokeWidth={line * 1.6} />
    </svg>
  );
}

function GridFields({ scene, rescan }: { scene: Scene; rescan: boolean }) {
  const update = (gridSize: number, fromEdge: boolean) => {
    send({
      type: 'scene.update',
      id: scene.id,
      gridSize,
      // Feldzahl über die ganze Karte: Das Raster beginnt am Rand.
      ...(fromEdge && { gridOffsetX: 0, gridOffsetY: 0 }),
    });
    // Wände werden in Feldern gemessen: mit der neuen Größe noch einmal suchen.
    if (rescan) void scanMap({ ...scene, gridSize }, { gridSize, sensitivity: null });
  };
  const across = Math.round((scene.mapWidth / scene.gridSize) * 10) / 10;
  return (
    <>
      <div className="setup-pair">
        <label>
          {t('gridSize')}
          <NumField
            value={scene.gridSize}
            min={GRID_SIZE_MIN}
            max={GRID_SIZE_MAX}
            decimal
            onCommit={(v) => v !== null && v !== scene.gridSize && update(v, false)}
          />
        </label>
        <label>
          {t('setupAcross')}
          <NumField
            value={across}
            min={scene.mapWidth / GRID_SIZE_MAX}
            max={scene.mapWidth / GRID_SIZE_MIN}
            decimal
            onCommit={(v) => {
              // Unverändertes Feld verlassen: gerundete Anzeige nicht zurückschreiben.
              if (v === null || v === across) return;
              const size = Math.round((scene.mapWidth / v) * 100) / 100;
              update(Math.min(GRID_SIZE_MAX, Math.max(GRID_SIZE_MIN, size)), true);
            }}
          />
        </label>
      </div>
      <label className="check">
        <input
          type="checkbox"
          checked={scene.gridVisible}
          onChange={(e) =>
            send({ type: 'scene.update', id: scene.id, gridVisible: e.target.checked })
          }
        />
        {t('grid')}
      </label>
    </>
  );
}

function SetupBody({ scene }: { scene: Scene }) {
  const scan = useMapScan();
  // Wände aus der Datei oder von früher: nicht noch einmal suchen.
  const [hadWalls] = useState(scene.walls.length > 0);
  const [adopted, setAdopted] = useState(false);
  const proposals = hadWalls || adopted ? [] : proposalsFor(scan, scene);
  // Der Knopf „Wände übernehmen“ verschwindet mit dem Fokus: im Fenster bleiben.
  const taken = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (adopted) taken.current?.focus();
  }, [adopted]);
  const name = useRef<HTMLInputElement>(null);
  const rename = () => {
    const next = name.current?.value.trim();
    if (next && next !== scene.name) send({ type: 'scene.update', id: scene.id, name: next });
  };
  return (
    <div className="setup-grid-layout">
      <Preview scene={scene} proposals={proposals} />
      <div className="stack">
        <label>
          {t('sceneName')}
          <input ref={name} defaultValue={scene.name} maxLength={120} onBlur={rename} />
        </label>
        <h3>{t('setupGrid')}</h3>
        <GridFields scene={scene} rescan={!hadWalls && !adopted} />
        <h3>{t('setupWalls')}</h3>
        {hadWalls || adopted ? (
          <p ref={taken} className="muted small" role="status" tabIndex={-1}>
            {t('setupHasWalls', { walls: scene.walls.length, doors: scene.doors.length })}
          </p>
        ) : (
          <div className="stack" data-testid="setup-scan">
            <MapScan scene={scene} onAdopted={() => setAdopted(true)} />
          </div>
        )}
        <h3>{t('setupSight')}</h3>
        <label className="check">
          <input
            type="checkbox"
            checked={scene.fog?.enabled ?? false}
            onChange={(e) =>
              send({ type: 'fog.update', sceneId: scene.id, enabled: e.target.checked })
            }
          />
          {t('setupFog')}
        </label>
        <SceneSky scene={scene} />
      </div>
    </div>
  );
}

/**
 * Neue Karte einrichten: Raster, Wandvorschlag, Nebel und Dunkelheit an einer Stelle. Alles wirkt
 * sofort (und lässt sich zurücknehmen); mehrere Szenen kommen der Reihe nach.
 */
export function SceneSetup({ sceneIds, onClose }: { sceneIds: string[]; onClose: () => void }) {
  const [index, setIndex] = useState(0);
  const id = sceneIds[index];
  const scene = useGame((s) => (id ? s.scenes[id] : undefined));
  const hidden = useGame((s) => s.adventure?.activeSceneId !== id);
  const close = () => {
    // Esc und Klick daneben schließen vor dem Verlassen des Felds: Eingaben erst übernehmen.
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    onClose();
  };
  const go = (to: number) => {
    const next = sceneIds[to];
    if (!next) return close();
    setIndex(to);
    useGame.getState().setViewScene(next);
  };
  const many = sceneIds.length > 1;
  const title = many ? `${t('sceneSetup')} (${index + 1}/${sceneIds.length})` : t('sceneSetup');
  return (
    <Modal title={title} onClose={close}>
      <div className="stack" data-testid="scene-setup">
        {scene ? <SetupBody key={scene.id} scene={scene} /> : <p>{t('loading')}</p>}
        <div className="row end modal-foot">
          {scene && hidden && <span className="muted small grow">{t('setupHidden')}</span>}
          {index > 0 && (
            <button type="button" className="secondary" onClick={() => go(index - 1)}>
              {t('setupPrev')}
            </button>
          )}
          <button type="button" onClick={() => go(index + 1)}>
            {t(index + 1 < sceneIds.length ? 'setupNext' : 'setupDone')}
          </button>
        </div>
      </div>
    </Modal>
  );
}
