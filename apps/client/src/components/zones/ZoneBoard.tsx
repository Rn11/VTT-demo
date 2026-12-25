import {
  TOKEN_GROUP_MAX,
  ZONE_GRID,
  turnMembers,
  zoneSpot,
  type Scene,
  type SceneZone,
  type Token,
} from '@vtt/shared';
import {
  Fragment,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type DragEvent,
  type PointerEvent,
} from 'react';
import { useShallow } from 'zustand/react/shallow';
import { t } from '../../i18n';
import { assetUrl } from '../../lib/api';
import { useMapMenu } from '../../lib/mapMenu';
import { menuFor } from '../../lib/openMenu';
import { watching } from '../../lib/rights';
import { isTypingTarget } from '../../lib/shortcuts';
import { useGame } from '../../lib/store';
import { copyToClipboard, mapSelection, pasteInZone } from '../../lib/tokenClipboard';
import {
  arrivalZone,
  boardCenter,
  boardGroups,
  gapLabel,
  mayMove,
  measuredFrom,
  moveToZone,
  movers,
  saveZones,
  useArrival,
  zoneInputs,
} from '../../lib/zones';
import { Icon } from '../Icon';
import { LongPress, type MapPress } from '../map/LongPress';
import { ZoneCard } from './ZoneCard';

/** Kennzeichen gezogener Karten, damit Dateien und Text nichts verschieben. */
const DRAG_TYPE = 'application/x-vtt-token';

/** Figuren am Zug (Gruppe: alle, die noch stehen). */
const useTurnTokens = (): string[] =>
  useGame(
    useShallow((s) =>
      s.combat.active
        ? turnMembers(s.combat).flatMap(({ id, tokenId }) =>
            tokenId && (id === s.combat.currentId || s.tokens[tokenId]?.hp !== 0) ? [tokenId] : [],
          )
        : [],
    ),
  );

/** Kontextmenü an einer Seitenstelle öffnen, auf einer Figur oder dem Rest einer Gruppe. */
function openMenu(
  board: HTMLElement,
  sceneId: string,
  { x, y, touch, tokenId, selected }: MapPress,
): void {
  const s = useGame.getState();
  const scene = s.scenes[sceneId];
  const field = board.closest('.map')?.getBoundingClientRect();
  if (!scene || !field || watching(s.me)) return;
  const id = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-zone]')?.dataset.zone;
  const zone = scene.zones?.find((z) => z.id === id);
  const at = zone ? zoneSpot(zone) : boardCenter();
  const menu = menuFor(s, scene, { tokenId, selected });
  if (!menu.actions.length || !at) return;
  if (menu.tokenId) s.selectTokens([...menu.targets.tokens]);
  useMapMenu.getState().open({
    ...menu,
    ...{ x: x - field.left, y: y - field.top, touch, at, sceneId, thing: null, doorId: null },
  });
}

/** Langes Drücken und Rechtsklick; der Klick danach ändert die Auswahl nicht. */
function usePress(sceneId: string) {
  const board = useRef<HTMLDivElement>(null);
  const opened = useRef(false);
  const [press] = useState(
    () =>
      new LongPress((p) => {
        opened.current = true;
        if (board.current) openMenu(board.current, sceneId, p);
      }),
  );
  useEffect(() => {
    const close = useMapMenu.getState().close;
    return () => {
      press.cancel();
      close();
    };
  }, [press]);
  const info = (e: PointerEvent) => ({
    pointerType: e.pointerType,
    button: e.button,
    global: { x: e.clientX, y: e.clientY },
  });
  return {
    board,
    down: (e: PointerEvent, tokenId: string | null) => {
      e.stopPropagation();
      opened.current = false;
      // Knöpfe der Gruppe haben kein Menü.
      const button = e.target instanceof Element && e.target.closest('button');
      if (button && !tokenId) return press.cancel();
      press.down(info(e), tokenId, useGame.getState().selectedTokenIds);
    },
    move: (e: PointerEvent) => press.move({ x: e.clientX, y: e.clientY }),
    up: (e: PointerEvent) => press.up(e.button),
    cancel: () => press.cancel(),
    /** Per Taste ausgelöst: kein Nachklang eines langen Drückens. */
    onKeyDown: () => {
      opened.current = false;
    },
    /** Gehört dieser Klick noch zum langen Drücken? */
    spent: () => {
      const was = opened.current;
      opened.current = false;
      return was;
    },
    /** Menü per Tastatur, an der Unterkante der Karte. */
    fromKey: (el: HTMLElement, tokenId: string) => {
      const box = el.getBoundingClientRect();
      if (!board.current) return;
      openMenu(board.current, sceneId, {
        ...{ x: box.left + box.width / 2, y: box.bottom - 2, touch: false, tokenId, picks: null },
        selected: useGame.getState().selectedTokenIds,
      });
    },
  };
}

/** Strg+C / Strg+V wie auf der Karte (nur SL); eingefügt wird in die Gruppe für neue Figuren. */
function useClipboardKeys(sceneId: string, isGm: boolean): void {
  useEffect(() => {
    if (!isGm) return;
    const onKey = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || e.repeat) return;
      if ((key !== 'c' && key !== 'v') || isTypingTarget(e.target)) return;
      if (document.querySelector('[aria-modal="true"]')) return;
      const at = boardCenter();
      const done =
        key === 'c'
          ? !window.getSelection()?.toString() && copyToClipboard(mapSelection())
          : !!at && pasteInZone(sceneId, at);
      if (done) e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [sceneId, isGm]);
}

/** Knöpfe der SL an einer Gruppe: neue Figuren hierher, verbergen oder zeigen. */
function GmButtons({ scene, zone }: { scene: Scene; zone: SceneZone }) {
  const arrival = useArrival((s) => arrivalZone(scene, s.zoneId)?.id === zone.id);
  const setArrival = useArrival((s) => s.set);
  const toggle = () =>
    saveZones(
      scene.id,
      zoneInputs(scene.zones ?? []).map(({ hidden, ...z }) => {
        const hide = z.id === zone.id ? !hidden : !!hidden;
        return hide ? { ...z, hidden: true as const } : z;
      }),
    );
  const label = t(zone.hidden ? 'zoneShow' : 'zoneHide');
  return (
    <>
      <button
        type="button"
        className="icon"
        aria-pressed={arrival}
        aria-label={`${t('zoneArrival')}: ${zone.name}`}
        title={t('zoneArrivalHint')}
        onClick={() => setArrival(zone.id)}
      >
        <Icon name="pin" />
      </button>
      <button
        type="button"
        className="icon"
        aria-label={`${label}: ${zone.name}`}
        title={label}
        onClick={toggle}
      >
        <Icon name={zone.hidden ? 'eyeOff' : 'eye'} />
      </button>
    </>
  );
}

/** Alle Figuren einer Gruppe auswählen, etwa als Ziele eines Flächenzaubers. */
function PickAll({ zone, tokens }: { zone: SceneZone; tokens: readonly Token[] }) {
  if (tokens.length < 2) return null;
  return (
    <button
      type="button"
      className="secondary small"
      aria-label={`${t('zonePickAll')}: ${zone.name}`}
      title={t('zonePickAllHint')}
      onClick={() => useGame.getState().selectTokens(tokens.map((x) => x.id))}
    >
      {t('zonePickAll')}
    </button>
  );
}

/** Szene ohne Karte: Gruppen untereinander, dazwischen der Abstand, Figuren als Karten darin. */
export function ZoneBoard({ scene }: { scene: Scene }) {
  const isGm = useGame((s) => s.me?.role === 'gm');
  const readOnly = useGame((s) => watching(s.me));
  const tokens = useGame((s) => s.tokens);
  const { groups, apart } = useMemo(() => boardGroups(scene, tokens), [scene, tokens]);
  const moving = useGame(useShallow((s) => movers(s, scene.id)));
  const free = useGame(
    useShallow((s) =>
      Object.values(s.tokens).flatMap((x) =>
        x.sceneId === scene.id && mayMove(s, x) ? [x.id] : [],
      ),
    ),
  );
  const from = useGame((s) => measuredFrom(s, scene.id));
  const onTurn = useTurnTokens();
  const press = usePress(scene.id);
  /** Gerade gezogene Figuren und die Gruppe unter dem Zeiger. */
  const [dragged, setDragged] = useState<readonly string[]>([]);
  const [over, setOver] = useState<string | null>(null);
  useClipboardKeys(scene.id, isGm);
  // Werkzeuge der Karte gibt es hier nicht.
  useEffect(() => useGame.getState().setMapTool('pan'), []);

  // „Hierher“ verschwindet mit der Ankunft: Der Fokus folgt der Figur.
  const arriving = useRef<string | null>(null);
  useEffect(() => {
    if (!arriving.current || document.activeElement !== document.body) return;
    const card = press.board.current?.querySelector<HTMLElement>(
      `[data-token="${CSS.escape(arriving.current)}"]`,
    );
    arriving.current = null;
    card?.focus({ preventScroll: true });
  }, [groups, press.board]);

  const pick = (id: string, additive: boolean) => {
    if (press.spent() || readOnly) return;
    const { selectedTokenIds, selectToken } = useGame.getState();
    const only = selectedTokenIds.length === 1 && selectedTokenIds[0] === id;
    selectToken(only ? null : id, additive && !only);
  };
  const startDrag = (e: DragEvent, tok: Token) => {
    press.cancel();
    const s = useGame.getState();
    const group = s.selectedTokenIds.includes(tok.id) ? movers(s, scene.id) : [tok];
    if (group.length === 1) s.selectToken(tok.id);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData(DRAG_TYPE, tok.id);
    setDragged(group.map((x) => x.id));
  };
  const endDrag = () => {
    setDragged([]);
    setOver(null);
  };
  /** Zieht gerade eine Karte dieses Tischs (keine Datei, kein Text)? */
  const ours = (e: DragEvent) => dragged.length > 0 && e.dataTransfer.types.includes(DRAG_TYPE);
  const send = (list: readonly Token[], zone: SceneZone) =>
    moveToZone(list.slice(0, TOKEN_GROUP_MAX), zone);
  const card = (tok: Token) => (
    <ZoneCard
      key={tok.id}
      token={tok}
      scene={scene}
      onTurn={onTurn.includes(tok.id)}
      draggable={!coarse() && free.includes(tok.id)}
      onPick={(additive) => pick(tok.id, additive)}
      onDown={(e) => press.down(e, tok.id)}
      onMenuKey={(el) => press.fromKey(el, tok.id)}
      onDragStart={(e) => startDrag(e, tok)}
      onDragEnd={endDrag}
    />
  );
  const measure = from ? from.x / ZONE_GRID.gridSize : null;

  return (
    <div
      ref={press.board}
      className="map-canvas zone-board"
      data-testid="zone-board"
      style={
        scene.mapAssetId
          ? ({ '--backdrop': `url("${assetUrl(scene.mapAssetId)}")` } as CSSProperties)
          : undefined
      }
      onKeyDown={press.onKeyDown}
      onPointerDown={(e) => press.down(e, null)}
      onPointerMove={press.move}
      onPointerUp={press.up}
      onPointerCancel={press.cancel}
      onContextMenu={(e) => e.preventDefault()}
      onClick={(e) => {
        // Neben die Karten getippt: Auswahl aufheben, wie auf der Karte.
        if (e.target instanceof Element && e.target.closest('button')) return;
        if (!press.spent() && !readOnly) useGame.getState().selectToken(null);
      }}
    >
      <div className="zone-list">
        {groups.map(({ zone, tokens: inside }, i) => {
          const before = groups[i - 1]?.zone;
          const guests = moving.filter((x) => !inside.includes(x));
          const target = over === zone.id && dragged.length > 0;
          return (
            <Fragment key={zone.id}>
              {before && (
                <div className="zone-gap" data-testid="zone-gap">
                  <span>{gapLabel(before.at, zone.at)}</span>
                </div>
              )}
              <section
                className={`zone${zone.hidden ? ' is-hidden' : ''}${target ? ' target' : ''}`}
                data-zone={zone.id}
                aria-label={zone.name}
                onDragOver={(e) => {
                  if (!ours(e)) return;
                  e.preventDefault();
                  setOver(zone.id);
                }}
                onDrop={(e) => {
                  if (!ours(e)) return;
                  e.preventDefault();
                  send(
                    dragged.flatMap((id) => tokens[id] ?? []),
                    zone,
                  );
                  endDrag();
                }}
              >
                <header>
                  <h3>
                    {zone.name}
                    {zone.hidden && <span className="badge">{t('zoneHidden')}</span>}
                  </h3>
                  {from && measure !== null && (
                    <span
                      className="zone-far"
                      title={t('zoneFrom', { name: from.name || '?' })}
                      data-testid="zone-distance"
                    >
                      {gapLabel(measure, zone.at)}
                    </span>
                  )}
                  <span className="zone-tools">
                    {!readOnly && <PickAll zone={zone} tokens={inside} />}
                    {isGm && <GmButtons scene={scene} zone={zone} />}
                    {guests.length > 0 && (
                      <button
                        type="button"
                        className="small"
                        aria-label={`${t('zoneMoveHere')}: ${zone.name}`}
                        title={guests.map((x) => x.name || '?').join(', ')}
                        onClick={() => {
                          arriving.current = guests[0]!.id;
                          send(guests, zone);
                        }}
                      >
                        {t('zoneMoveHere')}
                        {guests.length > 1 && ` (${guests.length})`}
                      </button>
                    )}
                  </span>
                </header>
                {inside.length > 0 ? (
                  <ul className="zone-cards">{inside.map(card)}</ul>
                ) : (
                  <p className="muted small">{t('zoneEmpty')}</p>
                )}
              </section>
            </Fragment>
          );
        })}
        {apart.length > 0 && (
          <section className="zone apart" aria-label={t('zoneApart')}>
            <header>
              <h3>{t('zoneApart')}</h3>
            </header>
            <p className="muted small">{t('zoneApartHint')}</p>
            <ul className="zone-cards">{apart.map(card)}</ul>
          </section>
        )}
      </div>
    </div>
  );
}

/** Am Finger gehört langes Drücken dem Menü; gezogen wird nur mit der Maus. */
const coarse = (): boolean => window.matchMedia?.('(pointer: coarse)').matches === true;
