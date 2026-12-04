import { useState, type FormEvent } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { CHECK_MAX_DC, CHECK_MAX_TARGETS, checkField, getTemplate } from '@vtt/shared';
import { useGame } from '../lib/store';
import { checkSheets, requestCheck } from '../lib/check';
import { sheetText, t } from '../i18n';

/** Standardfeld je Vorlage (Wahrnehmung in D&D, sonst erstes Würfelfeld). */
const DEFAULT_FIELD: Record<string, string> = { dnd5e: 'perception' };

/** SL fordert eine Probe von Charakteren an (Feld, SG, verdeckt, Gruppenprobe). */
export function CheckRequest({ onDone }: { onDone: () => void }) {
  const sheets = useGame(useShallow((s) => checkSheets(s)));
  const templates = [...new Set(sheets.map((c) => c.templateId))];
  const [templateId, setTemplateId] = useState(templates[0] ?? '');
  const tpl = getTemplate(templateId);
  const sections = tpl.sections
    .map((s) => ({ title: s.title, fields: s.fields.filter((f) => f.roll) }))
    .filter((s) => s.fields.length > 0);
  const firstField = DEFAULT_FIELD[templateId] ?? sections[0]?.fields[0]?.key ?? '';
  const [field, setField] = useState(firstField);
  const candidates = sheets.filter((c) => c.templateId === templateId);
  // Standard: alle Spielercharaktere (Begleiter nicht).
  const [picked, setPicked] = useState<string[]>(() =>
    candidates.filter((c) => c.ownerPlayerId && !c.companionOf).map((c) => c.id),
  );
  const [dc, setDc] = useState('');
  const [dcHidden, setDcHidden] = useState(false);
  const [blind, setBlind] = useState(false);
  const [group, setGroup] = useState(false);

  if (templates.length === 0) return <p className="small muted">{t('checkNoSheets')}</p>;

  const percent = !!checkField(templateId, field)?.under;
  const chosen = picked.filter((id) => candidates.some((c) => c.id === id));
  const hasNpc = chosen.some((id) => !candidates.find((c) => c.id === id)?.ownerPlayerId);
  const dcNum = Number(dc);
  const dcValue =
    !percent && dc.trim() !== '' && Number.isInteger(dcNum) && dcNum >= 1 && dcNum <= CHECK_MAX_DC
      ? dcNum
      : undefined;

  const switchTemplate = (id: string) => {
    setTemplateId(id);
    const next = sheets.filter((c) => c.templateId === id);
    setField(
      DEFAULT_FIELD[id] ??
        getTemplate(id)
          .sections.flatMap((s) => s.fields)
          .find((f) => f.roll)?.key ??
        '',
    );
    setPicked(next.filter((c) => c.ownerPlayerId && !c.companionOf).map((c) => c.id));
  };
  const toggle = (id: string) =>
    setPicked((list) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]));

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!field || chosen.length === 0) return;
    const sent = requestCheck({
      field,
      characterIds: chosen.slice(0, CHECK_MAX_TARGETS),
      dc: dcValue,
      dcHidden: dcValue !== undefined && dcHidden,
      blind,
      group: group && !hasNpc,
    });
    if (sent) onDone();
  };

  return (
    <form className="check-request" onSubmit={submit} data-testid="check-request">
      {templates.length > 1 && (
        <select
          aria-label={t('checkTemplate')}
          value={templateId}
          onChange={(e) => switchTemplate(e.target.value)}
        >
          {templates.map((id) => (
            <option key={id} value={id}>
              {sheetText(getTemplate(id).name)}
            </option>
          ))}
        </select>
      )}
      <div className="row">
        <select
          aria-label={t('checkField')}
          data-testid="check-field"
          value={field}
          onChange={(e) => setField(e.target.value)}
        >
          {sections.map((s) => (
            <optgroup key={s.title} label={sheetText(s.title)}>
              {s.fields.map((f) => (
                <option key={f.key} value={f.key}>
                  {sheetText(f.label)}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
        {!percent && (
          <input
            type="number"
            min={1}
            max={CHECK_MAX_DC}
            className="check-dc"
            aria-label={t('checkDcLabel')}
            placeholder={t('checkDcLabel')}
            data-testid="check-dc"
            value={dc}
            onChange={(e) => setDc(e.target.value)}
          />
        )}
      </div>
      <fieldset className="check-targets">
        <legend className="small muted">{t('checkWho')}</legend>
        {candidates.map((c) => (
          <label key={c.id} className="check">
            <input type="checkbox" checked={picked.includes(c.id)} onChange={() => toggle(c.id)} />{' '}
            {c.name}
            {!c.ownerPlayerId && <span className="muted"> ({t('checkNpc')})</span>}
          </label>
        ))}
      </fieldset>
      <div className="row check-options">
        {dcValue !== undefined && (
          <label className="check" title={t('checkDcSecretHint')}>
            <input
              type="checkbox"
              checked={dcHidden}
              onChange={(e) => setDcHidden(e.target.checked)}
            />{' '}
            {t('checkDcSecret')}
          </label>
        )}
        <label className="check" title={t('checkBlindHint')}>
          <input type="checkbox" checked={blind} onChange={(e) => setBlind(e.target.checked)} />{' '}
          {t('checkBlind')}
        </label>
        <label className="check" title={t('checkGroupHint')} hidden={hasNpc}>
          <input type="checkbox" checked={group} onChange={(e) => setGroup(e.target.checked)} />{' '}
          {t('checkGroup')}
        </label>
      </div>
      <div className="row">
        <button type="submit" disabled={!field || chosen.length === 0} data-testid="check-send">
          🎯 {t('checkSend', { n: chosen.length })}
        </button>
        <button type="button" className="secondary" onClick={onDone}>
          {t('cancel')}
        </button>
      </div>
    </form>
  );
}
