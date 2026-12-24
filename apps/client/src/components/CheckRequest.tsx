import { useState, type FormEvent } from 'react';
import { useShallow } from 'zustand/react/shallow';
import {
  CHECK_MAX_DC,
  CHECK_MAX_TARGETS,
  SANITY_LOSS_MAX_LENGTH,
  allowsTens,
  checkField,
  checkInfo,
  hasCheck,
  sharedSkillLines,
  getTemplate,
  isSanityCheck,
  macroLabel,
  validSanityLoss,
  STRESS_KINDS,
  type Macro,
  type StressKind,
} from '@vtt/shared';
import { useGame } from '../lib/store';
import { checkSheets, requestCheck, usualTargets } from '../lib/check';
import { macroDragProps } from '../lib/macroDrag';
import { sheetText, t } from '../i18n';
import { TensSelect } from './PercentRoll';
import { sheetSitsOut } from '../lib/standIn';

/** Standardfeld je Vorlage (Wahrnehmung in D&D, sonst erstes Würfelfeld). */
const DEFAULT_FIELD: Record<string, string> = { dnd5e: 'perception' };

/** SL fordert eine Probe von Charakteren an (Feld, SG, verdeckt, Gruppenprobe). */
export function CheckRequest({ onDone }: { onDone: () => void }) {
  useGame((s) => s.sheetTemplates); // eigene Vorlagen können sich ändern
  const sheets = useGame(useShallow((s) => checkSheets(s)));
  const templates = [...new Set(sheets.map((c) => c.templateId))];
  const [templateId, setTemplateId] = useState(templates[0] ?? '');
  const tpl = getTemplate(templateId);
  const sections = tpl.sections
    .map((s) => ({ title: s.title, fields: s.fields.filter((f) => f.roll) }))
    .filter((s) => s.fields.length > 0);
  const firstField = DEFAULT_FIELD[templateId] ?? sections[0]?.fields[0]?.key ?? '';
  const [chosenField, setField] = useState(firstField);
  // Feld einer eigenen Vorlage inzwischen gelöscht oder ohne Wurf: erstes nehmen.
  const ofTemplate = sheets.filter((c) => c.templateId === templateId);
  const lines = sharedSkillLines(ofTemplate);
  const known = checkField(templateId, chosenField) || lines.some((x) => x.key === chosenField);
  const field = known ? chosenField : firstField;
  // Textzeilen („Latein 40 %“) hat nicht jeder Bogen.
  const candidates = ofTemplate.filter((c) => hasCheck(c, field));
  // Standard: alle Spielercharaktere (Begleiter und heute Abwesende nicht).
  const players = useGame((s) => s.players);
  const [picked, setPicked] = useState<string[]>(() =>
    usualTargets({ players }, ofTemplate, field).map((c) => c.id),
  );
  const [dc, setDc] = useState('');
  const [dcHidden, setDcHidden] = useState(false);
  const [blind, setBlind] = useState(false);
  const [group, setGroup] = useState(false);
  const [tens, setTens] = useState(0);
  const [lossOk, setLossOk] = useState('0');
  const [lossFail, setLossFail] = useState('1W6');
  const [stress, setStress] = useState<StressKind | ''>('');

  if (templates.length === 0) return <p className="small muted">{t('checkNoSheets')}</p>;

  const percent = !!checkInfo(templateId, field)?.percent;
  const sanity = isSanityCheck(templateId, field);
  const lossValid = validSanityLoss(lossOk) && validSanityLoss(lossFail);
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
    const start =
      DEFAULT_FIELD[id] ??
      getTemplate(id)
        .sections.flatMap((s) => s.fields)
        .find((f) => f.roll)?.key ??
      '';
    setField(start);
    setPicked(usualTargets({ players }, next, start).map((c) => c.id));
  };
  const toggle = (id: string) =>
    setPicked((list) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]));

  const ready = !!field && chosen.length > 0 && (!sanity || lossValid);
  const request = {
    field,
    characterIds: chosen.slice(0, CHECK_MAX_TARGETS),
    dc: dcValue,
    dcHidden: dcValue !== undefined && dcHidden,
    blind,
    group: group && !hasNpc,
    ...(tens && allowsTens(templateId, field) ? { tens } : {}),
    ...(sanity ? { sanity: { success: lossOk.trim(), fail: lossFail.trim() } } : {}),
    ...(sanity && stress && templateId === 'deltagreen' ? { stress } : {}),
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (ready && requestCheck(request)) onDone();
  };
  /** Diese Anforderung als Makro; Standardauswahl heißt „alle Spielercharaktere“ (auch künftige). */
  const asMacro = (): Macro | null => {
    if (!ready) return null;
    const { characterIds, ...rest } = request;
    const usual = usualTargets({ players }, ofTemplate, field);
    const everyone = usual.length === chosen.length && usual.every((c) => chosen.includes(c.id));
    const name = sheetText(checkInfo(templateId, field)?.label ?? field);
    return {
      kind: 'request',
      label: macroLabel(dcValue === undefined ? name : `${name} ${dcValue}`),
      templateId,
      ...rest,
      ...(everyone ? {} : { characterIds }),
    };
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
          {sections.map((s, i) => (
            <optgroup key={`${i}|${s.title}`} label={sheetText(s.title)}>
              {s.fields.map((f) => (
                <option key={f.key} value={f.key}>
                  {sheetText(f.label)}
                </option>
              ))}
            </optgroup>
          ))}
          {lines.length > 0 && (
            <optgroup label={t('checkSkillLines')}>
              {lines.map((x) => (
                <option key={x.key} value={x.key}>
                  {x.name}
                </option>
              ))}
            </optgroup>
          )}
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
      {allowsTens(templateId, field) && <TensSelect value={tens} onChange={setTens} />}
      {sanity && (
        <div className="row check-sanity" title={t('sanityLossHint')}>
          <span className="small muted">{t('sanityLoss')}</span>
          <input
            className="check-dc"
            maxLength={SANITY_LOSS_MAX_LENGTH}
            aria-label={t('sanityLossSuccess')}
            placeholder={t('sanityLossSuccess')}
            data-testid="sanity-success"
            value={lossOk}
            onChange={(e) => setLossOk(e.target.value)}
          />
          /
          <input
            className="check-dc"
            maxLength={SANITY_LOSS_MAX_LENGTH}
            aria-label={t('sanityLossFail')}
            placeholder={t('sanityLossFail')}
            data-testid="sanity-fail"
            value={lossFail}
            onChange={(e) => setLossFail(e.target.value)}
          />
        </div>
      )}
      {sanity && templateId === 'deltagreen' && (
        <label className="row small" title={t('stressHint')}>
          {t('stressLabel')}
          <select
            data-testid="check-stress"
            value={stress}
            onChange={(e) => setStress(STRESS_KINDS.find((k) => k === e.target.value) ?? '')}
          >
            <option value="">{t('stress_unnatural')}</option>
            {STRESS_KINDS.map((k) => (
              <option key={k} value={k}>
                {t(`stress_${k}`)}
              </option>
            ))}
          </select>
        </label>
      )}
      <fieldset className="check-targets">
        <legend className="small muted">{t('checkWho')}</legend>
        {candidates.map((c) => (
          <label key={c.id} className="check">
            <input type="checkbox" checked={picked.includes(c.id)} onChange={() => toggle(c.id)} />{' '}
            {c.name}
            {!c.ownerPlayerId && <span className="muted"> ({t('checkNpc')})</span>}
            {sheetSitsOut({ players }, c) && <span className="muted"> ({t('standInOut')})</span>}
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
        <button
          type="submit"
          disabled={!ready}
          {...macroDragProps(asMacro)}
          data-testid="check-send"
        >
          🎯 {t('checkSend', { n: chosen.length })}
        </button>
        <button type="button" className="secondary" onClick={onDone}>
          {t('cancel')}
        </button>
      </div>
    </form>
  );
}
