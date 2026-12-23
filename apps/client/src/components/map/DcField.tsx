import { DOOR_MAX_DC } from '@vtt/shared';
import { NumField } from '../NumField';

/** SG für einen Versuch der Spieler; leer = geht nicht. */
export function DcField(props: {
  label: string;
  hint: string;
  value: number | null;
  onCommit(dc: number | null): void;
}) {
  const { label, hint, value, onCommit } = props;
  return (
    <label className="flyout-check" title={hint}>
      {label}
      <NumField
        className="num-small"
        aria-label={label}
        placeholder="–"
        value={value}
        nullable
        min={1}
        max={DOOR_MAX_DC}
        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        onCommit={(v) => v !== value && onCommit(v)}
      />
    </label>
  );
}
