import { HEIGHT_MAX, HEIGHT_MIN, heightInUnits, heightOf, type Token } from '@vtt/shared';
import { send } from '../lib/socket';
import { useGame } from '../lib/store';
import { t } from '../i18n';
import { NumField } from './NumField';

/** Höhe einer Figur über dem Boden: Eingabe in Szeneneinheiten, −/+ je ein Feld. */
export function HeightControl({ token }: { token: Token }) {
  const scene = useGame((s) => s.scenes[token.sceneId]);
  // Abgelehnt (z. B. Bewegung verbraucht): Eingabe verwerfen, wirkliche Höhe zeigen.
  const lastError = useGame((s) => s.errors.at(-1)?.id);
  if (!scene) return null;
  const cells = heightOf(token);
  const set = (next: number) => {
    const elevation = Math.min(HEIGHT_MAX, Math.max(HEIGHT_MIN, next));
    if (elevation !== cells) send({ type: 'token.elevate', id: token.id, elevation });
  };
  const shown = heightInUnits(cells, scene);
  return (
    <div className="height-control" role="group" aria-label={t('tokenHeight')}>
      <span title={t('tokenHeightHint')}>{t('tokenHeight')}</span>
      <button
        type="button"
        className="secondary small"
        aria-label={t('heightDown')}
        onClick={() => set(cells - 1)}
      >
        −
      </button>
      <NumField
        key={lastError}
        className="narrow"
        aria-label={`${t('tokenHeight')} (${scene.gridUnit})`}
        data-testid="token-height"
        value={shown}
        decimal
        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        min={heightInUnits(HEIGHT_MIN, scene)}
        max={heightInUnits(HEIGHT_MAX, scene)}
        // Unverändert verlassen: gerundete Anzeige nicht als neue Höhe zurückschreiben.
        onCommit={(v) => v !== null && v !== shown && set(v / scene.gridDistance)}
      />
      <span className="muted">{scene.gridUnit}</span>
      <button
        type="button"
        className="secondary small"
        aria-label={t('heightUp')}
        onClick={() => set(cells + 1)}
      >
        +
      </button>
    </div>
  );
}
