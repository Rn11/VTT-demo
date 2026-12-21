import {
  GRID_SIZE_MAX,
  GRID_SIZE_MIN,
  normalizeOffset,
  type GridPlacement,
  type Scene,
} from '@vtt/shared';
import { send } from '../../lib/socket';
import { useGame } from '../../lib/store';
import { t } from '../../i18n';
import { NumField } from '../NumField';

/** Felder je Seite im aufgezogenen Rahmen. */
const CELL_CHOICES = [1, 2, 3, 5, 10];
const SIZE_STEP = 0.1;
const OFFSET_STEP = 1;

const round2 = (n: number) => Math.round(n * 100) / 100;

function Stepper({
  label,
  value,
  step,
  onSet,
}: {
  label: string;
  value: number;
  step: number;
  onSet: (v: number) => void;
}) {
  return (
    <div className="flyout-row grid-step">
      <span className="flyout-label">{label}</span>
      <button
        type="button"
        className="secondary"
        aria-label={t('gridAlignLess', { label })}
        onClick={() => onSet(round2(value - step))}
      >
        −
      </button>
      <NumField
        decimal
        aria-label={label}
        value={value}
        min={-GRID_SIZE_MAX}
        max={GRID_SIZE_MAX}
        onCommit={(v) => v !== null && v !== value && onSet(round2(v))}
      />
      <button
        type="button"
        className="secondary"
        aria-label={t('gridAlignMore', { label })}
        onClick={() => onSet(round2(value + step))}
      >
        +
      </button>
    </div>
  );
}

/** Optionen des Werkzeugs „Raster ausrichten“: Felder im Rahmen und Nachstellen. */
export function GridAlign({ scene }: { scene: Scene }) {
  const cells = useGame((s) => s.alignCells);
  const setCells = useGame((s) => s.setAlignCells);
  const hex = scene.gridType === 'hex';

  const set = (patch: Partial<GridPlacement>) => {
    const next = { ...scene, ...patch };
    const gridSize = Math.min(GRID_SIZE_MAX, Math.max(GRID_SIZE_MIN, next.gridSize));
    const o = normalizeOffset(scene.gridType, gridSize, next.gridOffsetX, next.gridOffsetY);
    send({
      type: 'scene.update',
      id: scene.id,
      gridSize,
      gridOffsetX: o.x,
      gridOffsetY: o.y,
    });
  };

  return (
    <>
      <p className="flyout-note">{t(hex ? 'gridAlignNoteHex' : 'gridAlignNote')}</p>
      <label className="flyout-check">
        {t('gridAlignCells')}
        <select value={cells} onChange={(e) => setCells(Number(e.target.value))}>
          {CELL_CHOICES.map((n) => (
            <option key={n} value={n}>
              {hex ? n : `${n} × ${n}`}
            </option>
          ))}
        </select>
      </label>
      <Stepper
        label={t('gridAlignSize')}
        value={scene.gridSize}
        step={SIZE_STEP}
        onSet={(gridSize) => set({ gridSize })}
      />
      <Stepper
        label={t('gridAlignX')}
        value={scene.gridOffsetX}
        step={OFFSET_STEP}
        onSet={(gridOffsetX) => set({ gridOffsetX })}
      />
      <Stepper
        label={t('gridAlignY')}
        value={scene.gridOffsetY}
        step={OFFSET_STEP}
        onSet={(gridOffsetY) => set({ gridOffsetY })}
      />
      <button
        type="button"
        className="secondary"
        disabled={scene.gridOffsetX === 0 && scene.gridOffsetY === 0}
        onClick={() => set({ gridOffsetX: 0, gridOffsetY: 0 })}
      >
        {t('gridAlignReset')}
      </button>
    </>
  );
}
