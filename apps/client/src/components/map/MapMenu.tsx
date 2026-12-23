import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { t, type TextKey } from '../../i18n';
import { useMapMenu, type MapMenu as Menu, type MapMenuAction } from '../../lib/mapMenu';
import { sendMount } from '../../lib/carry';
import { conditionKey } from '../../lib/rules';
import { send } from '../../lib/socket';
import { useGame } from '../../lib/store';
import { copyTokens } from '../../lib/tokenClipboard';
import { Icon, type IconName } from '../Icon';
import { confirmDelete } from '../ui';

/** Abstand zum Rand des Kartenfelds und (Touch) zum Finger. */
const EDGE_PX = 6;
const FINGER_PX = 14;

/** Wirken auf die ganze Auswahl: Anzahl steht am Eintrag. */
const GROUP_ACTIONS: ReadonlySet<MapMenuAction> = new Set(['copy', 'hide', 'show', 'delete']);

const ENTRIES: Record<MapMenuAction, { label: TextKey; icon: IconName }> = {
  edit: { label: 'editToken', icon: 'pencil' },
  hide: { label: 'mapMenuHide', icon: 'eyeOff' },
  show: { label: 'mapMenuShow', icon: 'eye' },
  delete: { label: 'delete', icon: 'trash' },
  mount: { label: 'mapMenuMount', icon: 'horseshoe' },
  putOn: { label: 'mapMenuPutOn', icon: 'horseshoe' },
  carry: { label: 'mapMenuCarry', icon: 'people' },
  dismount: { label: 'mapMenuDismount', icon: 'horseshoe' },
  copy: { label: 'copy', icon: 'copy' },
  paste: { label: 'mapMenuPaste', icon: 'pin' },
  add: { label: 'mapMenuAdd', icon: 'select' },
  remove: { label: 'mapMenuRemove', icon: 'select' },
  conditions: { label: 'mapMenuConditions', icon: 'book' },
  ping: { label: 'mapMenuPing', icon: 'bell' },
  wind: { label: 'mapMenuWind', icon: 'wind' },
};

/** Aktionen, die der Karte gehören (Einrasten, Senden). */
export interface MapMenuHandlers {
  paste(menu: Menu): void;
  ping(menu: Menu): void;
}

/** Alle ausgewählten Figuren für Spieler verstecken oder zeigen. */
function setHidden(hidden: boolean): void {
  const { selectedTokenIds, tokens } = useGame.getState();
  for (const id of selectedTokenIds)
    if (tokens[id] && tokens[id].hidden !== hidden) send({ type: 'token.update', id, hidden });
}

function deleteSelected(): void {
  const { selectedTokenIds, tokens } = useGame.getState();
  const doomed = selectedTokenIds.flatMap((id) => tokens[id] ?? []);
  if (!doomed.length || !confirmDelete(doomed.map((tok) => tok.name || '?').join(', '))) return;
  send({ type: 'token.deleteMany', ids: doomed.map((tok) => tok.id) });
}

function run(action: MapMenuAction, menu: Menu, map: MapMenuHandlers): void {
  const { selectTokens, setSidebarTab, tokens, openRules } = useGame.getState();
  // Inzwischen gelöschte Figuren nicht wieder auswählen.
  const select = (ids: readonly (string | null)[]) =>
    selectTokens(ids.filter((id): id is string => id !== null && !!tokens[id]));
  if (action === 'copy') copyTokens();
  else if (action === 'edit') setSidebarTab('scene');
  else if (action === 'hide' || action === 'show') setHidden(action === 'hide');
  else if (action === 'delete') deleteSelected();
  else if (action === 'mount' || action === 'putOn') sendMount(menu.ride.mount, menu.tokenId);
  else if (action === 'carry') sendMount([menu.tokenId!], menu.ride.carryOn);
  else if (action === 'dismount') sendMount(menu.ride.dismount, null);
  else if (action === 'wind') send({ type: 'area.wind', sceneId: menu.sceneId });
  else if (action === 'paste') map.paste(menu);
  else if (action === 'add') select([...menu.before, menu.tokenId]);
  else if (action === 'remove') select(menu.before.filter((id) => id !== menu.tokenId));
  else if (action === 'conditions') {
    const keys = (tokens[menu.tokenId ?? '']?.conditions ?? []).map(conditionKey);
    // Erst schließt das Menü und gibt den Fokus zurück, dann merkt ihn sich die Regelhilfe.
    requestAnimationFrame(() => openRules(keys));
  } else map.ping(menu);
}

/** Kontextmenü der Karte: langes Drücken (Touch) oder Rechtsklick. */
export function MapMenu({ handlers }: { handlers: MapMenuHandlers }) {
  const menu = useMapMenu((s) => s.menu);
  return menu && <OpenMenu key={`${menu.x}|${menu.y}`} menu={menu} handlers={handlers} />;
}

function OpenMenu({ menu, handlers }: { menu: Menu; handlers: MapMenuHandlers }) {
  const ref = useRef<HTMLDivElement>(null);
  const close = useMapMenu((s) => s.close);
  const selected = useGame((s) => s.selectedTokenIds.length);
  const countOf = (action: MapMenuAction): number => {
    if (action === 'putOn') return menu.ride.mount.length;
    if (action === 'dismount') return menu.ride.dismount.length;
    return GROUP_ACTIONS.has(action) ? selected : 1;
  };
  const gap = menu.touch ? FINGER_PX : 0;
  const [pos, setPos] = useState({ left: menu.x + gap, top: menu.y + gap });

  // Im Kartenfeld halten; passt es nicht neben den Finger, klappt es auf die andere Seite.
  useLayoutEffect(() => {
    const el = ref.current;
    const field = el?.parentElement;
    if (!el || !field) return;
    const fit = (p: number, size: number, max: number) => {
      const after = p + gap;
      const start = after + size + EDGE_PX <= max ? after : p - gap - size;
      return Math.max(EDGE_PX, Math.min(start, max - size - EDGE_PX));
    };
    setPos({
      left: fit(menu.x, el.offsetWidth, field.clientWidth),
      top: fit(menu.y, el.offsetHeight, field.clientHeight),
    });
    el.querySelector('button')?.focus({ preventScroll: true });
  }, [menu, gap]);

  // Nach dem Schließen bekommt das vorher benutzte Element den Fokus zurück.
  const [opener] = useState(() => document.activeElement);
  useEffect(
    () => () => {
      if (document.activeElement === document.body && opener instanceof HTMLElement)
        opener.focus({ preventScroll: true });
    },
    [opener],
  );

  useEffect(() => {
    const outside = (e: Event) => {
      if (!ref.current?.contains(e.target as Node)) close();
    };
    window.addEventListener('pointerdown', outside, true);
    window.addEventListener('wheel', outside, { capture: true, passive: true });
    window.addEventListener('resize', close);
    return () => {
      window.removeEventListener('pointerdown', outside, true);
      window.removeEventListener('wheel', outside, true);
      window.removeEventListener('resize', close);
    };
  }, [close]);

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape' || e.key === 'Tab') close();
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      const items = [...e.currentTarget.querySelectorAll('button')];
      const step = e.key === 'ArrowDown' ? 1 : -1;
      const at = items.indexOf(document.activeElement as HTMLButtonElement);
      items[(at + step + items.length) % items.length]?.focus();
    } else return;
    e.preventDefault();
    e.stopPropagation();
  };

  return (
    <div
      ref={ref}
      className="map-menu"
      role="menu"
      aria-label={t('mapMenu')}
      style={pos}
      onKeyDown={onKeyDown}
      onContextMenu={(e) => e.preventDefault()}
    >
      {menu.actions.map((action) => (
        <button
          key={action}
          type="button"
          role="menuitem"
          onClick={() => {
            run(action, menu, handlers);
            close();
          }}
        >
          <Icon name={ENTRIES[action].icon} /> {t(ENTRIES[action].label)}
          {countOf(action) > 1 && ` (${countOf(action)})`}
        </button>
      ))}
    </div>
  );
}
