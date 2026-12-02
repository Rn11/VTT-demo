import type { Scene } from '@vtt/shared';
import { send } from '../../lib/socket';
import { useState } from 'react';
import { isBrushTool, useGame, type MapTool } from '../../lib/store';
import { t, type TextKey } from '../../i18n';
import { confirmDelete } from '../ui';

const FOG_TOOLS: { tool: MapTool; label: TextKey }[] = [
  { tool: 'fog-reveal-rect', label: 'fogRevealRect' },
  { tool: 'fog-hide-rect', label: 'fogHideRect' },
  { tool: 'fog-reveal-poly', label: 'fogRevealPoly' },
  { tool: 'fog-hide-poly', label: 'fogHidePoly' },
  { tool: 'fog-reveal-brush', label: 'fogRevealBrush' },
  { tool: 'fog-hide-brush', label: 'fogHideBrush' },
];

/** Pinseldurchmesser in Feldern. */
const BRUSH_SIZES = [1, 2, 4, 8];

function BrushSize() {
  const size = useGame((s) => s.fogBrush);
  const setSize = useGame((s) => s.setFogBrush);
  return (
    <label className="map-toolbar-check">
      {t('fogBrushSize')}{' '}
      <select value={size} onChange={(e) => setSize(Number(e.target.value))}>
        {BRUSH_SIZES.map((n) => (
          <option key={n} value={n}>
            {n}
          </option>
        ))}
      </select>
    </label>
  );
}

const DRAW_TOOLS: { tool: MapTool; label: TextKey }[] = [
  { tool: 'draw-free', label: 'drawFree' },
  { tool: 'draw-line', label: 'drawLine' },
  { tool: 'draw-rect', label: 'drawRect' },
  { tool: 'draw-circle', label: 'drawCircle' },
  { tool: 'draw-cone', label: 'drawCone' },
  { tool: 'draw-burst', label: 'drawBurst' },
  { tool: 'draw-text', label: 'drawText' },
  { tool: 'draw-erase', label: 'drawErase' },
];

const WIDTHS = [2, 4, 8, 14];

interface ToolProps {
  scene: Scene;
  tool: MapTool;
  toggle: (next: MapTool) => void;
}

function ToolButton({
  tool,
  current,
  label,
  toggle,
  title,
}: {
  tool: MapTool;
  current: MapTool;
  label: TextKey;
  toggle: (next: MapTool) => void;
  title?: string;
}) {
  return (
    <button
      type="button"
      className={current === tool ? '' : 'secondary'}
      aria-pressed={current === tool}
      title={title}
      onClick={() => toggle(tool)}
    >
      {t(label)}
    </button>
  );
}

/** Werkzeugleiste über der Karte (Lineal und Zeichnen für alle, Nebel nur Spielleitung). */
export function MapToolbar({ scene, isGm }: { scene: Scene; isGm: boolean }) {
  const tool = useGame((s) => s.mapTool);
  const setTool = useGame((s) => s.setMapTool);
  const toggle = (next: MapTool) => setTool(tool === next ? 'pan' : next);
  const [drawOpen, setDrawOpen] = useState(false);
  const openDraw = () => {
    if (drawOpen && tool.startsWith('draw-')) setTool('pan');
    setDrawOpen(!drawOpen);
  };

  return (
    <div className="map-toolbar" role="toolbar" aria-label={t('mapTools')}>
      <ToolButton tool="ruler" current={tool} label="ruler" toggle={toggle} />
      {tool === 'ruler' && <ShareRuler />}
      <button
        type="button"
        className={drawOpen ? '' : 'secondary'}
        aria-expanded={drawOpen}
        onClick={openDraw}
      >
        {t('draw')}
      </button>
      {isGm && <FogTools scene={scene} tool={tool} toggle={toggle} />}
      {isGm && <WallTools scene={scene} tool={tool} toggle={toggle} />}
      {drawOpen && <DrawTools scene={scene} tool={tool} toggle={toggle} isGm={isGm} />}
    </div>
  );
}

function WallTools({ scene, tool, toggle }: ToolProps) {
  const count = scene.walls.length;
  const lastDoor = scene.doors.at(-1);
  const clear = () => {
    if (confirmDelete(t('wallClearTarget')))
      send({ type: 'walls.update', sceneId: scene.id, clear: true });
  };
  return (
    <>
      <ToolButton
        tool="wall"
        current={tool}
        label="wallDraw"
        toggle={toggle}
        title={t('wallsTitle')}
      />
      <ToolButton
        tool="door"
        current={tool}
        label="doorDraw"
        toggle={toggle}
        title={t('doorTitle')}
      />
      {tool === 'door' && lastDoor && (
        <button
          type="button"
          className="secondary"
          onClick={() => send({ type: 'walls.update', sceneId: scene.id, removeDoor: lastDoor.id })}
        >
          {t('doorUndo')}
        </button>
      )}
      {tool === 'wall' && count > 0 && (
        <>
          <button
            type="button"
            className="secondary"
            onClick={() => send({ type: 'walls.update', sceneId: scene.id, undo: 1 })}
          >
            {t('wallUndo')}
          </button>
          <button type="button" className="secondary" onClick={clear}>
            {t('wallClear')}
          </button>
        </>
      )}
    </>
  );
}

function ShareRuler() {
  const share = useGame((s) => s.shareRuler);
  const setShare = useGame((s) => s.setShareRuler);
  return (
    <label className="map-toolbar-check">
      <input type="checkbox" checked={share} onChange={(e) => setShare(e.target.checked)} />
      {t('rulerShare')}
    </label>
  );
}

function DrawTools({ scene, tool, toggle, isGm }: ToolProps & { isGm: boolean }) {
  const style = useGame((s) => s.drawStyle);
  const setStyle = useGame((s) => s.setDrawStyle);
  const clearAll = () => {
    if (confirmDelete(t('drawClearTarget'))) send({ type: 'drawing.clear', sceneId: scene.id });
  };
  return (
    <div className="map-toolbar-row" role="group" aria-label={t('draw')}>
      {DRAW_TOOLS.map((x) => (
        <ToolButton key={x.tool} tool={x.tool} current={tool} label={x.label} toggle={toggle} />
      ))}
      <label className="map-toolbar-check">
        {t('drawColor')}
        <input
          type="color"
          value={style.color}
          onChange={(e) => setStyle({ color: e.target.value })}
        />
      </label>
      <label className="map-toolbar-check">
        {t('drawWidth')}
        <select value={style.width} onChange={(e) => setStyle({ width: Number(e.target.value) })}>
          {WIDTHS.map((w) => (
            <option key={w} value={w}>
              {w}
            </option>
          ))}
        </select>
      </label>
      {isGm && (
        <>
          <label className="map-toolbar-check">
            <input
              type="checkbox"
              checked={style.gmOnly}
              onChange={(e) => setStyle({ gmOnly: e.target.checked })}
            />
            {t('drawGmOnly')}
          </label>
          <button type="button" className="secondary" onClick={clearAll}>
            {t('drawClear')}
          </button>
        </>
      )}
    </div>
  );
}

/** Schmale Bildschirme: Werkzeuggruppen starten eingeklappt, damit die Karte frei bleibt. */
const NARROW = '(max-width: 700px)';
const startOpen = () => typeof matchMedia !== 'function' || !matchMedia(NARROW).matches;

function FogTools({ scene, tool, toggle }: ToolProps) {
  const fog = scene.fog;
  const [open, setOpen] = useState(startOpen);
  const setTool = useGame((s) => s.setMapTool);
  const flip = () => {
    if (open && tool.startsWith('fog-')) setTool('pan');
    setOpen(!open);
  };
  return (
    <>
      <label className="map-toolbar-check">
        <input
          type="checkbox"
          checked={fog.enabled}
          onChange={(e) =>
            send({ type: 'fog.update', sceneId: scene.id, enabled: e.target.checked })
          }
        />
        {t('fogEnabled')}
      </label>
      {fog.enabled && (
        <button
          type="button"
          className={open ? '' : 'secondary'}
          aria-expanded={open}
          title={t('fogToolsHint')}
          onClick={flip}
        >
          {t('fogTools')} {open ? '▴' : '▾'}
        </button>
      )}
      {fog.enabled && open && (
        <>
          {FOG_TOOLS.map((x) => (
            <ToolButton key={x.tool} tool={x.tool} current={tool} label={x.label} toggle={toggle} />
          ))}
          {isBrushTool(tool) && <BrushSize />}
          <button
            type="button"
            className="secondary"
            disabled={fog.shapes.length === 0}
            onClick={() => send({ type: 'fog.update', sceneId: scene.id, undo: true })}
          >
            {t('fogUndo')}
          </button>
          <button
            type="button"
            className="secondary"
            onClick={() => send({ type: 'fog.update', sceneId: scene.id, reset: 'reveal' })}
          >
            {t('fogRevealAll')}
          </button>
          <button
            type="button"
            className="secondary"
            onClick={() => send({ type: 'fog.update', sceneId: scene.id, reset: 'hide' })}
          >
            {t('fogHideAll')}
          </button>
        </>
      )}
    </>
  );
}
