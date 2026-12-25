import { useState, type FormEvent } from 'react';
import {
  LORE_GM_TEXT_MAX,
  LORE_KINDS,
  LORE_LINE_MAX,
  LORE_NAME_MAX,
  MAX_GAME_DAY,
  timeParts,
  type LoreEntry,
  type LoreKind,
} from '@vtt/shared';
import { longDate } from '../lib/calendar';
import { LORE_LABEL, sortLore, type LoreDraft } from '../lib/lore';
import { send } from '../lib/socket';
import { useGame } from '../lib/store';
import { t } from '../i18n';
import { FolderField } from './Folders';
import { FormattedField } from './FormattedField';
import { TextRefContext } from './TextRef';
import { ImagePicker, Modal } from './ui';
import { LoreShare } from './VisibilityControl';

const INERT = { inert: true };

function DayField({
  value,
  onChange,
}: {
  value: number | null;
  onChange: (day: number | null) => void;
}) {
  const time = useGame((s) => s.time);
  const calendar = useGame((s) => s.calendar?.calendar ?? null);
  return (
    <div className="row wrap">
      <label>
        {t('loreDay')}
        <input
          type="number"
          min={1}
          max={MAX_GAME_DAY}
          value={value ?? ''}
          onChange={(e) => onChange(e.target.value ? Math.trunc(Number(e.target.value)) : null)}
        />
      </label>
      {time && (
        <button
          type="button"
          className="secondary small"
          onClick={() => onChange(timeParts(time.seconds).day)}
        >
          {t('calToday')}
        </button>
      )}
      {calendar && value !== null && value >= 1 && value <= MAX_GAME_DAY && (
        <small className="muted">{longDate(calendar, value)}</small>
      )}
    </div>
  );
}

/** Eintrag anlegen oder ändern (nur SL). Aufgedeckt wird Bestehendes im Eintrag selbst. */
export function LoreEditor({
  entry,
  draft,
  onDone,
}: {
  entry: LoreEntry | null;
  draft: LoreDraft;
  onDone: () => void;
}) {
  const [form, setForm] = useState(draft);
  const lore = useGame((s) => s.lore);
  const places = sortLore(
    Object.values(lore).filter((e) => e.kind === 'place' && e.id !== entry?.id),
  );
  const set = (patch: Partial<LoreDraft>) => setForm((f) => ({ ...f, ...patch }));
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const name = form.name.trim();
    if (!name) return;
    const { shown, playerIds, ...rest } = { ...form, name, line: form.line.trim() };
    const sent = entry
      ? send({ type: 'lore.update', id: entry.id, ...rest })
      : send({ type: 'lore.create', ...rest, shown, playerIds });
    // Ohne Verbindung bleibt der Entwurf stehen.
    if (sent) onDone();
  };
  return (
    <form className="stack" onSubmit={submit}>
      <label>
        {t('loreKind')}
        <select value={form.kind} onChange={(e) => set({ kind: e.target.value as LoreKind })}>
          {LORE_KINDS.map((k) => (
            <option key={k} value={k}>
              {t(LORE_LABEL[k])}
            </option>
          ))}
        </select>
      </label>
      <label>
        {t('name')}
        <input
          value={form.name}
          maxLength={LORE_NAME_MAX}
          required
          autoFocus
          onChange={(e) => set({ name: e.target.value })}
        />
      </label>
      <label>
        {t('loreLine')}
        <input
          value={form.line}
          maxLength={LORE_LINE_MAX}
          onChange={(e) => set({ line: e.target.value })}
        />
      </label>
      <label>
        {t('image')}
        <ImagePicker value={form.assetId} onChange={(assetId) => set({ assetId })} />
      </label>
      <label>
        {t('loreAt')}
        <select
          value={form.placeId ?? ''}
          onChange={(e) => set({ placeId: e.target.value || null })}
        >
          <option value="">{t('none')}</option>
          {places.map((p) => (
            <option key={p.id} value={p.id}>
              {p.shown ? p.name : `${p.name} (${t('loreHidden')})`}
            </option>
          ))}
        </select>
      </label>
      <FolderField kind="lore" value={form.folder} onChange={(folder) => set({ folder })} />
      <DayField value={form.day} onChange={(day) => set({ day })} />
      <div>
        {t('loreGmText')}
        <TextRefContext value={INERT}>
          <FormattedField
            rows={5}
            value={form.gmText}
            maxLength={LORE_GM_TEXT_MAX}
            onChange={(gmText) => set({ gmText })}
            label={t('loreGmText')}
            startEditing
          />
        </TextRefContext>
      </div>
      {!entry && <LoreShare value={form} onChange={set} />}
      <div className="row end">
        <button type="button" className="secondary" onClick={onDone}>
          {t('cancel')}
        </button>
        <button type="submit">{entry ? t('save') : t('create')}</button>
      </div>
    </form>
  );
}

/** Fenster für einen neuen Eintrag, z. B. vorbelegt aus einem Handout. */
export function NewLoreDialog({ draft, onClose }: { draft: LoreDraft; onClose: () => void }) {
  return (
    <Modal title={t('loreNew')} onClose={onClose}>
      <LoreEditor entry={null} draft={draft} onDone={onClose} />
    </Modal>
  );
}
