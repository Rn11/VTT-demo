import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { t, type TextKey } from '../../i18n';
import { useMapMenu, type MapMenu as Menu, type MapMenuAction } from '../../lib/mapMenu';
import { sendMount } from '../../lib/carry';
import { shakerFor } from '../../lib/endings';
import { conditionKey } from '../../lib/rules';
import { send } from '../../lib/socket';
import { useGame } from '../../lib/store';
import { clickDoor, useDoorTool } from '../../lib/doorTool';
import { deleteGroup, groupSummary, updateGroup } from '../../lib/mapGroup';
import { countThings, toggleThing } from '../../lib/mapThings';
import { copyToClipboard } from '../../lib/tokenClipboard';
import { Icon, type IconName } from '../Icon';
import { introduceOrOpen } from '../Lore';
import { confirmDelete } from '../ui';
import { assetUrl } from '../../lib/api';
import { lookChoices } from '../../lib/looks';

/** Abstand zum Rand des Kartenfelds und (Touch) zum Finger. */
const EDGE_PX = 6;
const FINGER_PX = 14;

/** Wirken auf die ganze Auswahl: Anzahl steht am Eintrag. */
const GROUP_ACTIONS: ReadonlySet<MapMenuAction> = new Set([
  'copy',
  'hide',
  'show',
  'lock',
  'unlock',
  'delete',
]);

const ENTRIES: Record<MapMenuAction, { label: TextKey; icon: IconName }> = {
  edit: { label: 'editToken', icon: 'pencil' },
  hide: { label: 'mapMenuHide', icon: 'eyeOff' },
  show: { label: 'mapMenuShow', icon: 'eye' },
  lock: { label: 'mapMenuLock', icon: 'lock' },
  unlock: { label: 'mapMenuUnlock', icon: 'lock' },
  lightOn: { label: 'mapMenuLightOn', icon: 'candle' },
  lightOff: { label: 'mapMenuLightOff', icon: 'candle' },
  doorOpen: { label: 'doorOpen', icon: 'door' },
  doorClose: { label: 'doorClose', icon: 'door' },
  doorReveal: { label: 'doorReveal', icon: 'eye' },
  delete: { label: 'delete', icon: 'trash' },
  look: { label: 'mapMenuLook', icon: 'shuffle' },
  mount: { label: 'mapMenuMount', icon: 'horseshoe' },
  putOn: { label: 'mapMenuPutOn', icon: 'horseshoe' },
  carry: { label: 'mapMenuCarry', icon: 'people' },
  dismount: { label: 'mapMenuDismount', icon: 'horseshoe' },
  copy: { label: 'copy', icon: 'copy' },
  paste: { label: 'mapMenuPaste', icon: 'pin' },
  add: { label: 'mapMenuAdd', icon: 'select' },
  remove: { label: 'mapMenuRemove', icon: 'select' },
  introduce: { label: 'loreIntroduce', icon: 'people' },
  conditions: { label: 'mapMenuConditions', icon: 'book' },
  shake: { label: 'shakeAwake', icon: 'bell' },
  ping: { label: 'mapMenuPing', icon: 'bell' },
  wind: { label: 'mapMenuWind', icon: 'wind' },
};

/** Aktionen, die der Karte gehören (Einrasten, Senden). */
export interface MapMenuHandlers {
  paste(menu: Menu): void;
  ping(menu: Menu): void;
}

/** Rückfrage nennt eine einzelne Figur oder ein Objekt beim Namen, sonst die Anzahl. */
function deleteName({ targets, sceneId }: Menu): string {
  const { tokens, scenes } = useGame.getState();
  const names = targets.tokens.map((id) => tokens[id]?.name || '?');
  if (!countThings(targets)) return names.join(', ');
  const [prop] = targets.props;
  const only = names.length + countThings(targets) === 1 && prop;
  const name = only && scenes[sceneId]?.props.find((p) => p.id === prop)?.name;
  return name || groupSummary(targets);
}

/** Werkzeug mit dem gedrückten Objekt, Licht oder der Tür öffnen; Figuren stehen im Reiter „Szene“. */
function edit({ thing, doorId, sceneId }: Menu): void {
  const { setSidebarTab, setMapTool, selectProp, selectLight, scenes } = useGame.getState();
  if (doorId) {
    setMapTool('door');
    useDoorTool.getState().set({ selectedId: doorId });
  } else if (thing?.kind === 'props') {
    setMapTool('prop');
    selectProp(thing.id);
  } else if (thing) {
    setMapTool('light');
    selectLight(scenes[sceneId]?.lights.find((l) => l.id === thing.id) ?? null);
  } else setSidebarTab('scene');
}

/** Einträge einer Tür; false = Aktion gilt nicht der Tür. */
function runDoor(action: MapMenuAction, { doorId, sceneId }: Menu): boolean {
  const door = useGame.getState().scenes[sceneId]?.doors.find((d) => d.id === doorId);
  if (!door) return false;
  if (action === 'lock' || action === 'unlock')
    send({ type: 'door.update', sceneId, id: door.id, locked: action === 'lock' });
  else if (action === 'doorOpen' || action === 'doorClose' || action === 'doorReveal')
    clickDoor(sceneId, door);
  else if (action === 'delete') {
    if (confirmDelete(t('doorSelected')))
      send({ type: 'walls.update', sceneId, removeDoor: door.id });
  } else return false;
  return true;
}

/** Zur Auswahl oder heraus: gedrückte Figur, sonst Objekt oder Licht. */
function toggle({ tokenId, thing, before, picked, sceneId }: Menu): void {
  const { selectTokens, tokens } = useGame.getState();
  const rest = before.filter((id) => id !== tokenId);
  const next = tokenId && rest.length === before.length ? [...rest, tokenId] : rest;
  const things = thing ? toggleThing(picked, thing) : picked;
  // Inzwischen gelöschte Figuren nicht wieder auswählen.
  selectTokens(
    next.filter((id) => !!tokens[id]),
    { sceneId, ...things },
  );
}

function run(action: MapMenuAction, menu: Menu, map: MapMenuHandlers): void {
  const { tokens, openRules } = useGame.getState();
  const { sceneId, targets } = menu;
  if (menu.doorId && runDoor(action, menu)) return;
  if (action === 'copy') copyToClipboard(targets);
  else if (action === 'edit') edit(menu);
  else if (action === 'hide' || action === 'show')
    updateGroup(sceneId, targets, { hidden: action === 'hide' });
  else if (action === 'lock' || action === 'unlock')
    updateGroup(sceneId, targets, { locked: action === 'lock' });
  else if (action === 'lightOn' || action === 'lightOff')
    updateGroup(sceneId, { ...targets, tokens: [], props: [] }, { on: action === 'lightOn' });
  else if (action === 'delete') {
    if (!menu.doorId && confirmDelete(deleteName(menu))) deleteGroup(sceneId, targets);
  } else if (action === 'mount' || action === 'putOn') sendMount(menu.ride.mount, menu.tokenId);
  else if (action === 'carry') sendMount([menu.tokenId!], menu.ride.carryOn);
  else if (action === 'dismount') sendMount(menu.ride.dismount, null);
  else if (action === 'wind') send({ type: 'area.wind', sceneId });
  else if (action === 'paste') map.paste(menu);
  else if (action === 'add' || action === 'remove') toggle(menu);
  else if (action === 'introduce') {
    const token = tokens[menu.tokenId ?? ''];
    if (token) introduceOrOpen({ name: token.name, assetId: token.assetId });
  } else if (action === 'conditions') {
    const keys = (tokens[menu.tokenId ?? '']?.conditions ?? []).map(conditionKey);
    // Erst schließt das Menü und gibt den Fokus zurück, dann merkt ihn sich die Regelhilfe.
    requestAnimationFrame(() => openRules(keys));
  } else if (action === 'shake') {
    const as = shakerFor(tokens[menu.tokenId ?? '']);
    if (as) send({ type: 'condition.shake', as, targetId: menu.tokenId! });
  } else if (action === 'ping') map.ping(menu);
}

/** Kontextmenü der Karte: langes Drücken (Touch) oder Rechtsklick. */
export function MapMenu({ handlers }: { handlers: MapMenuHandlers }) {
  const menu = useMapMenu((s) => s.menu);
  return menu && <OpenMenu key={`${menu.x}|${menu.y}`} menu={menu} handlers={handlers} />;
}

/** Zweite Seite des Menüs: Bilder der gedrückten Figur. */
function LookItems({ tokenId, onDone }: { tokenId: string; onDone: () => void }) {
  const token = useGame((s) => s.tokens[tokenId]);
  const portrait = useGame((s) => s.characters[token?.characterId ?? '']?.portrait ?? null);
  return lookChoices(token, portrait).map(({ id, label, assetId, active }) => (
    <button
      key={id ?? ''}
      type="button"
      role="menuitemradio"
      aria-checked={active}
      onClick={() => {
        if (!active) send({ type: 'token.look', id: tokenId, look: id });
        onDone();
      }}
    >
      {assetId ? (
        <img src={assetUrl(assetId, true)} alt="" className="look-thumb" />
      ) : (
        <span className="look-thumb" />
      )}
      {label ?? t('lookBase')}
      {active && ' ✓'}
    </button>
  ));
}

function OpenMenu({ menu, handlers }: { menu: Menu; handlers: MapMenuHandlers }) {
  const ref = useRef<HTMLDivElement>(null);
  const close = useMapMenu((s) => s.close);
  const [looking, setLooking] = useState(false);
  const countOf = (action: MapMenuAction): number => {
    if (action === 'putOn') return menu.ride.mount.length;
    if (action === 'dismount') return menu.ride.dismount.length;
    if (action === 'lightOn' || action === 'lightOff') return menu.targets.lights.length;
    if (menu.doorId || !GROUP_ACTIONS.has(action)) return 1;
    const { tokens, props, lights } = menu.targets;
    // Lichter lassen sich weder verstecken noch sperren.
    const plain = action === 'copy' || action === 'delete' ? lights.length : 0;
    return tokens.length + props.length + plain;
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
  }, [menu, gap, looking]);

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
      {looking && menu.tokenId && <LookItems tokenId={menu.tokenId} onDone={close} />}
      {(looking ? [] : menu.actions).map((action) => (
        <button
          key={action}
          type="button"
          role="menuitem"
          onClick={() => {
            if (action === 'look') return setLooking(true);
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
