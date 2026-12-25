import { Suspense, lazy, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  SCENE_PARTICLES,
  STANCES,
  type Player,
  type Scene,
  type Stance,
  type Token,
} from '@vtt/shared';
import { PLAYER_COLORS } from '@vtt/shared/constants';
import { api, assetUrl } from '../lib/api';
import { send } from '../lib/socket';
import { useGame } from '../lib/store';
import { t, type TextKey } from '../i18n';
import { mapCenter } from './MapView';
import { freeTokenSpot } from '../lib/tokenPlacement';
import { TokenImagePicker } from './TokenImagePicker';
import { tokenRing } from '../lib/tokenRing';
import { TokenExtras } from './TokenExtras';
import { FloorSettings } from './Floors';
import { ZoneSettings } from './zones/ZoneSettings';
import { starterZones, useMapless } from '../lib/zones';
import { FolderField, FolderList } from './Folders';
import { SortHandle } from './SortHandle';
import { sortRow } from '../lib/sortDrag';
import { floorLabel } from '../lib/floors';
import { LibraryPicker } from './LibraryPicker';
import { useAssetFilter } from './AssetFilter';
import { StorageButton } from './StorageDialog';
import {
  AnimatedBadge,
  HANDOUT_ACCEPT,
  ImagePicker,
  Section,
  UploadButton,
  confirmDelete,
  useAssets,
} from './ui';
import { Icon } from './Icon';
import { PrefabsPanel } from './PrefabsPanel';
import { SceneCopyForm } from './SceneCopyForm';
import { SceneSky } from './SceneSky';
import { SceneMoodSettings } from './SceneMoodSettings';
import { MapFilesButton } from './FileDrop';
import { openSetup } from '../lib/fileDrop';

const MapBuilder = lazy(() =>
  import('./builder/MapBuilder').then((m) => ({ default: m.MapBuilder })),
);

/** Gruppe aufgeteilt: wer gerade auf dieser Szene ist (Farbpunkte). */
function ScenePlayers({ players }: { players: Player[] }) {
  if (players.length === 0) return null;
  const names = players.map((p) => p.name).join(', ');
  return (
    <span className="scene-players" title={names} aria-label={`${t('playersHere')}: ${names}`}>
      {players.map((p) => (
        <span key={p.id} className="dot on" style={{ background: p.color }} />
      ))}
    </span>
  );
}

function Scenes() {
  const scenes = Object.values(useGame((s) => s.scenes)).sort((a, b) => a.sort - b.sort);
  const activeId = useGame((s) => s.adventure?.activeSceneId);
  const viewId = useGame((s) => s.viewSceneId);
  const players = Object.values(useGame((s) => s.players));
  const split = players.some((p) => p.sceneId);
  const [name, setName] = useState('');
  const [building, setBuilding] = useState(false);
  const [copyId, setCopyId] = useState<string | null>(null);
  const copyButton = useRef<HTMLButtonElement | null>(null);
  const copying = scenes.find((s) => s.id === copyId);

  const [mapless, setMapless] = useState(false);
  const create = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const zones = mapless ? { zones: starterZones() } : {};
    if (!send({ type: 'scene.create', name: name.trim(), ...zones })) return;
    setName('');
    setMapless(false);
  };

  return (
    <Section title={t('scenes')}>
      <FolderList kind="scene" items={scenes} listClass="scene-list">
        {(s) => (
          <li
            key={s.id}
            className={s.id === viewId ? 'selected' : undefined}
            {...sortRow('scene', s)}
          >
            {scenes.length > 1 && <SortHandle kind="scene" item={s} />}
            <button
              type="button"
              className="link grow left"
              onClick={() => useGame.getState().setViewScene(s.id)}
            >
              {s.name}
            </button>
            <span className="scene-actions">
              {s.zones && <span className="badge muted">{t('sceneMaplessBadge')}</span>}
              {s.level && <span className="badge muted">{floorLabel(s.level.floor)}</span>}
              <ScenePlayers
                players={players.filter((p) =>
                  p.sceneId ? p.sceneId === s.id : split && s.id === activeId,
                )}
              />
              {s.id === activeId ? (
                <span className="badge">{t('active')}</span>
              ) : (
                <button
                  type="button"
                  className="small"
                  onClick={() => send({ type: 'scene.activate', id: s.id })}
                  title={split ? t('activateGathers') : undefined}
                >
                  {t('showToPlayers')}
                </button>
              )}
              <button
                type="button"
                className="icon"
                aria-label={t('rename')}
                onClick={() => {
                  const n = window.prompt(t('sceneName'), s.name);
                  if (n?.trim()) send({ type: 'scene.update', id: s.id, name: n.trim() });
                }}
              >
                <Icon name="pencil" />
              </button>
              <button
                type="button"
                className="icon"
                aria-label={t('sceneCopy')}
                title={t('sceneCopy')}
                aria-expanded={s.id === copyId}
                onClick={(e) => {
                  copyButton.current = e.currentTarget;
                  setCopyId(s.id === copyId ? null : s.id);
                }}
              >
                <Icon name="copy" />
              </button>
              <button
                type="button"
                className="icon"
                aria-label={t('delete')}
                onClick={() => confirmDelete(s.name) && send({ type: 'scene.delete', id: s.id })}
              >
                ✕
              </button>
            </span>
          </li>
        )}
      </FolderList>
      {copying && (
        <SceneCopyForm
          key={copying.id}
          scene={copying}
          onClose={() => {
            setCopyId(null);
            copyButton.current?.focus();
          }}
        />
      )}
      <form className="row" onSubmit={create}>
        <input
          placeholder={t('sceneName')}
          aria-label={t('sceneName')}
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={120}
        />
        <button type="submit">+ {t('newScene')}</button>
        <label className="check" title={t('sceneMaplessHint')}>
          <input type="checkbox" checked={mapless} onChange={(e) => setMapless(e.target.checked)} />{' '}
          {t('sceneMapless')}
        </label>
      </form>
      <button type="button" className="secondary" onClick={() => setBuilding(true)}>
        🧱 {t('mapBuilder')}
      </button>
      <MapFilesButton />
      {building && (
        <Suspense fallback={null}>
          <MapBuilder onClose={() => setBuilding(false)} />
        </Suspense>
      )}
    </Section>
  );
}

function SceneSettings() {
  const scene = useGame((s) => (s.viewSceneId ? s.scenes[s.viewSceneId] : undefined));
  if (!scene) return null;
  return (
    <Section title={`${t(scene.zones ? 'sceneTitle' : 'map')}: ${scene.name}`}>
      <div className="stack">
        <FolderField
          key={`folder-${scene.id}`}
          kind="scene"
          value={scene.folder ?? ''}
          onChange={(folder) => send({ type: 'folder.place', kind: 'scene', id: scene.id, folder })}
          commitOnBlur
        />
        <ImagePicker
          label={t(scene.zones ? 'sceneBackdrop' : 'map')}
          value={scene.mapAssetId}
          onChange={(id) => send({ type: 'scene.update', id: scene.id, mapAssetId: id })}
        />
        {scene.zones ? <ZoneSettings scene={scene} /> : <MapSettings scene={scene} />}
      </div>
    </Section>
  );
}

/** Raster, Himmel und Stockwerke: nur mit Karte. */
function MapSettings({ scene }: { scene: Scene }) {
  const aligning = useGame((s) => s.mapTool === 'grid-align');
  const setTool = useGame((s) => s.setMapTool);
  const [grid, setGrid] = useState(scene.gridSize);
  useEffect(() => setGrid(scene.gridSize), [scene.gridSize]);
  const [dist, setDist] = useState(scene.gridDistance);
  useEffect(() => setDist(scene.gridDistance), [scene.gridDistance]);
  return (
    <>
      {scene.mapAssetId && (
        <button type="button" className="secondary" onClick={() => openSetup([scene.id])}>
          {t('sceneSetup')}
        </button>
      )}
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
      <label className="inline">
        {t('gridType')}
        <select
          value={scene.gridType}
          onChange={(e) =>
            send({
              type: 'scene.update',
              id: scene.id,
              gridType: e.target.value === 'hex' ? 'hex' : 'square',
            })
          }
        >
          <option value="square">{t('gridSquare')}</option>
          <option value="hex">{t('gridHex')}</option>
        </select>
      </label>
      <label className="inline">
        {t('gridSize')}
        <input
          type="number"
          min={10}
          max={500}
          step="any"
          value={grid}
          onChange={(e) => setGrid(Number(e.target.value))}
          onBlur={() =>
            grid >= 10 &&
            grid <= 500 &&
            grid !== scene.gridSize &&
            send({ type: 'scene.update', id: scene.id, gridSize: grid })
          }
        />
      </label>
      <button
        type="button"
        className="secondary"
        onClick={() => setTool(aligning ? 'pan' : 'grid-align')}
        aria-pressed={aligning}
      >
        {t('gridAlign')}
      </button>
      <label className="inline">
        {t('gridScale')}
        <input
          type="number"
          min={0.01}
          max={10_000}
          step={0.5}
          value={dist}
          onChange={(e) => setDist(Number(e.target.value))}
          onBlur={() => {
            if (!(dist > 0 && dist <= 10_000)) setDist(scene.gridDistance);
            else if (dist !== scene.gridDistance)
              send({ type: 'scene.update', id: scene.id, gridDistance: dist });
          }}
        />
      </label>
      <SceneSky key={scene.id} scene={scene} />
      <label className="inline">
        {t('particles')}
        <select
          value={scene.particles}
          onChange={(e) =>
            send({
              type: 'scene.update',
              id: scene.id,
              particles: SCENE_PARTICLES.find((p) => p === e.target.value) ?? 'none',
            })
          }
        >
          {SCENE_PARTICLES.map((p) => (
            <option key={p} value={p}>
              {t(`particles_${p}` as TextKey)}
            </option>
          ))}
        </select>
      </label>
      <label className="inline">
        {t('gridUnit')}
        <select
          value={scene.gridUnit}
          onChange={(e) => send({ type: 'scene.update', id: scene.id, gridUnit: e.target.value })}
        >
          {[...new Set(['m', 'ft', 'km', 'mi', scene.gridUnit])].map((u) => (
            <option key={u} value={u}>
              {u}
            </option>
          ))}
        </select>
      </label>
      <FloorSettings scene={scene} />
    </>
  );
}

function TokenForm({ token }: { token?: Token }) {
  const sceneId = useGame((s) => s.viewSceneId);
  const scene = useGame((s) => (s.viewSceneId ? s.scenes[s.viewSceneId] : undefined));
  const players = Object.values(useGame((s) => s.players));
  const [name, setName] = useState(token?.name ?? '');
  const [color, setColor] = useState(token?.color ?? PLAYER_COLORS[2]!);
  const [size, setSize] = useState(token?.size ?? 1);
  const [hidden, setHidden] = useState(token?.hidden ?? false);
  const [owner, setOwner] = useState(token?.ownerPlayerId ?? '');
  const [assetId, setAssetId] = useState<string | null>(token?.assetId ?? null);
  const [stance, setStance] = useState<Stance>(token?.stance ?? 'none');

  // Nur bei echten Eigenschaftsänderungen übernehmen, nicht bei jeder Bewegung der Figur.
  const tokenKey = token
    ? JSON.stringify([
        token.name,
        token.color,
        token.size,
        token.hidden,
        token.ownerPlayerId,
        token.assetId,
        token.stance,
      ])
    : '';
  useEffect(() => {
    if (!token) return;
    setName(token.name);
    setColor(token.color);
    setSize(token.size);
    setHidden(token.hidden);
    setOwner(token.ownerPlayerId ?? '');
    setAssetId(token.assetId);
    setStance(token.stance);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tokenKey]);

  if (!sceneId || !scene) return null;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const s = Math.min(20, Math.max(0.25, Number(size) || 1));
    if (token) {
      send({
        type: 'token.update',
        id: token.id,
        name: name.trim(),
        color,
        size: s,
        hidden,
        ownerPlayerId: owner || null,
        assetId,
        stance,
      });
      return;
    }
    const c = mapCenter() ?? { x: scene.mapWidth / 2, y: scene.mapHeight / 2 };
    const occupied = Object.values(useGame.getState().tokens).filter(
      (tk) => tk.sceneId === sceneId,
    );
    const { x, y } = freeTokenSpot(c, occupied, scene);
    send({
      type: 'token.create',
      sceneId,
      name: name.trim(),
      color,
      size: s,
      hidden,
      ownerPlayerId: owner || null,
      assetId,
      stance,
      x: Math.round(x),
      y: Math.round(y),
    });
    setName('');
  };

  return (
    <form className="stack token-form" onSubmit={submit}>
      <div className="row">
        <label className="grow">
          {t('tokenName')}
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={120} />
        </label>
        <label>
          {t('color')}
          <input type="color" value={color} onChange={(e) => setColor(e.target.value)} />
        </label>
        <label>
          {t('size')}
          <input
            type="number"
            min={0.25}
            max={20}
            step={0.25}
            value={size}
            onChange={(e) => setSize(Number(e.target.value))}
            className="narrow"
          />
        </label>
      </div>
      <label>
        {t('image')}
        <TokenImagePicker
          value={assetId}
          onChange={setAssetId}
          ring={tokenRing({ color, stance }, players.find((p) => p.id === owner)?.color ?? null)}
        />
      </label>
      <div className="row">
        <label className="inline grow">
          <span className="nowrap">{t('owner')}</span>
          <select value={owner} onChange={(e) => setOwner(e.target.value)}>
            <option value="">{t('gm')}</option>
            {players.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        <label className="check">
          <input type="checkbox" checked={hidden} onChange={(e) => setHidden(e.target.checked)} />{' '}
          {t('hiddenToken')}
        </label>
      </div>
      {!owner && (
        <label className="inline" title={t('tokenStanceHint')}>
          <span className="nowrap">{t('tokenStance')}</span>
          <select value={stance} onChange={(e) => setStance(e.target.value as Stance)}>
            {STANCES.map((s) => (
              <option key={s} value={s}>
                {t(`stance_${s}`)}
              </option>
            ))}
          </select>
        </label>
      )}
      <div className="row end">
        {token && (
          <button
            type="button"
            className="secondary danger"
            onClick={() =>
              confirmDelete(token.name || '?') && send({ type: 'token.delete', id: token.id })
            }
          >
            {t('delete')}
          </button>
        )}
        <button type="submit">{token ? t('save') : t('addToken')}</button>
      </div>
    </form>
  );
}

function Images() {
  const images = [...useAssets('image'), ...useAssets('pdf')];
  const { shown, bar } = useAssetFilter(images);
  const adventureId = useGame((s) => s.adventure?.id);
  return (
    <Section
      title={t('images')}
      actions={<UploadButton accept={HANDOUT_ACCEPT} label={t('upload')} />}
    >
      <LibraryPicker kinds={['image', 'pdf']} />
      <StorageButton />
      {bar}
      {images.length === 0 && <p className="empty">{t('noImages')}</p>}
      <ul className="image-grid">
        {shown.map((a) => (
          <li key={a.id} title={a.name}>
            <img src={assetUrl(a.id, true)} alt={a.name} />
            <AnimatedBadge id={a.id} />
            <span className="small clamp">{a.name}</span>
            <button
              type="button"
              className="icon"
              aria-label={t('delete')}
              onClick={() =>
                adventureId &&
                window.confirm(t('deleteAssetConfirm', { name: a.name })) &&
                void api.del(`/api/adventures/${adventureId}/assets/${a.id}`)
              }
            >
              ✕
            </button>
          </li>
        ))}
      </ul>
    </Section>
  );
}

export function ScenePanel() {
  const selected = useGame((s) => (s.selectedTokenId ? s.tokens[s.selectedTokenId] : undefined));
  const hasScene = useGame((s) => Boolean(s.viewSceneId && s.scenes[s.viewSceneId]));
  const mapless = useMapless();
  return (
    <div className="panel">
      <Scenes />
      <SceneSettings />
      <SceneMoodSettings />
      {hasScene && (
        <Section title={selected ? `${t('selectedToken')}: ${selected.name}` : t('newToken')}>
          {selected ? <TokenForm key={selected.id} token={selected} /> : <TokenForm key="new" />}
          {selected && <TokenExtras token={selected} />}
          {!selected && <p className="muted small">{t('noSelection')}</p>}
        </Section>
      )}
      {hasScene && !mapless && <PrefabsPanel />}
      <Images />
    </div>
  );
}
