import { TABLE_HIDES, TABLE_TURNS, type Scene, type TableHide, type TableSpot } from '@vtt/shared';
import { send } from '../../lib/socket';
import { useGame } from '../../lib/store';
import { cellsToShow, clampCells } from '../../lib/tableScreen';
import { t, type TextKey } from '../../i18n';
import { Icon } from '../Icon';
import { frameOf } from './TableFrameLayer';

const ZOOM_STEP = 1.25;
const HIDE_LABELS: Record<TableHide, TextKey> = {
  none: 'tableHideNone',
  players: 'tableHidePlayers',
  all: 'tableHideAll',
};

/** Sichtbarer Kartenausschnitt der SL in Kartenpixeln. */
export interface MapArea {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** SL: Ausschnitt, Drehung und weggelassene Figuren des Tisch-Bildschirms. */
export function TableScreenTools({ scene, area }: { scene: Scene; area: () => MapArea | null }) {
  const view = useGame((s) => s.tableView);
  const frames = useGame((s) => s.tableFrames);
  const connected = frames.some((f) => f.sceneId === scene.id);
  const frame = frameOf(scene, view, frames);
  const spot = view.spots[scene.id];
  const put = (next: TableSpot | null) =>
    send({ type: 'screen.spot', sceneId: scene.id, spot: next });
  const zoom = (factor: number) => {
    const at = spot ?? { x: scene.mapWidth / 2, y: scene.mapHeight / 2 };
    const cells = clampCells((spot?.cells ?? frame.w / scene.gridSize) * factor);
    put({ x: at.x, y: at.y, cells });
  };
  const showMine = () => {
    const mine = area();
    if (!mine) return;
    const cells = cellsToShow(mine, scene.gridSize, view.turn, frame);
    put({ x: Math.round(mine.x), y: Math.round(mine.y), cells });
  };
  const turn = () => {
    const next = TABLE_TURNS[(TABLE_TURNS.indexOf(view.turn) + 1) % TABLE_TURNS.length]!;
    send({ type: 'screen.set', turn: next });
  };
  return (
    <>
      <p className="flyout-note">{t(connected ? 'tableToolHint' : 'tableToolMissing')}</p>
      <div className="flyout-row">
        <button type="button" className="secondary" onClick={showMine}>
          <Icon name="focus" /> {t('tableMyView')}
        </button>
        <button type="button" className="secondary" disabled={!spot} onClick={() => put(null)}>
          <Icon name="map" /> {t(frame.real ? 'tableCenter' : 'tableWhole')}
        </button>
      </div>
      <div className="flyout-row">
        <button type="button" className="secondary" onClick={turn}>
          <Icon name="redo" /> {t('tableTurn', { n: view.turn })}
        </button>
        {!frame.real && (
          <>
            <button
              type="button"
              className="secondary"
              aria-label={t('tableZoomOut')}
              title={t('tableZoomOut')}
              onClick={() => zoom(ZOOM_STEP)}
            >
              −
            </button>
            <button
              type="button"
              className="secondary"
              aria-label={t('tableZoomIn')}
              title={t('tableZoomIn')}
              onClick={() => zoom(1 / ZOOM_STEP)}
            >
              +
            </button>
          </>
        )}
      </div>
      {frame.real && <p className="flyout-note">{t('tableRealNote')}</p>}
      <label className="flyout-check">
        {t('tableHide')}
        <select
          value={view.hide}
          onChange={(e) => send({ type: 'screen.set', hide: e.target.value as TableHide })}
        >
          {TABLE_HIDES.map((h) => (
            <option key={h} value={h}>
              {t(HIDE_LABELS[h])}
            </option>
          ))}
        </select>
      </label>
    </>
  );
}
