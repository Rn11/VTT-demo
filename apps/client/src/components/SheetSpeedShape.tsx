import {
  currentShape,
  shapeSpeedValues,
  shapeSpeeds,
  FORM_TEMPLATE,
  type Character,
} from '@vtt/shared';
import { send } from '../lib/socket';
import { t } from '../i18n';

const TRUE_FORM = 'true';
/** Gewählte Gestalt, deren Zeile inzwischen aus dem Bogentext verschwunden ist. */
const UNKNOWN = 'unknown';

/** Gestaltwandler (D&D 5e): Bewegung der gewählten Gestalt in den Bogen übernehmen. */
export function SheetSpeedShape({ c, editable }: { c: Character; editable: boolean }) {
  if (!editable || c.templateId !== FORM_TEMPLATE || c.form) return null;
  const shapes = shapeSpeeds(c.values);
  const now = currentShape(c.values);
  if (!shapes.length && now === null) return null;
  const picked = shapes.findIndex((s) => s.label === now);
  const lost = now !== null && picked < 0;
  const pick = (value: string) =>
    value !== UNKNOWN &&
    send({
      type: 'character.update',
      id: c.id,
      values: shapeSpeedValues(
        c.values,
        value === TRUE_FORM ? null : (shapes[Number(value)] ?? null),
      ),
    });
  return (
    <div className="row" data-testid="speed-shape">
      <label className="inline small">
        {t('speedShape')}
        <select
          title={t('speedShapeHint')}
          value={lost ? UNKNOWN : picked < 0 ? TRUE_FORM : picked}
          onChange={(e) => pick(e.target.value)}
        >
          {lost && <option value={UNKNOWN}>{now || t('speedShapeGrounded')}</option>}
          <option value={TRUE_FORM}>{t('speedShapeTrue')}</option>
          {shapes.map((s, i) => (
            <option key={`${i}|${s.label}`} value={i}>
              {t(s.fly ? 'speedShapeFly' : 'speedShapeWalk', {
                name: s.label || t('speedShapeGrounded'),
                speed: s.speed,
                fly: s.fly,
              })}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}
