import { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { LORE_KINDS, fold, type LoreEntry } from '@vtt/shared';
import { assetUrl } from '../lib/api';
import {
  LORE_ICON,
  findLore,
  introduce,
  loreDraft,
  sortLore,
  type LoreDraft,
  type LoreSource,
} from '../lib/lore';
import { plainText } from '../lib/markdown';
import { send } from '../lib/socket';
import { useGame } from '../lib/store';
import { t } from '../i18n';
import { FolderList } from './Folders';
import { Icon } from './Icon';
import { LoreDialog } from './LoreDialog';
import { NewLoreDialog } from './LoreEditor';
import { Section } from './ui';

/** Ab so vielen Einträgen gibt es ein Suchfeld. */
const FILTER_FROM = 8;

const openLore = (id: string) => useGame.getState().revealItem({ tab: 'journal', id });

/** Person den Spielern vorstellen; ist sie schon bekannt, ihren Eintrag aufschlagen. */
export function introduceOrOpen(source: LoreSource): void {
  const { lore } = useGame.getState();
  const msg = introduce(lore, source);
  if (msg) send(msg);
  else openLore(findLore(lore, source.name)!.id);
}

/** Knopf im Gespräch (nur SL). */
export function IntroduceButton({ source }: { source: LoreSource }) {
  const known = useGame((s) => findLore(s.lore, source.name)?.shown === true);
  return (
    <button
      type="button"
      className="small secondary"
      title={t(known ? 'loreKnownHint' : 'loreIntroduceHint', { name: source.name })}
      onClick={() => introduceOrOpen(source)}
    >
      {t(known ? 'loreKnown' : 'loreIntroduce')}
    </button>
  );
}

/**
 * Handout ins Verzeichnis (nur SL): vorbelegtes Fenster, denn es kann Person oder Ort zeigen.
 * Aufgedeckt vorbelegt nur für die, die das Handout schon kennen (`share`).
 */
export function LoreFromHandout({
  source,
  share,
}: {
  source: LoreSource;
  share: Pick<LoreEntry, 'shown' | 'playerIds'>;
}) {
  const known = useGame((s) => findLore(s.lore, source.name)?.id);
  const [draft, setDraft] = useState<LoreDraft | null>(null);
  return (
    <>
      <button
        type="button"
        className="link"
        onClick={() => (known ? openLore(known) : setDraft(loreDraft('person', source, share)))}
      >
        {t(known ? 'loreKnown' : 'loreFromHandout')}
      </button>
      {/* Außerhalb der Karte: Verdeckte Handouts sind durchscheinend und lägen sonst darüber. */}
      {draft &&
        createPortal(<NewLoreDialog draft={draft} onClose={() => setDraft(null)} />, document.body)}
    </>
  );
}

/** Wem der Eintrag bekannt ist, wenn nicht allen; ein Spieler erfährt nur, dass es nicht alle sind. */
function useSharedWith(entry: LoreEntry): string | null {
  const isGm = useGame((s) => s.me?.role === 'gm');
  const names = useGame((s) => entry.playerIds.map((id) => s.players[id]?.name ?? '?').join(', '));
  if (entry.shown) return null;
  if (!isGm) return t('loreNotAll');
  return names ? t('loreOnly', { names }) : t('loreHidden');
}

function LoreCard({
  entry,
  fresh,
  onOpen,
}: {
  entry: LoreEntry;
  fresh: boolean;
  onOpen: () => void;
}) {
  const sharedWith = useSharedWith(entry);
  const isGm = useGame((s) => s.me?.role === 'gm');
  const covered = isGm && !entry.shown && entry.playerIds.length === 0;
  const place = useGame((s) => (entry.placeId ? s.lore[entry.placeId]?.name : undefined));
  return (
    <li
      className={covered ? 'card clickable covered' : 'card clickable'}
      data-testid="lore"
      onClick={onOpen}
    >
      {entry.assetId ? (
        <img src={assetUrl(entry.assetId, true)} alt="" className="thumb-small" loading="lazy" />
      ) : (
        <span className="muted" aria-hidden="true">
          <Icon name={LORE_ICON[entry.kind]} size={24} />
        </span>
      )}
      <div className="grow">
        <button type="button" className="link lore-name">
          {entry.name}
        </button>{' '}
        {fresh && <span className="badge">{t('newBadge')}</span>}
        {sharedWith && <small className="muted">{sharedWith}</small>}
        {place && <small className="muted"> {place}</small>}
        {entry.line && <p className="muted clamp">{plainText(entry.line)}</p>}
      </div>
    </li>
  );
}

const matches = (e: LoreEntry, lore: Record<string, LoreEntry>, words: string[]): boolean => {
  const hay = fold(`${e.name} ${e.line} ${e.folder} ${(e.placeId && lore[e.placeId]?.name) || ''}`);
  return words.every((w) => hay.includes(w));
};

/** Personen und Orte im Reiter Tagebuch: SL pflegt und deckt auf, Spieler lesen und merken an. */
export function Lore({
  open,
  setOpen,
}: {
  open: string | null;
  setOpen: (id: string | null) => void;
}) {
  const lore = useGame((s) => s.lore);
  const isGm = useGame((s) => s.me?.role === 'gm');
  const unseen = useGame((s) => s.unseenLore);
  const [fresh, setFresh] = useState<ReadonlySet<string>>(() => new Set(unseen));
  const [query, setQuery] = useState('');
  const [creating, setCreating] = useState(false);
  const close = useCallback(() => setOpen(null), [setOpen]);

  useEffect(() => {
    if (unseen.length === 0) return;
    setFresh((old) => new Set([...old, ...unseen]));
    useGame.getState().markLoreSeen();
  }, [unseen]);

  // Verdeckt oder gelöscht: vergessen, sonst spränge das Fenster beim nächsten Aufdecken wieder auf.
  const gone = open !== null && !lore[open];
  useEffect(() => {
    if (gone) setOpen(null);
  }, [gone, setOpen]);

  const entries = useMemo(() => sortLore(Object.values(lore)), [lore]);
  if (!isGm && entries.length === 0) return null;
  const filtered = entries.length >= FILTER_FROM;
  const words = filtered ? fold(query).split(/\s+/).filter(Boolean) : [];
  const shown = entries.filter((e) => matches(e, lore, words));
  // Aufgeschlagenes, das wieder verdeckt oder gelöscht wurde, schließt sich.
  const entry = open ? lore[open] : undefined;
  return (
    <Section
      title={t('lore')}
      actions={
        isGm && (
          <button type="button" onClick={() => setCreating(true)}>
            + {t('loreNew')}
          </button>
        )
      }
    >
      {isGm && entries.length === 0 && <p className="muted small">{t('loreEmpty')}</p>}
      {filtered && (
        <input
          type="search"
          value={query}
          placeholder={t('loreFilter')}
          aria-label={t('loreFilter')}
          onChange={(e) => setQuery(e.target.value)}
        />
      )}
      {LORE_KINDS.map((kind) => {
        const list = shown.filter((e) => e.kind === kind);
        if (list.length === 0) return null;
        const card = (e: LoreEntry) => (
          <LoreCard key={e.id} entry={e} fresh={fresh.has(e.id)} onOpen={() => setOpen(e.id)} />
        );
        return (
          <div key={kind}>
            <h3>{t(kind === 'person' ? 'lorePersons' : 'lorePlaces')}</h3>
            {/* Gefiltert ohne Ordner: Ein zugeklappter versteckte sonst die Treffer. */}
            {words.length > 0 ? (
              <ul className="cards">{list.map(card)}</ul>
            ) : (
              <FolderList kind="lore" items={list}>
                {card}
              </FolderList>
            )}
          </div>
        );
      })}
      {filtered && shown.length === 0 && <p className="empty">{t('loreNoMatch')}</p>}
      {entry && <LoreDialog entry={entry} onOpen={setOpen} onClose={close} />}
      {creating && <NewLoreDialog draft={loreDraft('person')} onClose={() => setCreating(false)} />}
    </Section>
  );
}
