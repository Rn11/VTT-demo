import { MAX_WALLS, type Scene } from '@vtt/shared';
import { useEffect, useRef, useState } from 'react';
import { t } from '../../i18n';
import {
  chosenGrid,
  proposalsFor,
  restoreProposals,
  scanMap,
  stopScan,
  useMapScan,
} from '../../lib/mapScan/tool';
import { send } from '../../lib/socket';
import { useGame } from '../../lib/store';
import { Icon } from '../Icon';

/** So lange ruht der Regler, bevor neu gesucht wird (ms). */
const SLIDER_REST_MS = 200;
const PHONE = '(max-width: 700px)';

/** Optionen des Werkzeugs „Aus dem Bild vorschlagen“: Raster und Wände prüfen und übernehmen. */
export function MapScan({ scene, onAdopted }: { scene: Scene; onAdopted?: () => void }) {
  const scan = useMapScan();
  // Am Handy zugeklappt: Sonst liegt das Feld über der ganzen Karte.
  const [wide] = useState(() => !window.matchMedia(PHONE).matches);
  const setTool = useGame((s) => s.setMapTool);
  // Aktuelle Szene für verzögerte Aufrufe, ohne bei jeder Änderung neu zu suchen.
  const latest = useRef(scene);
  latest.current = scene;
  useEffect(() => {
    if (latest.current.mapAssetId) void scanMap(latest.current);
  }, [scene.id, scene.mapAssetId, scene.gridType]);
  useEffect(() => stopScan, []);

  if (!scene.mapAssetId) return <p className="flyout-note">{t('mapScanNoMap')}</p>;
  const open = proposalsFor(scan, scene);
  const busy = scan.status === 'busy';
  const tooMany = open.length + scene.walls.length > MAX_WALLS;
  const adopt = () => {
    send({ type: 'walls.update', sceneId: scene.id, addWalls: open });
    // Zurück zum Wandwerkzeug: Dort stehen die übernommenen Wände golden.
    if (onAdopted) onAdopted();
    else setTool('wall');
  };
  return (
    <>
      {scan.status === 'failed' && (
        <p className="flyout-note" role="alert">
          {t('mapScanFailed')}
        </p>
      )}
      <details className="map-scan-options" open={wide}>
        <summary>{t('mapScanOptions')}</summary>
        <p className="flyout-note">{t('mapScanNote')}</p>
        {scene.gridType === 'square' && <GridFound scene={scene} />}
        <Sensitivity key={scene.id} scene={scene} />
        <label className="flyout-check">
          <input
            type="checkbox"
            checked={scan.options.thin}
            onChange={(e) => void scanMap(scene, { thin: e.target.checked, sensitivity: null })}
          />
          {t('mapScanThin')}
        </label>
        <label className="flyout-check">
          <input
            type="checkbox"
            checked={scan.options.light}
            onChange={(e) => void scanMap(scene, { light: e.target.checked, sensitivity: null })}
          />
          {t('mapScanLight')}
        </label>
      </details>
      <p className="flyout-note" role="status">
        {busy ? t('mapScanBusy') : t('mapScanCount', { n: String(open.length) })}
        {!busy && tooMany && ` ${t('mapScanTooMany', { max: String(MAX_WALLS) })}`}
      </p>
      {scan.removed.length > 0 && (
        <button type="button" className="secondary" onClick={restoreProposals}>
          <Icon name="undo" /> {t('mapScanRestore')}
        </button>
      )}
      <button type="button" disabled={busy || tooMany || open.length === 0} onClick={adopt}>
        <Icon name="wall" /> {t('mapScanAdopt')}
      </button>
    </>
  );
}

function GridFound({ scene }: { scene: Scene }) {
  const scan = useMapScan();
  // Von Hand gewählte Größe: Der beste Fund bleibt als Angebot stehen.
  const grid = chosenGrid(scan) ?? scan.grids[0];
  if (!grid) return scan.status === 'ready' && <p className="flyout-note">{t('mapScanNoGrid')}</p>;
  const same =
    grid.gridSize === scene.gridSize &&
    grid.gridOffsetX === scene.gridOffsetX &&
    grid.gridOffsetY === scene.gridOffsetY;
  return (
    <>
      <label className="flyout-check">
        {t('mapScanGrid')}
        <select
          value={grid.gridSize}
          onChange={(e) => void scanMap(scene, { gridSize: Number(e.target.value) })}
        >
          {scan.grids.map((g) => (
            <option key={g.gridSize} value={g.gridSize}>
              {t('mapScanPixels', { n: String(g.gridSize) })}
            </option>
          ))}
        </select>
      </label>
      <button
        type="button"
        className="secondary"
        disabled={same}
        onClick={() => send({ type: 'scene.update', id: scene.id, ...grid, gridVisible: true })}
      >
        {t(same ? 'mapScanGridSame' : 'mapScanGridAdopt')}
      </button>
    </>
  );
}

function Sensitivity({ scene }: { scene: Scene }) {
  const used = useMapScan((s) => s.sensitivity);
  const [value, setValue] = useState(used);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => setValue(used), [used]);
  useEffect(() => () => clearTimeout(timer.current), []);
  const change = (next: number) => {
    setValue(next);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void scanMap(scene, { sensitivity: next }), SLIDER_REST_MS);
  };
  return (
    <label className="flyout-check">
      {t('mapScanSensitivity')}
      <input
        type="range"
        min={0}
        max={100}
        step={5}
        value={value}
        onChange={(e) => change(Number(e.target.value))}
      />
    </label>
  );
}
