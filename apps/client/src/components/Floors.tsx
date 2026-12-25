import { floorsOf, type Scene, type Token } from '@vtt/shared';
import { floorLabel } from '../lib/floors';
import { send } from '../lib/socket';
import { useGame } from '../lib/store';
import { t } from '../i18n';

/** Stockwerke des Gebäudes dieser Szene, von oben nach unten (leer ohne Gebäude). */
function useFloors(scene: Scene): Scene[] {
  const scenes = useGame((s) => s.scenes);
  return floorsOf(Object.values(scenes), scene);
}

/** SL: Stockwerk wählen (auf der Karte rechts), mit Spielern je Etage. */
export function FloorBar({ scene }: { scene: Scene }) {
  const floors = useFloors(scene);
  const players = Object.values(useGame((s) => s.players));
  const activeId = useGame((s) => s.adventure?.activeSceneId);
  const ghost = useGame((s) => s.floorGhost);
  if (floors.length < 2) return null;
  const below = floors[floors.findIndex((f) => f.id === scene.id) + 1];
  return (
    <nav className="floor-bar" aria-label={t('floors')} data-testid="floor-bar">
      {floors.map((f) => {
        const here = players.filter((p) => (p.sceneId ?? activeId) === f.id);
        const names = here.map((p) => p.name).join(', ');
        const title = names ? `${f.name} · ${t('playersHere')}: ${names}` : f.name;
        return (
          <button
            key={f.id}
            type="button"
            className={f.id === scene.id ? 'small' : 'secondary small'}
            aria-current={f.id === scene.id ? 'true' : undefined}
            title={title}
            aria-label={`${floorLabel(f.level!.floor)} · ${title}`}
            onClick={() => useGame.getState().setViewScene(f.id)}
          >
            {floorLabel(f.level!.floor)}
            <span className="scene-players" aria-hidden="true">
              {here.map((p) => (
                <span key={p.id} className="dot on" style={{ background: p.color }} />
              ))}
            </span>
          </button>
        );
      })}
      <button
        type="button"
        className={ghost ? 'small' : 'secondary small'}
        aria-pressed={ghost}
        disabled={!below}
        title={t('floorGhostHint')}
        aria-label={t('floorGhost')}
        onClick={() => useGame.getState().setFloorGhost(!ghost)}
      >
        ◩
      </button>
    </nav>
  );
}

/** Szeneneinstellungen: Stockwerke anlegen, verknüpfen, umsortieren, lösen. */
export function FloorSettings({ scene }: { scene: Scene }) {
  const floors = useFloors(scene);
  const others = Object.values(useGame((s) => s.scenes))
    .filter((s) => !floors.some((f) => f.id === s.id) && s.id !== scene.id && !s.zones)
    .sort((a, b) => a.sort - b.sort);
  const add = (where: 'above' | 'below') => {
    const edge = where === 'above' ? floors[0] : floors.at(-1);
    const next = (edge?.level?.floor ?? 0) + (where === 'above' ? 1 : -1);
    const base = floors.find((f) => f.level!.floor === 0)?.name ?? scene.name;
    const name = `${base.slice(0, 100)} – ${floorLabel(next)}`;
    send({ type: 'floor.add', sceneId: scene.id, where, name });
  };
  const i = floors.findIndex((f) => f.id === scene.id);
  return (
    <fieldset className="floor-settings">
      <legend>{t('floors')}</legend>
      {scene.level && (
        <div className="row">
          <span className="grow">{t('floorThis', { floor: floorLabel(scene.level.floor) })}</span>
          <button
            type="button"
            className="secondary small"
            aria-label={t('floorShiftUp')}
            title={t('floorShiftUp')}
            disabled={i <= 0}
            onClick={() => send({ type: 'floor.shift', sceneId: scene.id, dir: 'up' })}
          >
            ↑
          </button>
          <button
            type="button"
            className="secondary small"
            aria-label={t('floorShiftDown')}
            title={t('floorShiftDown')}
            disabled={i >= floors.length - 1}
            onClick={() => send({ type: 'floor.shift', sceneId: scene.id, dir: 'down' })}
          >
            ↓
          </button>
          <button
            type="button"
            className="secondary small"
            onClick={() => send({ type: 'floor.link', sceneId: scene.id, to: null })}
          >
            {t('floorUnlink')}
          </button>
        </div>
      )}
      <div className="row">
        <button type="button" className="secondary small" onClick={() => add('above')}>
          + {t('floorAddAbove')}
        </button>
        <button type="button" className="secondary small" onClick={() => add('below')}>
          + {t('floorAddBelow')}
        </button>
      </div>
      {others.length > 0 && (
        <select
          aria-label={t('floorLink')}
          title={t('floorLinkHint')}
          value=""
          onChange={(e) =>
            e.target.value && send({ type: 'floor.link', sceneId: scene.id, to: e.target.value })
          }
        >
          <option value="">{t('floorLink')}</option>
          {others.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      )}
    </fieldset>
  );
}

/** SL: Figur auf ein anderes Stockwerk setzen (ihr Spieler folgt). */
export function TokenFloor({ token }: { token: Token }) {
  const scene = useGame((s) => s.scenes[token.sceneId]);
  return scene?.level ? <TokenFloorSelect token={token} scene={scene} /> : null;
}

function TokenFloorSelect({ token, scene }: { token: Token; scene: Scene }) {
  const floors = useFloors(scene);
  return (
    <label className="inline" title={t('tokenFloorHint')}>
      {t('tokenFloor')}
      <select
        data-testid="token-floor"
        value={scene.id}
        onChange={(e) => send({ type: 'floor.token', id: token.id, sceneId: e.target.value })}
      >
        {floors.map((f) => (
          <option key={f.id} value={f.id}>
            {floorLabel(f.level!.floor)} · {f.name}
          </option>
        ))}
      </select>
    </label>
  );
}
