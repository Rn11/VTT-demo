import type { Advantage } from '@vtt/shared';
import { t, type TextKey } from '../i18n';

const MODES: { mode: Advantage; key: TextKey; label: string }[] = [
  { mode: 'advantage', key: 'advAdvantage', label: '▲' },
  { mode: 'disadvantage', key: 'advDisadvantage', label: '▼' },
];

/** Würfelknopf mit Vorteil/Nachteil daneben (`plain`: Prozentwurf, ohne). */
export function RollButtons(props: {
  label: string;
  plain?: boolean;
  testId?: string;
  onRoll(mode?: Advantage): void;
}) {
  const { label, plain = false, testId, onRoll } = props;
  return (
    <span className="check-roll">
      <button type="button" className="small" data-testid={testId} onClick={() => onRoll()}>
        🎲 {label}
      </button>
      {!plain &&
        MODES.map((m) => (
          <button
            key={m.mode}
            type="button"
            className="small secondary"
            title={t(m.key)}
            aria-label={`${label} (${t(m.key)})`}
            onClick={() => onRoll(m.mode)}
          >
            {m.label}
          </button>
        ))}
    </span>
  );
}
