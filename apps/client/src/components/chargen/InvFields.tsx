import { getTemplate } from '@vtt/shared';
import { sheetText, t } from '../../i18n';

/** Kleine Eingaben, die beide Assistenten (Call of Cthulhu, Delta Green) nutzen. */

export function TextInput({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <label className="field">
      <span>{label}</span>
      <input value={value} maxLength={60} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}

export function AgeInput({
  value,
  range,
  onChange,
}: {
  value: number;
  range: { min: number; max: number };
  onChange: (n: number) => void;
}) {
  return (
    <label className="field">
      <span>{t('chargenInvAge')}</span>
      <input
        type="number"
        min={range.min}
        max={range.max}
        value={value || ''}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </label>
  );
}

export const ageOk = (n: number, range: { min: number; max: number }): boolean =>
  Number.isInteger(n) && n >= range.min && n <= range.max;

/** Beschriftung eines Werts wie auf dem Bogen. */
export function statLabel(templateId: string, key: string): string {
  const field = getTemplate(templateId)
    .sections.flatMap((s) => s.fields)
    .find((f) => f.key === key);
  return field ? sheetText(field.label) : key;
}

/** Kurze Liste abgeleiteter Werte (Bezeichnung wie auf dem Bogen). */
export function DerivedStats({
  templateId,
  values,
}: {
  templateId: string;
  values: Readonly<Record<string, number>>;
}) {
  return (
    <p className="chargen-stats wrap">
      {Object.entries(values).map(([k, v]) => (
        <span key={k}>
          {statLabel(templateId, k)} <strong data-testid={`derived-${k}`}>{v}</strong>
        </span>
      ))}
    </p>
  );
}
