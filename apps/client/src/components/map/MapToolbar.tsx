import type { Scene } from '@vtt/shared';
import { useEffect, useState, type ReactNode } from 'react';
import { send } from '../../lib/socket';
import { isBrushTool, useGame, type MapTool } from '../../lib/store';
import { useAllowed, useSpectator } from '../../lib/rights';
import { ownTokens } from '../../lib/ownTokens';
import { t, type TextKey } from '../../i18n';
import { confirmDelete } from '../ui';
import { Icon, type IconName } from '../Icon';
import { RegionForm } from './RegionForm';
import { useSlimLinking } from '../../lib/levers';
import { DoorTools } from './DoorTools';
import { WallTopTools } from './WallHeight';
import { GridAlign } from './GridAlign';
import { MapScan } from './MapScan';
import { PropTools } from './PropTools';
import { LightTools } from './LightTools';
import { TravelTools } from './TravelTools';
import { TableScreenTools, type MapArea } from './TableScreenTools';

interface ToolDef {
  tool: MapTool;
  label: TextKey;
  icon: IconName;
}

const FOG_REVEAL: ToolDef[] = [
  { tool: 'fog-reveal-rect', label: 'fogRevealRect', icon: 'rect' },
  { tool: 'fog-reveal-poly', label: 'fogRevealPoly', icon: 'poly' },
  { tool: 'fog-reveal-brush', label: 'fogRevealBrush', icon: 'brush' },
  { tool: 'fog-reveal-cell', label: 'fogRevealCell', icon: 'hex' },
];
const FOG_HIDE: ToolDef[] = [
  { tool: 'fog-hide-rect', label: 'fogHideRect', icon: 'rect' },
  { tool: 'fog-hide-poly', label: 'fogHidePoly', icon: 'poly' },
  { tool: 'fog-hide-brush', label: 'fogHideBrush', icon: 'brush' },
  { tool: 'fog-hide-cell', label: 'fogHideCell', icon: 'hex' },
];

const REGION_TOOLS: ToolDef[] = [
  { tool: 'region-rect', label: 'regionRect', icon: 'rect' },
  { tool: 'region-poly', label: 'regionPoly', icon: 'poly' },
];

const TRAVEL_TOOLS: ToolDef[] = [
  { tool: 'travel-go', label: 'travelTarget', icon: 'map' },
  { tool: 'travel-terrain', label: 'travelPaint', icon: 'brush' },
];

const DRAW_TOOLS: ToolDef[] = [
  { tool: 'draw-free', label: 'drawFree', icon: 'freehand' },
  { tool: 'draw-line', label: 'drawLine', icon: 'line' },
  { tool: 'draw-rect', label: 'drawRect', icon: 'rect' },
  { tool: 'draw-circle', label: 'drawCircle', icon: 'circle' },
  { tool: 'draw-cone', label: 'drawCone', icon: 'cone' },
  { tool: 'draw-burst', label: 'drawBurst', icon: 'burst' },
  { tool: 'draw-darkness', label: 'drawDarkness', icon: 'darkness' },
  { tool: 'draw-text', label: 'drawText', icon: 'text' },
  { tool: 'draw-erase', label: 'drawErase', icon: 'eraser' },
];

/** Pinseldurchmesser in Feldern. */
const BRUSH_SIZES = [1, 2, 4, 8];
const WIDTHS = [2, 4, 8, 14];

/** Aufklappbare Gruppen der Leiste; Lineal/Wand/Tür zeigen ihre Optionen, solange sie aktiv sind. */
type Group = 'draw' | 'fog' | 'region' | 'travel' | null;

interface ToolProps {
  scene: Scene;
  tool: MapTool;
  toggle: (next: MapTool) => void;
}

/** Quadratischer Knopf der senkrechten Leiste: nur Symbol, Name als Tooltip und für Screenreader. */
function RailButton({
  icon,
  label,
  active,
  expanded,
  onClick,
}: {
  icon: IconName;
  label: string;
  active: boolean;
  expanded?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className={`rail-btn${active ? ' active' : ''}`}
      aria-label={label}
      title={label}
      aria-pressed={expanded === undefined ? active : undefined}
      aria-expanded={expanded}
      onClick={onClick}
    >
      <Icon name={icon} size={20} />
    </button>
  );
}

/** Werkzeugknopf im Ausklappfeld: Symbol, wahlweise mit kurzem Text. */
function ToolButton({
  def,
  current,
  toggle,
  showText = true,
}: {
  def: ToolDef;
  current: MapTool;
  toggle: (next: MapTool) => void;
  showText?: boolean;
}) {
  const on = current === def.tool;
  return (
    <button
      type="button"
      className={`flyout-tool${on ? ' active' : ''}`}
      aria-pressed={on}
      aria-label={showText ? undefined : t(def.label)}
      title={t(def.label)}
      onClick={() => toggle(def.tool)}
    >
      <Icon name={def.icon} size={18} />
      {showText && <span>{t(def.label)}</span>}
    </button>
  );
}

function Flyout({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="map-flyout" role="group" aria-label={label}>
      <div className="flyout-title">{label}</div>
      {children}
    </div>
  );
}

/**
 * Kartenwerkzeuge als senkrechte Symbolleiste unten links (Lineal, Zeigestock und Zeichnen für alle,
 * Nebel, Wände und Türen nur Spielleitung). Optionen öffnen sich als Feld rechts daneben.
 */
export function MapToolbar({
  scene,
  isGm,
  onShareView,
  onAddProp,
  onOwnToken,
  viewArea,
}: {
  scene: Scene;
  isGm: boolean;
  /** SL: Ansicht aller auf den eigenen Ausschnitt ziehen. */
  onShareView: () => void;
  /** SL: Bild als Objekt in die Mitte des Ausschnitts legen. */
  onAddProp: (assetId: string) => void;
  /** Spieler: Karte auf die eigene Figur schieben. */
  onOwnToken: () => void;
  /** Sichtbarer Kartenausschnitt (Tisch-Bildschirm). */
  viewArea: () => MapArea | null;
}) {
  const tool = useGame((s) => s.mapTool);
  const setTool = useGame((s) => s.setMapTool);
  const [group, setGroup] = useState<Group>(null);
  const toggle = (next: MapTool) => setTool(tool === next ? 'pan' : next);
  /** Direktes Werkzeug (Lineal, Wand, Tür): schließt offene Gruppen. */
  const pick = (next: MapTool) => {
    setGroup(null);
    toggle(next);
  };
  const flip = (g: Exclude<Group, null>) => {
    // Gruppe wechseln oder schließen beendet das laufende Werkzeug.
    if (tool !== 'pan') setTool('pan');
    setGroup(group === g ? null : g);
  };
  const mayRuler = useAllowed('ruler');
  const mayDraw = useAllowed('draw');
  const mayPoint = useAllowed('ping');
  const spectator = useSpectator();
  // Erst mit einem Zuschauer am Tisch: Die Leiste ist lang genug.
  const hasScreen = useGame((s) => isGm && Object.values(s.players).some((p) => p.spectator));
  const hasOwn = useGame((s) => !isGm && ownTokens(s, scene.id).length > 0);
  // Recht entzogen, während das Werkzeug aktiv ist: zurück zum Verschieben.
  useEffect(() => {
    if (!mayDraw) setGroup((g) => (g === 'draw' ? null : g));
    if (
      (!mayRuler && tool === 'ruler') ||
      (!mayPoint && tool === 'pointer') ||
      (!mayDraw && (tool.startsWith('draw-') || tool === 'area-place')) ||
      (spectator && tool === 'select') ||
      (!hasScreen && tool === 'table-screen')
    )
      setTool('pan');
  }, [mayRuler, mayDraw, mayPoint, spectator, hasScreen, tool, setTool]);
  if (spectator) return null;

  return (
    <div className="map-tools">
      <div
        className="map-rail"
        role="toolbar"
        aria-orientation="vertical"
        aria-label={t('mapTools')}
      >
        <RailButton
          icon="select"
          label={t('selectTool')}
          active={tool === 'select'}
          onClick={() => pick('select')}
        />
        {mayRuler && (
          <RailButton
            icon="ruler"
            label={t('ruler')}
            active={tool === 'ruler'}
            onClick={() => pick('ruler')}
          />
        )}
        {mayPoint && (
          <RailButton
            icon="pointer"
            label={t('pointerTool')}
            active={tool === 'pointer'}
            onClick={() => pick('pointer')}
          />
        )}
        {mayDraw && (
          <RailButton
            icon="pencil"
            label={t('draw')}
            active={group === 'draw'}
            expanded={group === 'draw'}
            onClick={() => flip('draw')}
          />
        )}
        {hasOwn && (
          <button
            type="button"
            className="rail-btn"
            aria-label={t('jumpToOwn')}
            title={t('jumpToOwn')}
            onClick={onOwnToken}
          >
            <Icon name="focus" size={20} />
          </button>
        )}
        {isGm && (
          <>
            <span className="rail-sep" aria-hidden="true" />
            <RailButton
              icon="fog"
              label={t('fogTools')}
              active={group === 'fog'}
              expanded={group === 'fog'}
              onClick={() => flip('fog')}
            />
            <RailButton
              icon="wall"
              label={t('wallDraw')}
              active={tool === 'wall' || tool === 'map-scan'}
              onClick={() => pick(tool === 'map-scan' ? 'map-scan' : 'wall')}
            />
            <RailButton
              icon="door"
              label={t('doorDraw')}
              active={tool === 'door'}
              onClick={() => pick('door')}
            />
            <RailButton
              icon="pin"
              label={t('pinTool')}
              active={tool === 'pin'}
              onClick={() => pick('pin')}
            />
            <RailButton
              icon="chest"
              label={t('lootTool')}
              active={tool === 'loot'}
              onClick={() => pick('loot')}
            />
            <RailButton
              icon="chair"
              label={t('propTool')}
              active={tool === 'prop'}
              onClick={() => pick('prop')}
            />
            <RailButton
              icon="candle"
              label={t('lightTool')}
              active={tool === 'light'}
              onClick={() => pick('light')}
            />
            <RailButton
              icon="region"
              label={t('regions')}
              active={group === 'region'}
              expanded={group === 'region'}
              onClick={() => flip('region')}
            />
            <RailButton
              icon="map"
              label={t('travel')}
              active={group === 'travel'}
              expanded={group === 'travel'}
              onClick={() => {
                flip('travel');
                // Gleich ein Ziel wählen können.
                if (group !== 'travel') setTool('travel-go');
              }}
            />
            <span className="rail-sep" aria-hidden="true" />
            <button
              type="button"
              className="rail-btn"
              aria-label={t('shareView')}
              title={t('shareView')}
              onClick={onShareView}
            >
              <Icon name="focus" size={20} />
            </button>
            {hasScreen && (
              <RailButton
                icon="stage"
                label={t('tableScreen')}
                active={tool === 'table-screen'}
                onClick={() => pick('table-screen')}
              />
            )}
            <HistoryButtons />
          </>
        )}
      </div>
      {tool === 'ruler' && (
        <Flyout label={t('ruler')}>
          <ShareRuler />
        </Flyout>
      )}
      {group === 'draw' && <DrawTools scene={scene} tool={tool} toggle={toggle} isGm={isGm} />}
      {isGm && group === 'fog' && <FogTools scene={scene} tool={tool} toggle={toggle} />}
      {isGm && (tool === 'wall' || tool === 'door') && <WallTools scene={scene} tool={tool} />}
      {isGm && tool === 'prop' && (
        <Flyout label={t('propTool')}>
          <PropTools scene={scene} onAdd={onAddProp} />
        </Flyout>
      )}
      {isGm && tool === 'light' && (
        <Flyout label={t('lightTool')}>
          <LightTools scene={scene} />
        </Flyout>
      )}
      {hasScreen && tool === 'table-screen' && (
        <Flyout label={t('tableScreen')}>
          <TableScreenTools scene={scene} area={viewArea} />
        </Flyout>
      )}
      {isGm && tool === 'grid-align' && (
        <Flyout label={t('gridAlign')}>
          <GridAlign scene={scene} />
        </Flyout>
      )}
      {isGm && tool === 'map-scan' && (
        <Flyout label={t('mapScan')}>
          <MapScan scene={scene} />
        </Flyout>
      )}
      {isGm && group === 'region' && <RegionTools scene={scene} tool={tool} toggle={toggle} />}
      {isGm && group === 'travel' && (
        <Flyout label={t('travel')}>
          <div className="flyout-grid">
            {TRAVEL_TOOLS.map((x) => (
              <ToolButton key={x.tool} def={x} current={tool} toggle={toggle} />
            ))}
          </div>
          <TravelTools scene={scene} tool={tool} />
        </Flyout>
      )}
    </div>
  );
}

function RegionTools({ scene, tool, toggle }: ToolProps) {
  const slim = useSlimLinking();
  return (
    <Flyout label={t('regions')}>
      {!slim && (
        <div className="flyout-grid">
          {REGION_TOOLS.map((x) => (
            <ToolButton key={x.tool} def={x} current={tool} toggle={toggle} />
          ))}
        </div>
      )}
      <RegionForm scene={scene} />
    </Flyout>
  );
}

/** Rückgängig/Wiederholen der SL (Server merkt sich die Schritte). */
function HistoryButtons() {
  const { undo, redo } = useGame((s) => s.history);
  return (
    <>
      <span className="rail-sep" aria-hidden="true" />
      <button
        type="button"
        className="rail-btn"
        aria-label={t('historyUndo')}
        title={t('historyUndo')}
        disabled={undo === 0}
        onClick={() => send({ type: 'history.undo' })}
      >
        <Icon name="undo" size={20} />
      </button>
      <button
        type="button"
        className="rail-btn"
        aria-label={t('historyRedo')}
        title={t('historyRedo')}
        disabled={redo === 0}
        onClick={() => send({ type: 'history.redo' })}
      >
        <Icon name="redo" size={20} />
      </button>
    </>
  );
}

function WallTools({ scene, tool }: { scene: Scene; tool: MapTool }) {
  const setTool = useGame((s) => s.setMapTool);
  const clear = () => {
    if (confirmDelete(t('wallClearTarget')))
      send({ type: 'walls.update', sceneId: scene.id, clear: true });
  };
  return (
    <Flyout label={t('wallsGroup')}>
      {tool === 'door' ? (
        <DoorTools scene={scene} />
      ) : (
        <>
          <p className="flyout-note">{t('wallsTitle')}</p>
          <WallTopTools scene={scene} />
          {scene.mapAssetId && (
            <button type="button" className="secondary" onClick={() => setTool('map-scan')}>
              <Icon name="search" /> {t('mapScan')}
            </button>
          )}
        </>
      )}
      {tool === 'wall' && scene.walls.length > 0 && (
        <>
          <button
            type="button"
            className="secondary"
            onClick={() => send({ type: 'walls.update', sceneId: scene.id, undo: 1 })}
          >
            <Icon name="undo" /> {t('wallUndo')}
          </button>
          <button type="button" className="secondary danger-soft" onClick={clear}>
            <Icon name="trash" /> {t('wallClear')}
          </button>
        </>
      )}
    </Flyout>
  );
}

function ShareRuler() {
  const share = useGame((s) => s.shareRuler);
  const setShare = useGame((s) => s.setShareRuler);
  return (
    <label className="flyout-check">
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
    <Flyout label={t('draw')}>
      <div className="flyout-grid">
        {DRAW_TOOLS.map((x) => (
          <ToolButton key={x.tool} def={x} current={tool} toggle={toggle} />
        ))}
      </div>
      <div className="flyout-row">
        <label className="flyout-check">
          {t('drawColor')}
          <input
            type="color"
            value={style.color}
            onChange={(e) => setStyle({ color: e.target.value })}
          />
        </label>
        <label className="flyout-check">
          {t('drawWidth')}
          <select value={style.width} onChange={(e) => setStyle({ width: Number(e.target.value) })}>
            {WIDTHS.map((w) => (
              <option key={w} value={w}>
                {w}
              </option>
            ))}
          </select>
        </label>
      </div>
      {isGm && (
        <>
          <label className="flyout-check">
            <input
              type="checkbox"
              checked={style.gmOnly}
              onChange={(e) => setStyle({ gmOnly: e.target.checked })}
            />
            {t('drawGmOnly')}
          </label>
          <button type="button" className="secondary danger-soft" onClick={clearAll}>
            <Icon name="trash" /> {t('drawClear')}
          </button>
        </>
      )}
    </Flyout>
  );
}

function BrushSize() {
  const size = useGame((s) => s.fogBrush);
  const setSize = useGame((s) => s.setFogBrush);
  return (
    <label className="flyout-check">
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

function FogRow({
  label,
  defs,
  tool,
  toggle,
}: { label: TextKey; defs: ToolDef[] } & Omit<ToolProps, 'scene'>) {
  return (
    <div className="flyout-row">
      <span className="flyout-label">{t(label)}</span>
      {defs.map((x) => (
        <ToolButton key={x.tool} def={x} current={tool} toggle={toggle} showText={false} />
      ))}
    </div>
  );
}

function FogTools({ scene, tool, toggle }: ToolProps) {
  const fog = scene.fog;
  const reset = (to: 'reveal' | 'hide') =>
    send({ type: 'fog.update', sceneId: scene.id, reset: to });
  return (
    <Flyout label={t('fogTools')}>
      <label className="flyout-check">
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
        <>
          <FogRow label="fogReveal" defs={FOG_REVEAL} tool={tool} toggle={toggle} />
          <FogRow label="fogHide" defs={FOG_HIDE} tool={tool} toggle={toggle} />
          {isBrushTool(tool) && <BrushSize />}
          <div className="flyout-row">
            <button
              type="button"
              className="secondary"
              disabled={fog.shapes.length === 0}
              onClick={() => send({ type: 'fog.update', sceneId: scene.id, undo: true })}
            >
              <Icon name="undo" /> {t('fogUndo')}
            </button>
          </div>
          <div className="flyout-row">
            <button type="button" className="secondary" onClick={() => reset('reveal')}>
              <Icon name="eye" /> {t('fogRevealAll')}
            </button>
            <button type="button" className="secondary" onClick={() => reset('hide')}>
              <Icon name="eyeOff" /> {t('fogHideAll')}
            </button>
          </div>
        </>
      )}
      {scene.darkness > 0 && (
        <div className="flyout-row">
          <button
            type="button"
            className="secondary"
            title={t('exploredResetHint')}
            onClick={() => send({ type: 'explored.reset', sceneId: scene.id })}
          >
            <Icon name="undo" /> {t('exploredReset')}
          </button>
        </div>
      )}
    </Flyout>
  );
}
