import { useMemo, useState, type FormEvent } from 'react';
import {
  FORMULA_MAX,
  TEMPLATE_FIELDS_MAX,
  TEMPLATE_FIELD_TYPES,
  TEMPLATE_LABEL_MAX,
  TEMPLATE_ROLL_MAX,
  TEMPLATE_SECTIONS_MAX,
  canCompute,
  isTemplateLink,
  lostFields,
  type FieldType,
  type SheetTemplate,
  type TemplateLink,
} from '@vtt/shared';
import { t, type TextKey } from '../../i18n';
import { send } from '../../lib/socket';
import { useGame } from '../../lib/store';
import {
  fieldProblems,
  linksFor,
  moved,
  newField,
  newSection,
  targetsOf,
  templateProblem,
  toDraft,
  withLink,
  withType,
  type EditField,
  type EditSection,
  type EditTemplate,
  type FieldProblem,
  type Scoring,
} from '../../lib/templateDraft';
import { readRefs, showRefs, type RefTarget } from '../../lib/templateRefs';

const TYPE_LABEL: Record<(typeof TEMPLATE_FIELD_TYPES)[number], TextKey> = {
  text: 'fieldTypeText',
  textarea: 'fieldTypeArea',
  number: 'fieldTypeNumber',
  bar: 'fieldTypeBar',
  check: 'fieldTypeCheck',
  select: 'fieldTypeSelect',
};
const LINK_LABEL: Record<TemplateLink, TextKey> = {
  hp: 'linkHp',
  hpMax: 'linkHpMax',
  hpTemp: 'linkHpTemp',
  ac: 'linkAc',
  init: 'linkInit',
};
const SCORING_LABEL: Record<Scoring, TextKey> = {
  plain: 'scoringPlain',
  mod: 'scoringMod',
  under: 'scoringUnder',
};

/** Hoch, runter, löschen für einen Abschnitt oder ein Feld. */
function EntryButtons({
  name,
  index,
  count,
  onMove,
  onRemove,
}: {
  name: string;
  index: number;
  count: number;
  onMove: (by: number) => void;
  onRemove: () => void;
}) {
  return (
    <span className="row template-buttons">
      <button
        type="button"
        className="icon"
        disabled={index === 0}
        aria-label={`${t('planUp')}: ${name}`}
        onClick={() => onMove(-1)}
      >
        ↑
      </button>
      <button
        type="button"
        className="icon"
        disabled={index === count - 1}
        aria-label={`${t('planDown')}: ${name}`}
        onClick={() => onMove(1)}
      >
        ↓
      </button>
      <button
        type="button"
        className="icon"
        aria-label={`${t('delete')}: ${name}`}
        onClick={onRemove}
      >
        ✕
      </button>
    </span>
  );
}

interface FieldProps {
  field: EditField;
  /** Werte, auf die Wurf und Formel verweisen können. */
  targets: readonly RefTarget[];
  problem: FieldProblem | undefined;
  onChange: (f: EditField) => void;
}

/** Eingabe für Wurf oder Formel; „+ Feld“ hängt einen Verweis an. */
function RefInput({
  label,
  value,
  targets,
  max,
  placeholder,
  hint,
  invalid,
  onChange,
}: {
  label: string;
  value: string;
  targets: readonly RefTarget[];
  max: number;
  placeholder: string;
  hint: string;
  invalid: boolean;
  onChange: (value: string) => void;
}) {
  return (
    <div className="template-ref">
      <label>
        {label}
        <input
          value={showRefs(value, targets)}
          maxLength={max}
          placeholder={placeholder}
          aria-invalid={invalid}
          title={hint}
          onChange={(e) => onChange(readRefs(e.target.value, targets))}
        />
      </label>
      <select
        value=""
        aria-label={`${t('refInsert')}: ${label}`}
        onChange={(e) => onChange(`${value}@{${e.target.value}}`)}
      >
        <option value="">+ {t('refField')}</option>
        {targets
          .filter((x) => x.name.trim())
          .map((x) => (
            <option key={x.token} value={x.token}>
              {x.name}
            </option>
          ))}
      </select>
    </div>
  );
}

function RollInputs({ field, targets, problem, onChange }: FieldProps) {
  const wrong = problem?.at === 'roll' ? problem.text : null;
  return (
    <>
      <RefInput
        label={t('templateRoll')}
        value={field.roll}
        targets={targets}
        max={TEMPLATE_ROLL_MAX}
        placeholder={t('templateRollExample')}
        hint={t(wrong ?? 'templateRollHint')}
        invalid={wrong !== null}
        onChange={(roll) => onChange({ ...field, roll })}
      />
      {field.roll.trim() && (
        <label>
          {t('templateScoring')}
          <select
            value={field.scoring}
            onChange={(e) => onChange({ ...field, scoring: e.target.value as Scoring })}
          >
            {(Object.keys(SCORING_LABEL) as Scoring[]).map((s) => (
              <option key={s} value={s}>
                {t(SCORING_LABEL[s])}
              </option>
            ))}
          </select>
        </label>
      )}
    </>
  );
}

function FormulaInput({ field, targets, problem, onChange }: FieldProps) {
  const wrong = problem?.at === 'formula' ? problem.text : null;
  return (
    <RefInput
      label={t(field.type === 'bar' ? 'templateFormulaMax' : 'templateFormula')}
      value={field.formula}
      targets={targets}
      max={FORMULA_MAX}
      placeholder={t('templateFormulaExample')}
      hint={t(wrong ?? 'templateFormulaHint')}
      invalid={wrong !== null}
      onChange={(formula) => onChange({ ...field, formula })}
    />
  );
}

function OptionsInput({ field, problem, onChange }: Omit<FieldProps, 'targets'>) {
  const wrong = problem?.at === 'options' ? problem.text : null;
  return (
    <label>
      {t('templateOptions')}
      <textarea
        rows={3}
        value={field.options}
        placeholder={t('templateOptionsExample')}
        aria-invalid={wrong !== null}
        title={t(wrong ?? 'templateOptionsHint')}
        onChange={(e) => onChange({ ...field, options: e.target.value })}
      />
    </label>
  );
}

function FieldRow(props: FieldProps) {
  const { field, onChange } = props;
  const links = linksFor(field.type);
  return (
    <div className="template-field">
      <label>
        {t('fieldLabel')}
        <input
          value={field.label}
          maxLength={TEMPLATE_LABEL_MAX}
          onChange={(e) => onChange({ ...field, label: e.target.value })}
        />
      </label>
      <label>
        {t('templateType')}
        <select
          value={field.type}
          onChange={(e) => onChange(withType(field, e.target.value as FieldType))}
        >
          {TEMPLATE_FIELD_TYPES.map((x) => (
            <option key={x} value={x}>
              {t(TYPE_LABEL[x])}
            </option>
          ))}
        </select>
      </label>
      {links.length > 0 && (
        <label>
          {t('templateLink')}
          <select
            value={isTemplateLink(field.key) ? field.key : ''}
            onChange={(e) =>
              onChange(withLink(field, isTemplateLink(e.target.value) ? e.target.value : null))
            }
          >
            <option value="">{t('none')}</option>
            {links.map((k) => (
              <option key={k} value={k}>
                {t(field.type === 'bar' && k === 'hp' ? 'linkHpBar' : LINK_LABEL[k])}
              </option>
            ))}
          </select>
        </label>
      )}
      {canCompute(field) && <FormulaInput {...props} />}
      {field.type === 'number' && <RollInputs {...props} />}
      {field.type === 'select' && <OptionsInput {...props} />}
    </div>
  );
}

function SectionEditor({
  section,
  index,
  count,
  full,
  targets,
  problems,
  onChange,
  onMove,
  onRemove,
}: {
  section: EditSection;
  index: number;
  count: number;
  /** Höchstzahl Felder erreicht. */
  full: boolean;
  targets: readonly RefTarget[];
  problems: ReadonlyMap<string, FieldProblem>;
  onChange: (s: EditSection) => void;
  onMove: (by: number) => void;
  onRemove: () => void;
}) {
  const setFields = (fields: EditField[]) => onChange({ ...section, fields });
  const { fields } = section;
  return (
    <fieldset className="template-section" data-testid="template-section">
      <legend>{section.title.trim() || t('templateSection')}</legend>
      <div className="row template-head">
        <label className="grow">
          {t('templateSectionTitle')}
          <input
            value={section.title}
            maxLength={TEMPLATE_LABEL_MAX}
            onChange={(e) => onChange({ ...section, title: e.target.value })}
          />
        </label>
        <EntryButtons
          name={section.title || t('templateSection')}
          index={index}
          count={count}
          onMove={onMove}
          onRemove={onRemove}
        />
      </div>
      <ul className="template-fields">
        {fields.map((f, i) => (
          <li key={f.uid} data-testid="template-field">
            <FieldRow
              field={f}
              targets={targets}
              problem={problems.get(f.key)}
              onChange={(next) => setFields(fields.map((x) => (x.uid === f.uid ? next : x)))}
            />
            <EntryButtons
              name={f.label || t('fieldLabel')}
              index={i}
              count={fields.length}
              onMove={(by) => setFields(moved(fields, i, by))}
              onRemove={() => setFields(fields.filter((x) => x.uid !== f.uid))}
            />
          </li>
        ))}
      </ul>
      <button
        type="button"
        className="link"
        disabled={full}
        onClick={() => setFields([...fields, newField()])}
      >
        + {t('addField')}
      </button>
    </fieldset>
  );
}

/** Gehen Werte verloren (Feld gelöscht, Feldart unpassend)? Bei benutzten Vorlagen vorher fragen. */
function confirmDropped(before: SheetTemplate, draft: ReturnType<typeof toDraft>): boolean {
  const { characters, prefabs } = useGame.getState();
  const sheets = Object.values(characters).filter((c) => c.templateId === before.id).length;
  const names = lostFields(before, draft).map((f) => f.label);
  // Ob ein Baustein die Vorlage benutzt, weiß nur der Server: im Zweifel fragen.
  const unused = sheets === 0 && Object.keys(prefabs).length === 0;
  if (unused || names.length === 0) return true;
  return window.confirm(t('templateDropConfirm', { fields: names.join(', '), n: sheets }));
}

/** Eigene Bogen-Vorlage aus Abschnitten und Feldern bauen (nur SL). */
export function TemplateEditor({
  before,
  start,
  onDirty,
  onDone,
}: {
  /** Gespeicherte Vorlage; null = neue. */
  before: SheetTemplate | null;
  start: EditTemplate;
  onDirty: () => void;
  onDone: () => void;
}) {
  const [draft, setDraft] = useState(start);
  const change = (next: EditTemplate) => {
    setDraft(next);
    onDirty();
  };
  const { sections } = draft;
  const setSections = (next: EditSection[]) => change({ ...draft, sections: next });
  const problem = templateProblem(draft);
  const targets = useMemo(() => targetsOf(draft), [draft]);
  const problems = useMemo(() => fieldProblems(toDraft(draft)), [draft]);
  const full = sections.reduce((n, s) => n + s.fields.length, 0) >= TEMPLATE_FIELDS_MAX;

  const save = (e: FormEvent) => {
    e.preventDefault();
    if (problem) return;
    const packed = toDraft(draft);
    if (before && !confirmDropped(before, packed)) return;
    if (send({ type: 'sheetTemplate.save', id: before?.id ?? null, draft: packed })) onDone();
  };

  return (
    <form className="stack template-editor" onSubmit={save} data-testid="template-editor">
      <label>
        {t('name')}
        <input
          value={draft.name}
          maxLength={TEMPLATE_LABEL_MAX}
          autoFocus
          onChange={(e) => change({ ...draft, name: e.target.value })}
        />
      </label>
      <p className="muted small">
        {t('templateRollHint')} {t('templateFormulaHint')} {t('templateOptionsHint')}
      </p>
      {sections.map((s, i) => (
        <SectionEditor
          key={s.uid}
          section={s}
          index={i}
          count={sections.length}
          full={full}
          targets={targets}
          problems={problems}
          onChange={(next) => setSections(sections.map((x) => (x.uid === s.uid ? next : x)))}
          onMove={(by) => setSections(moved(sections, i, by))}
          onRemove={() => setSections(sections.filter((x) => x.uid !== s.uid))}
        />
      ))}
      <button
        type="button"
        className="link"
        disabled={full || sections.length >= TEMPLATE_SECTIONS_MAX}
        onClick={() => setSections([...sections, newSection()])}
      >
        + {t('templateAddSection')}
      </button>
      <div className="row end template-actions">
        <span className="small muted grow" role="status">
          {problem && t(problem)}
        </span>
        <button type="button" className="secondary" onClick={onDone}>
          {t('cancel')}
        </button>
        <button type="submit" disabled={problem !== null}>
          {t('save')}
        </button>
      </div>
    </form>
  );
}
