import { useMemo, useState, type PointerEvent as ReactPointerEvent } from 'react';
import {
  SRD_ATTRIBUTION,
  SRD_ATTRIBUTION_EN,
  SRD_LICENSE_URL,
  COMPENDIUM_SYSTEMS,
  EDITIONS,
  adventureSystem,
  entryPortrait,
  inEdition,
  type CompendiumEntry,
  type CompendiumKind,
  type CompendiumSystem,
  type Edition,
  type MonsterFilter,
} from '@vtt/shared';
import { useGame } from '../lib/store';
import { editionOf } from '../lib/edition';
import { useReveal, scrollToItem } from '../lib/reveal';
import {
  droppableCharacters,
  entryName,
  findCompendiumEntry,
  filterEntries,
  SYSTEM_LABEL,
  portraitUrl,
} from '../lib/compendium';
import { assetUrl } from '../lib/api';
import { lang, t, type TextKey } from '../i18n';
import { CompendiumDetail } from './CompendiumDetail';
import { Icon } from './Icon';
import { MonsterFilterBar } from './MonsterFilterBar';
import { CompendiumEditor, blankEntry } from './CompendiumEditor';
import { MonsterRefresh } from './MonsterRefresh';
import { CompendiumMaterial } from './CompendiumMaterial';
import { StatblockImport } from './StatblockImport';
import { DRAG_THRESHOLD, beginCompendiumDrag, type DropTarget } from '../lib/compendiumDrag';

/** Kein Filter nach Kreaturenart/HG. */
const NO_FILTER: MonsterFilter = {};

/** Höchstens so viele Treffer gleichzeitig anzeigen (Suche grenzt ein). */
const LIST_LIMIT = 150;

const KINDS: { kind: CompendiumKind; label: TextKey; gmOnly?: boolean }[] = [
  { kind: 'monster', label: 'compMonsters', gmOnly: true },
  { kind: 'item', label: 'compItems' },
  { kind: 'spell', label: 'compSpells' },
];

function Thumb({ e }: { e: CompendiumEntry }) {
  if (e.assetId)
    return <img className="comp-thumb" src={assetUrl(e.assetId, true)} alt="" draggable={false} />;
  const portrait = entryPortrait(e);
  if (portrait)
    return <img className="comp-thumb" src={portraitUrl(portrait)} alt="" draggable={false} />;
  return (
    <span className="comp-thumb comp-icon" aria-hidden="true">
      <Icon name={e.kind === 'item' ? 'shield' : 'sparkle'} />
    </span>
  );
}

/** Rückmeldung nach dem Ablegen. */
function doneText(e: CompendiumEntry, target: DropTarget): string {
  return target.kind === 'map'
    ? t('compMonsterPlaced', { item: entryName(e) })
    : t('compGiven', { item: entryName(e), name: target.name });
}

/** Nach einem Ziehen den Klick beim Loslassen schlucken (sonst klappt die Zeile auf/zu). */
function suppressNextClick(): void {
  const swallow = (c: MouseEvent) => c.stopPropagation();
  window.addEventListener('click', swallow, { capture: true, once: true });
  window.addEventListener(
    'pointerup',
    () => setTimeout(() => window.removeEventListener('click', swallow, { capture: true })),
    { once: true },
  );
}

/**
 * Zeiger-Druck auf eine Zeile: am Griff sofort ziehen (auch Touch), sonst mit der Maus erst ab
 * ein paar Pixeln Weg (ein Klick klappt weiter auf).
 */
function onEntryPointerDown(ev: ReactPointerEvent, e: CompendiumEntry): void {
  if (ev.button !== 0) return;
  const start = { x: ev.clientX, y: ev.clientY, pointerId: ev.pointerId };
  const go = () => beginCompendiumDrag(e, start, (target) => doneText(e, target));
  if ((ev.target as Element).closest('.comp-grip')) {
    ev.preventDefault();
    go();
    return;
  }
  if (ev.pointerType !== 'mouse') return;
  const move = (m: PointerEvent) => {
    if (m.pointerId !== start.pointerId) return;
    if (!(m.buttons & 1)) return stop();
    if (Math.hypot(m.clientX - start.x, m.clientY - start.y) < DRAG_THRESHOLD) return;
    stop();
    suppressNextClick();
    go();
  };
  const stop = () => {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', stop);
    window.removeEventListener('pointercancel', stop);
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', stop);
  window.addEventListener('pointercancel', stop);
}

/** Durchsuchbares Kompendium: Monster (nur SL), Gegenstände und Zauber. */
/** Untertitel in Teilen: Umbruch nur zwischen den Teilen („SAN-Verlust 1/1W6“ bleibt ganz). */
function metaParts(e: CompendiumEntry, withSystem: boolean): string[] {
  const parts = e.meta ? e.meta.split(' · ') : [];
  return withSystem && e.system !== 'dnd5e' ? [SYSTEM_LABEL[e.system], ...parts] : parts;
}

export function CompendiumPanel() {
  const isGm = useGame((s) => s.me?.role === 'gm');
  const customMap = useGame((s) => s.compendium);
  const kinds = KINDS.filter((k) => isGm || !k.gmOnly);
  const [chosen, setKind] = useState<CompendiumKind>('monster');
  const kind = kinds.some((k) => k.kind === chosen) ? chosen : kinds[0]!.kind;
  const [query, setQuery] = useState('');
  const [system, setSystem] = useState<CompendiumSystem | 'all'>('all');
  const [monsterFilter, setMonsterFilter] = useState<MonsterFilter>(NO_FILTER);
  // Kreaturenart und HG gibt es nur bei D&D-Werten.
  const filterable = kind === 'monster' && (system === 'all' || system === 'dnd5e');
  const activeFilter = filterable ? monsterFilter : NO_FILTER;
  // Regelstand: folgt dem Abenteuer, bis jemand anders wählt.
  const advEdition = useGame(editionOf);
  const [pickedEdition, setEdition] = useState<Edition | 'all' | null>(null);
  const edition = pickedEdition ?? advEdition;
  const editionable = system === 'all' || system === 'dnd5e';
  // System des Abenteuers (aus den Bögen): dessen Einträge stehen oben, nichts wird ausgeblendet.
  const characters = useGame((s) => s.characters);
  const advSystem = useMemo(() => adventureSystem(Object.values(characters)), [characters]);
  const [openId, setOpenId] = useState<string | null>(null);
  const [editing, setEditing] = useState<CompendiumEntry | null>(null);
  const [pasting, setPasting] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [material, setMaterial] = useState(false);

  useReveal('compendium', (id) => {
    const e = findCompendiumEntry(id);
    if (!e) return;
    setKind(e.kind);
    setSystem('all');
    setMonsterFilter(NO_FILTER);
    setEdition(inEdition(e, advEdition) ? null : 'all');
    setQuery(entryName(e));
    setOpenId(id);
    scrollToItem(id);
  });

  const custom = useMemo(() => Object.values(customMap), [customMap]);
  const all = useMemo(
    () =>
      filterEntries(custom, kind, query, {
        system,
        prefer: advSystem,
        monster: activeFilter,
        edition: edition === 'all' ? undefined : edition,
        preferEdition: advEdition,
      }),
    [custom, kind, query, system, advSystem, activeFilter, edition, advEdition],
  );
  const shown = all.slice(0, LIST_LIMIT);
  const me = useGame((s) => s.me);
  const hasSheets = useMemo(
    () => droppableCharacters({ me, characters }).length > 0,
    [me, characters],
  );
  /** Darf der Eintrag gezogen werden? Monster nur SL (mit Porträt), sonst nur mit eigenem Bogen. */
  const canDrag = (e: CompendiumEntry) =>
    e.kind === 'monster' ? isGm && !!entryPortrait(e) : hasSheets;

  return (
    <div className="panel compendium" data-testid="compendium">
      <div className="row comp-kinds" role="group" aria-label={t('compKind')}>
        {kinds.map((k) => (
          <button
            key={k.kind}
            type="button"
            className={k.kind === kind ? 'small' : 'small secondary'}
            aria-pressed={k.kind === kind}
            onClick={() => setKind(k.kind)}
          >
            {t(k.label)}
          </button>
        ))}
        {isGm && (
          <button
            type="button"
            className="small link"
            onClick={() =>
              setEditing(blankEntry(kind, system !== 'all' ? system : (advSystem ?? 'dnd5e')))
            }
          >
            + {t('compNew')}
          </button>
        )}
        {isGm && (
          <button type="button" className="small link" onClick={() => setPasting(true)}>
            {t('statblockImport')}
          </button>
        )}
        {isGm && kind === 'monster' && (
          <button type="button" className="small link" onClick={() => setRefreshing(true)}>
            {t('refreshOpen')}
          </button>
        )}
        {isGm && (
          <button type="button" className="small link" onClick={() => setMaterial(true)}>
            {t('material')}
          </button>
        )}
      </div>
      <select
        value={system}
        aria-label={t('compSystem')}
        onChange={(e) => setSystem(e.target.value as CompendiumSystem | 'all')}
      >
        <option value="all">{t('compAllSystems')}</option>
        {COMPENDIUM_SYSTEMS.map((s) => (
          <option key={s} value={s}>
            {SYSTEM_LABEL[s]}
          </option>
        ))}
      </select>
      {editionable && (
        <select
          value={edition}
          aria-label={t('edition')}
          onChange={(e) => setEdition(e.target.value as Edition | 'all')}
        >
          {EDITIONS.map((x) => (
            <option key={x} value={x}>
              {t('editionName', { edition: x })}
            </option>
          ))}
          <option value="all">{t('compAllEditions')}</option>
        </select>
      )}
      {filterable && <MonsterFilterBar value={monsterFilter} onChange={setMonsterFilter} />}
      <input
        type="search"
        value={query}
        placeholder={t('compSearch')}
        aria-label={t('compSearch')}
        onChange={(e) => setQuery(e.target.value)}
      />
      {kind === 'monster' && <p className="muted small">{t('compDragHint')}</p>}
      {kind !== 'monster' && hasSheets && <p className="muted small">{t('compDragItemHint')}</p>}
      {all.length === 0 && <p className="muted">{t('compEmpty')}</p>}
      <ul className="comp-list">
        {shown.map((e) => {
          const open = e.id === openId;
          return (
            <li
              key={e.id}
              className={`comp-entry${open ? ' open' : ''}`}
              data-testid="comp-entry"
              data-item-id={e.id}
              data-drag={canDrag(e) || undefined}
              onPointerDown={canDrag(e) ? (ev) => onEntryPointerDown(ev, e) : undefined}
            >
              <button
                type="button"
                className="comp-head"
                aria-expanded={open}
                onClick={() => setOpenId(open ? null : e.id)}
              >
                <Thumb e={e} />
                <span className="grow stack tight">
                  <span className="comp-name">
                    {entryName(e)}
                    {e.source === 'custom' && (
                      <span className="badge" title={t('compCustom')}>
                        ★
                      </span>
                    )}
                    {e.edition && edition !== advEdition && (
                      <span
                        className="badge edition"
                        title={t('editionName', { edition: e.edition })}
                      >
                        {e.edition}
                      </span>
                    )}
                  </span>
                  <span className="muted small comp-meta">
                    {metaParts(e, system === 'all').map((part, i) => (
                      <span key={i}>{part}</span>
                    ))}
                  </span>
                </span>
              </button>
              {canDrag(e) && (
                <span
                  className="comp-grip"
                  data-testid="comp-grip"
                  title={t('compDragHandle', { name: entryName(e) })}
                  aria-hidden="true"
                >
                  ⠿
                </span>
              )}
              {open && <CompendiumDetail entry={e} onEdit={setEditing} />}
            </li>
          );
        })}
      </ul>
      {all.length > shown.length && (
        <p className="muted small">{t('compShowing', { n: shown.length, total: all.length })}</p>
      )}
      <p className="muted small comp-attribution">
        {lang === 'de' ? SRD_ATTRIBUTION : SRD_ATTRIBUTION_EN}{' '}
        <a href={SRD_LICENSE_URL} target="_blank" rel="noopener noreferrer">
          CC BY 4.0
        </a>{' '}
        {t('compOwnContent')}
      </p>
      {pasting && <StatblockImport kind={kind} onClose={() => setPasting(false)} />}
      {material && <CompendiumMaterial onClose={() => setMaterial(false)} />}
      {refreshing && <MonsterRefresh onClose={() => setRefreshing(false)} />}
      {editing && <CompendiumEditor entry={editing} onClose={() => setEditing(null)} />}
    </div>
  );
}
