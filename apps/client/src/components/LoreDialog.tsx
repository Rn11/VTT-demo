import { useMemo, useState, type FormEvent } from 'react';
import {
  LORE_GM_AUTHOR,
  LORE_REMARKS_MAX,
  LORE_REMARK_MAX,
  type LoreEntry,
  type LoreRemark,
} from '@vtt/shared';
import { longDate } from '../lib/calendar';
import { LORE_LABEL, sortLore } from '../lib/lore';
import { actorId, useAllowed } from '../lib/rights';
import { send } from '../lib/socket';
import { useGame } from '../lib/store';
import { t } from '../i18n';
import { ChatText } from './ChatText';
import { FormattedText } from './FormattedText';
import { LoreEditor } from './LoreEditor';
import { AssetImage } from './MovingImage';
import { TextRefContext } from './TextRef';
import { Modal, confirmDelete } from './ui';

function RemarkForm({
  entry,
  remark,
  onDone,
}: {
  entry: LoreEntry;
  remark?: LoreRemark;
  onDone?: () => void;
}) {
  const [text, setText] = useState(remark?.text ?? '');
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const next = text.trim();
    if (!next) return;
    const target = remark ? { remarkId: remark.id } : {};
    if (!send({ type: 'lore.remark', id: entry.id, ...target, text: next })) return;
    setText('');
    onDone?.();
  };
  return (
    <form className="row" onSubmit={submit}>
      <input
        className="grow"
        value={text}
        maxLength={LORE_REMARK_MAX}
        aria-label={remark ? t('loreRemarkEdit') : t('loreRemarkNew')}
        placeholder={t('loreRemarkNew')}
        autoFocus={remark !== undefined}
        onChange={(e) => setText(e.target.value)}
      />
      <button type="submit" className="small" disabled={!text.trim()}>
        {remark ? t('save') : t('loreRemarkAdd')}
      </button>
      {remark && (
        <button type="button" className="secondary small" onClick={onDone}>
          {t('cancel')}
        </button>
      )}
    </form>
  );
}

function Remark({ entry, remark }: { entry: LoreEntry; remark: LoreRemark }) {
  const mayWrite = useAllowed('journal');
  const isGm = useGame((s) => s.me?.role === 'gm');
  const own = useGame(
    (s) => remark.authorId !== '' && remark.authorId === (isGm ? LORE_GM_AUTHOR : actorId(s.me)),
  );
  const [editing, setEditing] = useState(false);
  if (editing)
    return (
      <li>
        <RemarkForm entry={entry} remark={remark} onDone={() => setEditing(false)} />
      </li>
    );
  return (
    <li className="row" data-testid="lore-remark">
      <span className="grow">
        <strong>{remark.author}:</strong> <ChatText text={remark.text} />
      </span>
      {mayWrite && own && (
        <button
          type="button"
          className="icon"
          title={t('edit')}
          aria-label={`${t('edit')}: ${remark.text}`}
          onClick={() => setEditing(true)}
        >
          ✎
        </button>
      )}
      {mayWrite && (own || isGm) && (
        <button
          type="button"
          className="icon"
          title={t('delete')}
          aria-label={`${t('delete')}: ${remark.text}`}
          onClick={() =>
            confirmDelete(remark.text) &&
            send({ type: 'lore.unremark', id: entry.id, remarkId: remark.id })
          }
        >
          ✕
        </button>
      )}
    </li>
  );
}

function Remarks({ entry }: { entry: LoreEntry }) {
  const mayWrite = useAllowed('journal');
  if (!mayWrite && entry.remarks.length === 0) return null;
  return (
    <section>
      <h3>{t('loreRemarks')}</h3>
      <ul className="lore-remarks">
        {entry.remarks.map((r) => (
          <Remark key={r.id} entry={entry} remark={r} />
        ))}
      </ul>
      {mayWrite && entry.remarks.length < LORE_REMARKS_MAX && <RemarkForm entry={entry} />}
    </section>
  );
}

function GmPart({
  entry,
  onEdit,
  onClose,
}: {
  entry: LoreEntry;
  onEdit: () => void;
  onClose: () => void;
}) {
  const scope = useMemo(() => ({ secret: true, onFollow: onClose }), [onClose]);
  return (
    <>
      {entry.gmText.trim() && (
        <section className="lore-gm">
          <h3>{t('loreGmText')}</h3>
          <TextRefContext value={scope}>
            <FormattedText text={entry.gmText} />
          </TextRefContext>
        </section>
      )}
      <div className="row wrap">
        <label className="check grow">
          <input
            type="checkbox"
            checked={entry.shown}
            onChange={(e) => send({ type: 'lore.update', id: entry.id, shown: e.target.checked })}
          />{' '}
          {t('loreShown')}
        </label>
        <button type="button" className="link" onClick={onEdit}>
          {t('edit')}
        </button>
        <button
          type="button"
          className="link danger"
          onClick={() => {
            if (!confirmDelete(entry.name)) return;
            send({ type: 'lore.delete', id: entry.id });
            onClose();
          }}
        >
          {t('delete')}
        </button>
      </div>
    </>
  );
}

/** Links zu anderen Einträgen: der Ort dieser Person, die Personen dieses Orts. */
function Related({ entry, onOpen }: { entry: LoreEntry; onOpen: (id: string) => void }) {
  const lore = useGame((s) => s.lore);
  const place = entry.placeId ? lore[entry.placeId] : undefined;
  const here = sortLore(Object.values(lore).filter((e) => e.placeId === entry.id));
  const link = (e: LoreEntry) => (
    <button key={e.id} type="button" className="link" onClick={() => onOpen(e.id)}>
      {e.name}
    </button>
  );
  return (
    <>
      {place && (
        <div className="row wrap">
          {t('loreAt')}: {link(place)}
        </div>
      )}
      {here.length > 0 && (
        <div className="row wrap">
          {t('loreHere')}: {here.map(link)}
        </div>
      )}
    </>
  );
}

/** Ein Eintrag im Fenster: für alle Bild, Satz und Anmerkungen, für die SL dazu ihr Teil. */
export function LoreDialog({
  entry,
  onOpen,
  onClose,
}: {
  entry: LoreEntry;
  onOpen: (id: string) => void;
  onClose: () => void;
}) {
  const isGm = useGame((s) => s.me?.role === 'gm');
  const calendar = useGame((s) => s.calendar?.calendar ?? null);
  /** Eintrag in Bearbeitung: Ein Sprung zum nächsten zeigt den wieder zum Lesen. */
  const [editing, setEditing] = useState<string | null>(null);
  // Vor dem Aufdecken kennt den Text nur die SL: Würfe daraus verdeckt.
  const scope = useMemo(
    () => ({ secret: !entry.shown, onFollow: onClose }),
    [entry.shown, onClose],
  );
  const { id: _id, remarks: _remarks, ...draft } = entry;
  const facts = [
    t(LORE_LABEL[entry.kind]),
    ...(entry.day === null
      ? []
      : [calendar ? longDate(calendar, entry.day) : t('calGameDay', { day: entry.day })]),
  ];
  return (
    <Modal title={entry.name} onClose={onClose}>
      {editing === entry.id ? (
        <LoreEditor key={entry.id} entry={entry} draft={draft} onDone={() => setEditing(null)} />
      ) : (
        <TextRefContext value={scope}>
          <div className="stack lore-view" data-testid="lore-view">
            {entry.assetId && <AssetImage assetId={entry.assetId} alt={entry.name} link />}
            <p className="muted small">{facts.join(' · ')}</p>
            {entry.line && <FormattedText text={entry.line} />}
            <Related entry={entry} onOpen={onOpen} />
            <Remarks key={entry.id} entry={entry} />
            {isGm && <GmPart entry={entry} onEdit={() => setEditing(entry.id)} onClose={onClose} />}
          </div>
        </TextRefContext>
      )}
    </Modal>
  );
}
