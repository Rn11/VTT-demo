import { useEffect, useRef, useState } from 'react';
import {
  DOOR_STYLES,
  PROP_KINDS,
  TILE_LIST,
  addItem,
  addProp,
  canPlaceItem,
  fillRect,
  floodFill,
  isSolid,
  itemAt,
  paint,
  propAt,
  removeProp,
  room,
  tileAt,
  toggleDoor,
  withItem,
  type DoorStyle,
  type LayoutItem,
  type MapLayout,
  type PropKind,
  type TileKind,
} from '@vtt/shared/mapgen';
import { api } from '../../lib/api';
import { useGame } from '../../lib/store';
import { editionOf } from '../../lib/edition';
import { buildDungeonLayout, defaultDungeon, newItem, type DungeonForm } from '../../lib/dungeon';
import { t } from '../../i18n';
import { BuilderCanvas, type CellEvent } from './BuilderCanvas';
import { BuilderStart } from './BuilderStart';
import { ContentTool } from './ContentTool';
import { itemProblem } from './itemEdit';
import { newSeed } from './seed';
import {
  DOOR_LABEL,
  PROP_LABEL,
  TILE_COLOR,
  TILE_LABEL,
  TOOLS,
  type BuilderTool,
  type ItemKind,
} from './palette';
import './builder.css';

/** Schritte, die Rückgängig zurückgehen kann. */
const HISTORY_MAX = 100;
const ZOOMS = [0.25, 0.35, 0.5, 0.7, 1] as const;

type Rect = readonly [number, number, number, number];

interface Editing {
  name: string;
  /** Bearbeitete Szene (Aktualisieren möglich) oder null (nur neu anlegen). */
  sceneId: string | null;
  /** Gewürfeltes Verlies: lässt sich mit denselben Vorgaben neu würfeln. */
  dungeon?: DungeonForm;
}

/** Beutezeilen ohne Namen fallen beim Speichern weg (der Server lehnt sie ab). */
const withoutBlankLoot = (l: MapLayout): MapLayout =>
  l.items
    ? {
        ...l,
        items: l.items.map((it) =>
          it.kind === 'loot' ? { ...it, items: it.items.filter((r) => r.name.trim()) } : it,
        ),
      }
    : l;

/** Der Baukasten: Karte aus Kacheln malen, Räume/Türen/Objekte setzen, als Szene speichern. */
export function MapBuilder({ onClose }: { onClose: () => void }) {
  const advId = useGame((s) => s.adventure?.id);
  const viewScene = useGame((s) => (s.viewSceneId ? s.scenes[s.viewSceneId] : undefined));
  const [current, setCurrent] = useState<{ name: string; layout: MapLayout } | null>(null);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [layout, setLayout] = useState<MapLayout | null>(null);
  const [past, setPast] = useState<MapLayout[]>([]);
  const [future, setFuture] = useState<MapLayout[]>([]);
  const [tool, setTool] = useState<BuilderTool>('room');
  const [tile, setTile] = useState<TileKind>('stone');
  const [prop, setProp] = useState<PropKind>('table');
  const [rot, setRot] = useState(0);
  const [doorLook, setDoorLook] = useState<DoorStyle>('plain');
  /** Ausgewählter Inhalt (Index in `layout.items`) oder -1. */
  const [item, setItem] = useState(-1);
  /** Werkzeug „Inhalt“: was der nächste Tipp auf freien Boden setzt. */
  const [placing, setPlacing] = useState<ItemKind | null>(null);
  const placeAt = useRef<readonly [number, number] | null>(null);
  const [brush, setBrush] = useState(1);
  const [zoom, setZoom] = useState<number>(0.5);
  const [sel, setSel] = useState<Rect | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  /** Stand vor dem laufenden Strich (ein Rückgängig-Schritt je Strich). */
  const strokeStart = useRef<MapLayout | null>(null);

  useEffect(() => {
    if (!advId || !viewScene) return;
    let alive = true;
    api
      .get<{ layout: MapLayout | null }>(`/api/adventures/${advId}/scenes/${viewScene.id}/layout`)
      .then((r) => alive && r.layout && setCurrent({ name: viewScene.name, layout: r.layout }))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [advId, viewScene]);

  const commit = (next: MapLayout, before: MapLayout) => {
    if (next === before) return;
    setPast((p) => [...p.slice(-HISTORY_MAX + 1), before]);
    setFuture([]);
  };
  const undo = () => {
    if (!layout || !past.length) return;
    setItem(-1);
    setFuture((f) => [layout, ...f]);
    setLayout(past[past.length - 1]!);
    setPast((p) => p.slice(0, -1));
  };
  const redo = () => {
    if (!layout || !future.length) return;
    setItem(-1);
    setPast((p) => [...p, layout]);
    setLayout(future[0]!);
    setFuture((f) => f.slice(1));
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      } else if (mod && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        redo();
      } else if (!mod && e.key === 'q') setRot((r) => (r + 1) % 4);
      else if (!mod) {
        const tl = TOOLS.find((x) => x.key === e.key);
        if (tl) {
          setTool(tl.id);
          setItem(-1);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  /** Verlies: die gewählte Gruppe, sonst die am Tisch. */
  const party = () =>
    editing?.dungeon ?? defaultDungeon(Object.values(useGame.getState().characters));
  const place = (kind: ItemKind, x: number, y: number) => {
    if (!layout) return;
    const next = addItem(layout, newItem(kind, { x, y }, party()));
    if (next === layout) return;
    setLayout(next);
    commit(next, layout);
    setItem(next.items!.length - 1);
  };

  const onCell = (ev: CellEvent, fx: number, fy: number, button: number) => {
    if (!layout) return;
    const x = Math.floor(fx);
    const y = Math.floor(fy);
    const erase = tool === 'erase' || button === 2;
    if (tool === 'rect' || tool === 'room') {
      if (ev === 'down') setSel([x, y, x, y]);
      else if (ev === 'move' && sel) setSel([sel[0], sel[1], x, y]);
      else if (ev === 'up' && sel) {
        const [ax, ay] = sel;
        const next =
          tool === 'room'
            ? room(layout, ax, ay, x, y, erase ? 'rock' : tile)
            : fillRect(layout, ax, ay, x, y, erase ? 'rock' : tile);
        setLayout(next);
        commit(next, layout);
        setSel(null);
      }
      return;
    }
    if (tool === 'content') {
      const held = layout.items?.[item];
      if (ev === 'down') {
        // Offenes Feld jetzt übernehmen: Der Wechsel der Auswahl baut es ab, bevor es den Fokus verliert.
        if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
        setItem(itemAt(layout, x, y));
        placeAt.current = placing && button === 0 && canPlaceItem(layout, x, y) ? [x, y] : null;
      } else if (ev === 'move' && held) {
        const free = !isSolid(tileAt(layout, x, y)) && itemAt(layout, x, y) < 0;
        if (!free) return;
        // Erst hier: Beim Aufsetzen kann `layout` noch der Stand vor dem übernommenen Feld sein.
        strokeStart.current ??= layout;
        setLayout(withItem(layout, item, { ...held, x, y }));
      } else if (ev === 'up') {
        if (strokeStart.current) commit(layout, strokeStart.current);
        strokeStart.current = null;
        // Erst beim Loslassen setzen: dann enthält `layout` das übernommene Feld sicher.
        if (placing && placeAt.current?.[0] === x && placeAt.current[1] === y) place(placing, x, y);
        placeAt.current = null;
      }
      return;
    }
    if (tool === 'paint' || tool === 'erase') {
      if (ev === 'down') strokeStart.current = layout;
      if (ev === 'up') {
        if (strokeStart.current) commit(layout, strokeStart.current);
        strokeStart.current = null;
        return;
      }
      const near = erase ? propAt(layout, fx, fy, 0.6) : -1;
      const next =
        near >= 0 ? removeProp(layout, near) : paint(layout, x, y, erase ? 'rock' : tile, brush);
      setLayout(next);
      return;
    }
    if (ev !== 'down') return;
    let next = layout;
    if (tool === 'fill') next = floodFill(layout, x, y, erase ? 'rock' : tile);
    else if (tool === 'door') next = toggleDoor(layout, x, y, tile, doorLook);
    else if (tool === 'prop') {
      const hit = propAt(layout, fx, fy, 0.45);
      const snap = (v: number) => Math.round(v * 2) / 2;
      next =
        hit >= 0 || erase
          ? removeProp(layout, hit)
          : addProp(layout, prop, Math.max(0.5, snap(fx)), Math.max(0.5, snap(fy)), rot);
    }
    setLayout(next);
    commit(next, layout);
  };

  const pick = (l: MapLayout, name: string, editCurrent: boolean) => {
    setLayout(l);
    setPast([]);
    setFuture([]);
    setItem(-1);
    setPlacing(null);
    setEditing({ name, sceneId: editCurrent && viewScene ? viewScene.id : null });
  };

  const pickDungeon = (l: MapLayout, dungeon: DungeonForm) => {
    const name = t(dungeon.shape === 'cave' ? 'dungeonNameCave' : 'dungeonName');
    pick(l, name, false);
    setEditing({ name, sceneId: null, dungeon });
    setTool('content');
  };
  const reroll = (form: DungeonForm) => {
    if (!layout) return;
    const st = useGame.getState();
    const custom = Object.values(st.compendium);
    const next = buildDungeonLayout(form, newSeed(), custom, editionOf(st));
    setItem(-1);
    setLayout(next);
    commit(next, layout);
  };
  const changeItem = (index: number, next: LayoutItem | null) => {
    // Verlassen ohne Änderung ist kein Schritt für Rückgängig.
    if (!layout || JSON.stringify(layout.items?.[index]) === JSON.stringify(next)) return;
    const changed = withItem(layout, index, next);
    if (!next) setItem(-1);
    setError('');
    setLayout(changed);
    commit(changed, layout);
  };

  const save = async (asNew: boolean) => {
    if (!layout || !editing || !advId) return;
    const wrong = (layout.items ?? []).findIndex(itemProblem);
    const bad = layout.items?.[wrong];
    if (bad) {
      setTool('content');
      setItem(wrong);
      return setError(
        bad.kind === 'trap'
          ? t('builderBadDamage', { name: bad.name })
          : t('builderEmptyEncounter'),
      );
    }
    setBusy(true);
    setError('');
    try {
      const r = await api.post<{ sceneId: string }>(`/api/adventures/${advId}/maps`, {
        name: editing.name.trim() || t('builderNewMap'),
        layout: withoutBlankLoot(layout),
        ...(asNew || !editing.sceneId ? {} : { sceneId: editing.sceneId }),
      });
      useGame.getState().setViewScene(r.sceneId);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="builder" role="dialog" aria-modal="true" aria-label={t('builderTitle')}>
      <header className="builder-head">
        <h2>{t('builderTitle')}</h2>
        {layout && editing && (
          <>
            <input
              aria-label={t('sceneName')}
              value={editing.name}
              maxLength={80}
              onChange={(e) => setEditing({ ...editing, name: e.target.value })}
            />
            <button
              type="button"
              className="secondary small"
              onClick={undo}
              disabled={!past.length}
              title="Strg+Z"
            >
              ↶ {t('builderUndo')}
            </button>
            <button
              type="button"
              className="secondary small"
              onClick={redo}
              disabled={!future.length}
              title="Strg+Y"
            >
              ↷
            </button>
            {editing.dungeon && (
              <button
                type="button"
                className="secondary small"
                onClick={() => reroll(editing.dungeon!)}
              >
                🎲 {t('dungeonReroll')}
              </button>
            )}
            <label className="builder-zoom">
              🔍
              <select
                value={zoom}
                aria-label={t('builderZoom')}
                onChange={(e) => setZoom(+e.target.value)}
              >
                {ZOOMS.map((z) => (
                  <option key={z} value={z}>
                    {Math.round(z * 100)} %
                  </option>
                ))}
              </select>
            </label>
            <span className="grow" />
            {editing.sceneId && (
              <button type="button" className="primary" disabled={busy} onClick={() => save(false)}>
                {t('builderUpdate')}
              </button>
            )}
            <button
              type="button"
              className={editing.sceneId ? 'secondary' : 'primary'}
              disabled={busy}
              onClick={() => save(true)}
            >
              {busy ? t('builderSaving') : t('builderSaveNew')}
            </button>
          </>
        )}
        {!layout && <span className="grow" />}
        <button type="button" className="icon" aria-label={t('close')} onClick={onClose}>
          ✕
        </button>
      </header>
      {error && (
        <p className="error builder-error" role="alert">
          {error}
        </p>
      )}
      {!layout || !editing ? (
        <BuilderStart current={current} onPick={pick} onDungeon={pickDungeon} />
      ) : (
        <div className="builder-body">
          <aside className="builder-tools">
            <div className="builder-toolrow" role="toolbar" aria-label={t('builderTools')}>
              {TOOLS.map((tl) => (
                <button
                  key={tl.id}
                  type="button"
                  className={tool === tl.id ? 'active' : ''}
                  aria-pressed={tool === tl.id}
                  title={`${t(tl.label)} (${tl.key.toUpperCase()})`}
                  onClick={() => {
                    setTool(tl.id);
                    setItem(-1);
                  }}
                >
                  <span aria-hidden="true">{tl.icon}</span> {t(tl.label)}
                </button>
              ))}
            </div>
            <p className="builder-hint">{t(`hint_${tool}` as Parameters<typeof t>[0])}</p>
            {tool === 'paint' && (
              <label className="row">
                {t('builderBrush')}
                <input
                  type="range"
                  min={1}
                  max={5}
                  value={brush}
                  onChange={(e) => setBrush(+e.target.value)}
                />
                {brush}
              </label>
            )}
            {tool === 'content' && (
              <ContentTool
                layout={layout}
                party={party()}
                inScene={editing.sceneId !== null}
                placing={placing}
                onPlacing={setPlacing}
                selected={item}
                onSelect={setItem}
                onChange={changeItem}
              />
            )}
            {tool === 'door' && (
              <div className="builder-swatches" role="group" aria-label={t('builderDoorKind')}>
                {DOOR_STYLES.map((k) => (
                  <button
                    key={k}
                    type="button"
                    className={doorLook === k ? 'active' : ''}
                    aria-pressed={doorLook === k}
                    onClick={() => setDoorLook(k)}
                  >
                    {t(DOOR_LABEL[k])}
                  </button>
                ))}
              </div>
            )}
            {tool !== 'prop' && tool !== 'erase' && tool !== 'content' && (
              <>
                <h3>{t('builderGround')}</h3>
                <div className="builder-swatches">
                  {TILE_LIST.map((k) => (
                    <button
                      key={k}
                      type="button"
                      className={tile === k ? 'active' : ''}
                      aria-pressed={tile === k}
                      onClick={() => setTile(k)}
                    >
                      <span className="swatch" style={{ background: TILE_COLOR[k] }} />
                      {t(TILE_LABEL[k])}
                    </button>
                  ))}
                </div>
              </>
            )}
            {tool === 'prop' && (
              <>
                <h3>{t('builderProps')}</h3>
                <label className="row">
                  {t('builderRotation')}
                  <button
                    type="button"
                    className="small secondary"
                    onClick={() => setRot((r) => (r + 1) % 4)}
                  >
                    ⟳ {rot * 90}°
                  </button>
                </label>
                <div className="builder-swatches">
                  {PROP_KINDS.map((k) => (
                    <button
                      key={k}
                      type="button"
                      className={prop === k ? 'active' : ''}
                      aria-pressed={prop === k}
                      onClick={() => setProp(k)}
                    >
                      {t(PROP_LABEL[k])}
                    </button>
                  ))}
                </div>
              </>
            )}
            <p className="builder-hint">
              {t('builderStats', {
                w: layout.w,
                h: layout.h,
                doors: layout.doors.length,
                props: layout.props.length,
              })}
            </p>
          </aside>
          <div className="builder-stage">
            <BuilderCanvas
              layout={layout}
              zoom={zoom}
              selection={sel}
              item={item}
              onCell={onCell}
            />
          </div>
        </div>
      )}
    </div>
  );
}
