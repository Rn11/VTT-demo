import { useMemo, useState } from 'react';
import {
  SRD_ATTRIBUTION,
  SRD_ATTRIBUTION_EN,
  SRD_LICENSE_URL,
  COMPENDIUM_SYSTEMS,
  adventureSystem,
  entryPortrait,
  type CompendiumEntry,
  type CompendiumKind,
  type CompendiumSystem,
} from '@vtt/shared';
import { useGame } from '../lib/store';
import {
  DRAG_MONSTER,
  entryName,
  filterEntries,
  SYSTEM_LABEL,
  portraitUrl,
} from '../lib/compendium';
import { assetUrl } from '../lib/api';
import { lang, t, type TextKey } from '../i18n';
import { CompendiumDetail } from './CompendiumDetail';
import { Icon } from './Icon';
import { CompendiumEditor, blankEntry } from './CompendiumEditor';

/** Höchstens so viele Treffer gleichzeitig anzeigen (Suche grenzt ein). */
const LIST_LIMIT = 150;

const KINDS: { kind: CompendiumKind; label: TextKey; gmOnly?: boolean }[] = [
  { kind: 'monster', label: 'compMonsters', gmOnly: true },
  { kind: 'item', label: 'compItems' },
  { kind: 'spell', label: 'compSpells' },
];

function Thumb({ e }: { e: CompendiumEntry }) {
  if (e.assetId) return <img className="comp-thumb" src={assetUrl(e.assetId, true)} alt="" />;
  const portrait = entryPortrait(e);
  if (portrait) return <img className="comp-thumb" src={portraitUrl(portrait)} alt="" />;
  return (
    <span className="comp-thumb comp-icon" aria-hidden="true">
      <Icon name={e.kind === 'item' ? 'shield' : 'sparkle'} />
    </span>
  );
}

/** Durchsuchbares Kompendium: Monster (nur SL), Gegenstände und Zauber. */
export function CompendiumPanel() {
  const isGm = useGame((s) => s.me?.role === 'gm');
  const customMap = useGame((s) => s.compendium);
  const kinds = KINDS.filter((k) => isGm || !k.gmOnly);
  const [chosen, setKind] = useState<CompendiumKind>('monster');
  const kind = kinds.some((k) => k.kind === chosen) ? chosen : kinds[0]!.kind;
  const [query, setQuery] = useState('');
  const [system, setSystem] = useState<CompendiumSystem | 'all'>('all');
  // System des Abenteuers (aus den Bögen): dessen Einträge stehen oben, nichts wird ausgeblendet.
  const characters = useGame((s) => s.characters);
  const advSystem = useMemo(() => adventureSystem(Object.values(characters)), [characters]);
  const [openId, setOpenId] = useState<string | null>(null);
  const [editing, setEditing] = useState<CompendiumEntry | null>(null);

  const custom = useMemo(() => Object.values(customMap), [customMap]);
  const all = useMemo(
    () => filterEntries(custom, kind, query, system, advSystem),
    [custom, kind, query, system, advSystem],
  );
  const shown = all.slice(0, LIST_LIMIT);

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
      <input
        type="search"
        value={query}
        placeholder={t('compSearch')}
        aria-label={t('compSearch')}
        onChange={(e) => setQuery(e.target.value)}
      />
      {kind === 'monster' && <p className="muted small">{t('compDragHint')}</p>}
      {all.length === 0 && <p className="muted">{t('compEmpty')}</p>}
      <ul className="comp-list">
        {shown.map((e) => {
          const open = e.id === openId;
          return (
            <li
              key={e.id}
              className={`comp-entry${open ? ' open' : ''}`}
              data-testid="comp-entry"
              draggable={isGm && !!entryPortrait(e)}
              onDragStart={(ev) => {
                ev.dataTransfer.setData(DRAG_MONSTER, e.id);
                ev.dataTransfer.effectAllowed = 'copy';
              }}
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
                  </span>
                  <span className="muted small">
                    {system === 'all' && e.system !== 'dnd5e' && `${SYSTEM_LABEL[e.system]} · `}
                    {e.meta}
                  </span>
                </span>
              </button>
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
      {editing && <CompendiumEditor entry={editing} onClose={() => setEditing(null)} />}
    </div>
  );
}
