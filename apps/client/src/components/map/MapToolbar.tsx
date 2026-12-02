import type { Scene } from '@vtt/shared';
import { send } from '../../lib/socket';
import { useGame, type MapTool } from '../../lib/store';
import { t } from '../../i18n';

const FOG_TOOLS: { tool: MapTool; label: string }[] = [
  { tool: 'fog-reveal-rect', label: t('fogRevealRect') },
  { tool: 'fog-hide-rect', label: t('fogHideRect') },
  { tool: 'fog-reveal-poly', label: t('fogRevealPoly') },
  { tool: 'fog-hide-poly', label: t('fogHidePoly') },
];

/** Werkzeugleiste über der Karte (nur Spielleiter). */
export function MapToolbar({ scene, isGm }: { scene: Scene; isGm: boolean }) {
  const tool = useGame((s) => s.mapTool);
  const setTool = useGame((s) => s.setMapTool);
  const toggle = (next: MapTool) => setTool(tool === next ? 'pan' : next);

  return (
    <div className="map-toolbar" role="toolbar" aria-label={t('mapTools')}>
      <button
        type="button"
        className={tool === 'ruler' ? '' : 'secondary'}
        aria-pressed={tool === 'ruler'}
        onClick={() => toggle('ruler')}
      >
        {t('ruler')}
      </button>
      {isGm && <FogTools scene={scene} tool={tool} toggle={toggle} />}
    </div>
  );
}

function FogTools({
  scene,
  tool,
  toggle,
}: {
  scene: Scene;
  tool: MapTool;
  toggle: (next: MapTool) => void;
}) {
  const fog = scene.fog;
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
        <>
          {FOG_TOOLS.map((x) => (
            <button
              key={x.tool}
              type="button"
              className={tool === x.tool ? '' : 'secondary'}
              aria-pressed={tool === x.tool}
              onClick={() => toggle(x.tool)}
            >
              {x.label}
            </button>
          ))}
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
