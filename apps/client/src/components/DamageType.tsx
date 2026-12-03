import { DAMAGE_TYPES, type DamageType, type Defense } from '@vtt/shared';
import { t, type TextKey } from '../i18n';

/** Anzeigename einer Schadensart. */
export const damageTypeName = (type: DamageType): string => t(`dmg_${type}` as TextKey);

/** Überschrift je Abwehr-Liste. */
export const DEFENSE_LABEL: Record<Defense, TextKey> = {
  resist: 'defResist',
  immune: 'defImmune',
  vulnerable: 'defVulnerable',
};

/** Anzeigename einer Abwehr („resistent“). */
export const defenseName = (d: Defense): string => t(`def_${d}` as TextKey);

interface SelectProps {
  value: DamageType | undefined;
  onChange: (type: DamageType | undefined) => void;
  /** Bezeichnung für Screenreader (z. B. Name des Gegenstands). */
  label: string;
  disabled?: boolean;
}

/** Auswahl der Schadensart (leer = ohne Art). */
export function DamageTypeSelect({ value, onChange, label, disabled }: SelectProps) {
  return (
    <select
      className="small dmg-type"
      aria-label={`${t('dmgType')}: ${label}`}
      title={t('dmgType')}
      data-testid="dmg-type"
      value={value ?? ''}
      disabled={disabled}
      onChange={(e) => onChange((e.target.value || undefined) as DamageType | undefined)}
    >
      <option value="">{t('dmgTypeNone')}</option>
      {DAMAGE_TYPES.map((x) => (
        <option key={x} value={x}>
          {damageTypeName(x)}
        </option>
      ))}
    </select>
  );
}

/** Kennzeichen „🛡 resistent“ hinter einem Ziel (nur SL sieht die Abwehr). */
export function DefenseTag({ defense }: { defense: Defense | undefined }) {
  if (!defense) return null;
  return (
    <span className={`defense defense-${defense}`} data-testid="defense">
      {' '}
      {defense === 'vulnerable' ? '⚠' : '🛡'} {defenseName(defense)}
    </span>
  );
}
