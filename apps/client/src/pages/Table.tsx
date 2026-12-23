import { RulesDialog } from '../components/RulesDialog';
import { StageOverlay } from '../components/StageOverlay';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from 'react';
import { AUDIO_CHANNELS } from '@vtt/shared';
import { api, copyText, inviteUrl } from '../lib/api';
import { startAudio, useSound } from '../lib/audio';
import { startSfx } from '../lib/sfx';
import { startAlerts } from '../lib/alertCenter';
import { startKeepAwake } from '../lib/wakeLock';
import { AlertToasts } from '../components/AlertToasts';
import { AppSettings } from '../components/AppSettings';
import { ReadabilitySettings } from '../components/ReadabilitySettings';
import { useDice3D } from '../components/Dice3D';
import { navigate } from '../lib/router';
import { socket, send } from '../lib/socket';
import { incomingOffers } from '../lib/offers';
import { useSpectator } from '../lib/rights';
import { PreviewBar } from '../components/PreviewBar';
import { useGame, type SidebarTab } from '../lib/store';
import { t, type TextKey } from '../i18n';
import { MapView } from '../components/MapView';
import { LanguageToggle, Modal } from '../components/ui';
import { CHAT_INPUT_ID } from '../components/LogPanel';
import { SearchDialog } from '../components/SearchDialog';
import { Welcome } from '../components/Welcome';
import {
  historyKeyFor,
  isSearchKey,
  isTypingTarget,
  nextTabIndex,
  shortcutFor,
} from '../lib/shortcuts';
import { LogPanel } from '../components/LogPanel';
import { HandoutsPanel } from '../components/HandoutsPanel';
import { CharactersPanel } from '../components/CharactersPanel';
import { needsAnswer, needsVote } from '../lib/schedule';
import { PartyPanel } from '../components/PartyPanel';
import { AudioPanel } from '../components/AudioPanel';
import { ScenePanel } from '../components/ScenePanel';
import { NotesPanel } from '../components/NotesPanel';
import { PlayersPanel } from '../components/PlayersPanel';
import { CombatPanel } from '../components/CombatPanel';
import { TablesPanel } from '../components/TablesPanel';
import { ClocksBar } from '../components/ClocksBar';
import { PauseButton } from '../components/Pause';
import { SafetyBar, SafetyButton } from '../components/Safety';
import { GameTimeBar } from '../components/GameTimeBar';
import { Icon, type IconName } from '../components/Icon';
import { JournalPanel } from '../components/JournalPanel';
import { CompendiumPanel } from '../components/CompendiumPanel';
import { CompendiumDrop } from '../components/CompendiumDrop';

type Tab = SidebarTab;

const TABS: { id: Tab; label: TextKey; icon: IconName; gmOnly?: boolean; acting?: boolean }[] = [
  { id: 'log', label: 'tabLog', icon: 'scroll' },
  { id: 'combat', label: 'tabCombat', icon: 'swords' },
  { id: 'handouts', label: 'tabHandouts', icon: 'envelope' },
  { id: 'characters', label: 'tabCharacters', icon: 'shield' },
  { id: 'party', label: 'tabParty', icon: 'chest' },
  { id: 'journal', label: 'tabJournal', icon: 'book' },
  { id: 'compendium', label: 'tabCompendium', icon: 'books', acting: true },
  { id: 'audio', label: 'tabAudio', icon: 'music' },
  { id: 'scene', label: 'tabScene', icon: 'map', gmOnly: true },
  { id: 'notes', label: 'tabNotes', icon: 'quill', gmOnly: true },
  { id: 'tables', label: 'tabTables', icon: 'dice', gmOnly: true },
  { id: 'players', label: 'tabPlayers', icon: 'people', gmOnly: true },
];

function Errors() {
  const errors = useGame((s) => s.errors);
  const dismiss = useGame((s) => s.dismissError);
  useEffect(() => {
    if (errors.length === 0) return;
    const id = errors[0]!.id;
    const timer = setTimeout(() => dismiss(id), 5000);
    return () => clearTimeout(timer);
  }, [errors, dismiss]);
  return (
    <div className="toasts">
      {errors.map((e) => (
        <div key={e.id} className="toast error" role="alert" onClick={() => dismiss(e.id)}>
          {e.text}
        </div>
      ))}
    </div>
  );
}

function SoundButton() {
  const { enabled, blocked, enable } = useSound();
  const playing = useGame((s) =>
    AUDIO_CHANNELS.some((c) => Boolean(s.audio?.[c].playing && s.audio[c].assetId)),
  );
  if (enabled && !blocked) return null;
  return (
    <button
      type="button"
      className={playing ? 'attention' : 'secondary'}
      onClick={enable}
      title={t('soundOnHint')}
    >
      <Icon name="speaker" /> <span className="phone-label">{t('soundOn')}</span>
    </button>
  );
}

/** Selten genutztes (Tastenhilfe, Sprache) hinter einem Knopf, damit die Kopfzeile ruhig bleibt. */
function MoreMenu({ onHelp }: { onHelp: () => void }) {
  const [open, setOpen] = useState(false);
  const isGm = useGame((s) => s.me?.role === 'gm');
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      if (
        e instanceof KeyboardEvent ? e.key === 'Escape' : !ref.current?.contains(e.target as Node)
      )
        setOpen(false);
    };
    window.addEventListener('pointerdown', close);
    window.addEventListener('keydown', close);
    return () => {
      window.removeEventListener('pointerdown', close);
      window.removeEventListener('keydown', close);
    };
  }, [open]);
  return (
    <div className="more-menu" ref={ref}>
      <button
        type="button"
        className="icon-btn"
        aria-label={t('moreMenu')}
        title={t('moreMenu')}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <Icon name="more" size={20} />
      </button>
      {open && (
        <div className="more-panel">
          <button
            type="button"
            className="secondary small"
            onClick={() => {
              // Das Menü verschwindet: Fokus auf seinen Knopf, dorthin kehrt der Dialog zurück.
              ref.current?.querySelector('button')?.focus();
              setOpen(false);
              useGame.getState().openRules();
            }}
          >
            <Icon name="book" /> {t(isGm ? 'rulesScreen' : 'rulesTitle')}
          </button>
          <button
            type="button"
            className="secondary small"
            onClick={() => {
              setOpen(false);
              onHelp();
            }}
          >
            <Icon name="keyboard" /> {t('keysButton')}
          </button>
          <LanguageToggle />
          <ReadabilitySettings />
          <AppSettings />
        </div>
      )}
    </div>
  );
}

/** Zuschauer (Bildschirm am Tisch, Stream): Rolle anzeigen, Karte auf ganze Breite schalten. */
function SpectatorControls({ wide, onWide }: { wide: boolean; onWide: (on: boolean) => void }) {
  return (
    <>
      <span className="badge" title={t('spectatorHint')} data-testid="spectator-badge">
        <Icon name="eye" /> <span className="phone-label">{t('spectator')}</span>
      </span>
      <button
        type="button"
        className="secondary small"
        aria-pressed={wide}
        onClick={() => onWide(!wide)}
      >
        {t('mapOnly')}
      </button>
    </>
  );
}

function TopBar({
  onHelp,
  onSearch,
  extra,
}: {
  onHelp: () => void;
  onSearch: () => void;
  extra?: ReactNode;
}) {
  const adventure = useGame((s) => s.adventure);
  const me = useGame((s) => s.me);
  const players = useGame((s) => s.players);
  const online = useGame((s) => s.online);
  const scenes = useGame((s) => s.scenes);
  const viewSceneId = useGame((s) => s.viewSceneId);
  const status = useGame((s) => s.status);
  const [copied, setCopied] = useState(false);
  const isGm = me?.role === 'gm';
  const preview = me?.preview;
  const active = adventure?.activeSceneId ? scenes[adventure.activeSceneId] : undefined;
  const viewing = viewSceneId ? scenes[viewSceneId] : undefined;

  return (
    <header className="topbar">
      {isGm && (
        <button
          type="button"
          className="icon-btn"
          aria-label={t('back')}
          title={t('back')}
          onClick={() => navigate('/')}
        >
          <Icon name="back" size={18} />
        </button>
      )}
      <h1 className="adv-name">{adventure?.name}</h1>
      {/* Am Handy eigene, wischbare zweite Zeile; sonst liegt alles in einer (display: contents). */}
      <div className="topbar-status">
        {isGm ? (
          <span className="scene-info">
            {viewing && viewing.id !== active?.id && (
              <span className="badge warn">{t('viewing', { name: viewing.name })}</span>
            )}
            {active && (
              <span className="muted scene-live" title={t('playersSee', { name: active.name })}>
                <Icon name="eye" /> {active.name}
              </span>
            )}
            {viewing && viewing.id !== active?.id && (
              <button
                type="button"
                className="small"
                onClick={() => send({ type: 'scene.activate', id: viewing.id })}
              >
                {t('showToPlayers')}
              </button>
            )}
          </span>
        ) : (
          <span className="muted scene-live">{active?.name}</span>
        )}
        <GameTimeBar />
        {isGm && <PauseButton />}
        <span className="grow" />
        {status === 'offline' && <span className="badge warn">{t('offline')}</span>}
        <ul className="presence" aria-label={t('tabPlayers')}>
          <li
            className={online.includes('gm') ? 'on' : 'off'}
            title={`${t('gm')} – ${online.includes('gm') ? t('online') : t('offlineShort')}`}
          >
            <span className="dot" style={{ background: '#c9a0ff' }} /> {t('gm')}
          </li>
          {Object.values(players).map((p) => (
            <li
              key={p.id}
              className={online.includes(p.id) ? 'on' : 'off'}
              title={`${online.includes(p.id) ? t('online') : t('offlineShort')}${p.spectator ? ` · ${t('spectator')}` : ''}`}
            >
              <span className="dot" style={{ background: p.color }} /> {p.name}
              {p.spectator && (
                <>
                  <Icon name="eye" size={14} />
                  <span className="sr-only">{t('spectator')}</span>
                </>
              )}
              {me?.playerId === p.id && !preview ? ` ${t('youSuffix')}` : ''}
            </li>
          ))}
        </ul>
      </div>
      <SoundButton />
      {isGm && adventure?.inviteToken && (
        <button
          type="button"
          className="secondary small"
          title={t('copyInvite')}
          onClick={() => {
            void copyText(inviteUrl(adventure.inviteToken!));
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          }}
        >
          <Icon name="link" />{' '}
          <span className={copied ? undefined : 'wide-label'}>
            {copied ? t('copied') : t('invite')}
          </span>
        </button>
      )}
      {extra}
      {!isGm && <SafetyButton />}
      <button
        type="button"
        className="icon-btn"
        aria-label={t('searchOpen')}
        title={`${t('searchOpen')} (${t('searchKeys')})`}
        onClick={onSearch}
      >
        <Icon name="search" size={20} />
      </button>
      <MoreMenu onHelp={onHelp} />
    </header>
  );
}

function ShortcutsHelp({ onClose, onTour }: { onClose: () => void; onTour: () => void }) {
  const spectator = useSpectator();
  const rows: [string, TextKey][] = [
    ['1 – 9', 'keysTabs'],
    ['← → Home End', 'keysTabArrows'],
    ['Umschalt+1 – 0', 'keysMacros'],
    ['Umschalt+A – Z', 'keysSounds'],
    ['/', 'keysChat'],
    ['Strg+K', 'keysSearch'],
    ['Strg+Z / Strg+Y', 'keysUndo'],
    ['Umschalt+Ziehen', 'keysLasso'],
    ['Strg+C / Strg+V', 'keysCopy'],
    ['Z', 'keysPointer'],
    ['?', 'keysHelp'],
    ['Esc', 'keysEscape'],
    ['Enter', 'keysEnter'],
  ];
  return (
    <Modal title={t('keysTitle')} onClose={onClose}>
      <dl className="keys-list">
        {rows.map(([k, label]) => (
          <div key={label}>
            <dt>
              <kbd>{k}</kbd>
            </dt>
            <dd>{t(label)}</dd>
          </div>
        ))}
      </dl>
      {!spectator && (
        <button type="button" className="secondary small" onClick={onTour}>
          {t('keysTour')}
        </button>
      )}
    </Modal>
  );
}

const focusChat = () =>
  requestAnimationFrame(() => document.getElementById(CHAT_INPUT_ID)?.focus());

function Sidebar({
  onHelp,
  tour,
  onTourDone,
}: {
  onHelp: () => void;
  tour: boolean;
  onTourDone: () => void;
}) {
  const isGm = useGame((s) => s.me?.role === 'gm');
  const unseen = useGame((s) => s.unseenHandouts.length);
  const openAnswer = useGame(
    (s) => needsAnswer(s.schedule, s.me, Date.now()) || needsVote(s.sessionPoll, s.me, Date.now()),
  );
  const offered = useGame((s) => incomingOffers(s).length);
  const partyOpen = offered + (openAnswer ? 1 : 0);
  const chosen = useGame((s) => s.sidebarTab);
  const setTab = useGame((s) => s.setSidebarTab);
  const spectator = useSpectator();
  const tabs = useMemo(
    () => TABS.filter((x) => (isGm || !x.gmOnly) && !(spectator && x.acting)),
    [isGm, spectator],
  );
  const tab: Tab = tabs.some((x) => x.id === chosen) ? chosen : 'log';

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.isComposing) return;
      const info = {
        key: e.key,
        ctrlKey: e.ctrlKey,
        altKey: e.altKey,
        metaKey: e.metaKey,
        typing: isTypingTarget(e.target),
      };
      const modal = document.querySelector('[aria-modal="true"]');
      const step = isGm && !modal ? historyKeyFor({ ...info, shiftKey: e.shiftKey }) : null;
      if (step) {
        e.preventDefault();
        send({ type: step === 'undo' ? 'history.undo' : 'history.redo' });
        return;
      }
      const s = shortcutFor(info);
      if (!s || modal) return;
      if (s.kind === 'tab') {
        const target = tabs[s.index];
        if (!target) return;
        setTab(target.id);
      } else if (s.kind === 'help') onHelp();
      else {
        setTab('log');
        focusChat();
      }
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [tabs, onHelp, setTab, isGm]);

  const onTabKey = (e: ReactKeyboardEvent, index: number) => {
    const next = nextTabIndex(e.key, index, tabs.length);
    if (next === null) return;
    e.preventDefault();
    setTab(tabs[next]!.id);
    document.getElementById(`tab-${tabs[next]!.id}`)?.focus();
  };

  return (
    <aside className="sidebar">
      <div className="tabs" role="tablist" aria-label={t('tabsLabel')}>
        {tabs.map((x, i) => (
          <button
            key={x.id}
            id={`tab-${x.id}`}
            type="button"
            role="tab"
            aria-selected={tab === x.id}
            aria-controls="tab-panel"
            tabIndex={tab === x.id ? 0 : -1}
            title={`${t(x.label)} (${i + 1})`}
            className={tab === x.id ? 'active' : ''}
            onClick={() => setTab(x.id)}
            onKeyDown={(e) => onTabKey(e, i)}
          >
            <span className="tab-icon" aria-hidden="true">
              <Icon name={x.icon} />
            </span>
            <span className="tab-label">{t(x.label)}</span>
            {x.id === 'handouts' && unseen > 0 && tab !== 'handouts' && (
              <span className="badge">{unseen}</span>
            )}
            {x.id === 'party' && partyOpen > 0 && tab !== 'party' && (
              <span className="badge" title={t(offered > 0 ? 'offersTitle' : 'sessionAnswerOpen')}>
                {partyOpen}
              </span>
            )}
          </button>
        ))}
      </div>
      {!spectator && <Welcome forceOpen={tour} onClose={onTourDone} />}
      <div
        className="tab-body"
        role="tabpanel"
        id="tab-panel"
        tabIndex={0}
        aria-labelledby={`tab-${tab}`}
      >
        {tab === 'log' && <LogPanel />}
        {tab === 'combat' && <CombatPanel />}
        {tab === 'handouts' && <HandoutsPanel />}
        {tab === 'characters' && <CharactersPanel />}
        {tab === 'party' && <PartyPanel />}
        {tab === 'journal' && <JournalPanel />}
        {tab === 'compendium' && <CompendiumPanel />}
        {tab === 'audio' && <AudioPanel />}
        {tab === 'scene' && isGm && <ScenePanel />}
        {tab === 'notes' && isGm && <NotesPanel />}
        {tab === 'tables' && isGm && <TablesPanel />}
        {tab === 'players' && isGm && <PlayersPanel />}
      </div>
    </aside>
  );
}

export function TablePage({ adventureId }: { adventureId: string }) {
  const status = useGame((s) => s.status);
  const name = useGame((s) => s.adventure?.name);
  const [access, setAccess] = useState<'checking' | 'ok' | 'denied'>('checking');
  const [help, setHelp] = useState(false);
  const openHelp = useCallback(() => setHelp(true), []);
  const [tour, setTour] = useState(false);
  // „Nur Karte“ gehört zur Zuschauerrolle; die Spieleransicht hat ihre eigene Leiste.
  const spectator = useGame((s) => s.me?.spectator === true);
  const preview = useGame((s) => s.me?.preview);
  const [wide, setWide] = useState(false);
  const [searching, setSearching] = useState(false);
  const openSearch = useCallback(() => setSearching(true), []);
  // Verweis im Text angeklickt: Das Ziel liegt in der Seitenleiste.
  const revealing = useGame((s) => s.reveal !== null);
  useEffect(() => {
    if (revealing) setWide(false);
  }, [revealing]);
  const online = access === 'ok' && (status === 'online' || status === 'offline');
  const endTour = useCallback(() => setTour(false), []);

  useEffect(() => {
    let alive = true;
    void api
      .get<{ role: string | null }>(`/api/adventures/${adventureId}/access`)
      .then((r) => alive && setAccess(r.role ? 'ok' : 'denied'))
      .catch(() => alive && setAccess('denied'));
    return () => {
      alive = false;
    };
  }, [adventureId]);

  useEffect(() => {
    if (access !== 'ok') return;
    useGame.getState().reset();
    socket.connect(adventureId);
    const stopAudio = startAudio();
    const stopSfx = startSfx(() => useDice3D.getState().on);
    const stopAlerts = startAlerts();
    const stopKeepAwake = startKeepAwake();
    return () => {
      socket.disconnect();
      stopAudio();
      stopSfx();
      stopAlerts();
      stopKeepAwake();
      useGame.getState().reset();
    };
  }, [access, adventureId]);

  useEffect(() => {
    if (!online) return;
    const onKey = (e: KeyboardEvent) => {
      if (!isSearchKey(e)) return;
      // Immer abfangen: sonst springt der Browser in seine eigene Suchleiste.
      e.preventDefault();
      if (!document.querySelector('[aria-modal="true"]')) openSearch();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [online, openSearch]);

  useEffect(() => {
    document.title = name ? `${name} – ${t('appName')}` : t('appName');
  }, [name]);

  if (access === 'denied' || status === 'denied')
    return <div className="center-msg">{t('noAccess')}</div>;
  if (status === 'gone') return <div className="center-msg">{t('adventureGone')}</div>;
  if (status === 'kicked') return <div className="center-msg">{t('kicked')}</div>;
  if (access === 'checking' || status === 'idle' || status === 'connecting')
    return <div className="center-msg">{t('connecting')}</div>;

  return (
    <div className={preview ? 'table previewing' : 'table'}>
      <PreviewBar />
      <SafetyBar />
      <TopBar
        onHelp={openHelp}
        onSearch={openSearch}
        extra={spectator && <SpectatorControls wide={wide} onWide={setWide} />}
      />
      <main className="table-main">
        {/* Neu aufbauen beim Wechsel der Sicht: Karte und Ebenen merken sich die Rolle. */}
        <MapView key={preview ?? 'own'} />
        <ClocksBar />
        {!(spectator && wide) && (
          <Sidebar
            key={`side-${preview ?? 'own'}`}
            onHelp={openHelp}
            tour={tour}
            onTourDone={endTour}
          />
        )}
      </main>
      <CompendiumDrop />
      <StageOverlay />
      <RulesDialog />
      {help && (
        <ShortcutsHelp
          onClose={() => setHelp(false)}
          onTour={() => {
            setHelp(false);
            setTour(true);
          }}
        />
      )}
      {searching && (
        // Treffer liegen in der Seitenleiste: „Nur Karte“ dafür beenden.
        <SearchDialog onClose={() => setSearching(false)} onOpen={() => setWide(false)} />
      )}
      <AlertToasts />
      <Errors />
    </div>
  );
}
