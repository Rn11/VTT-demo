import {
  SLOT_TEMPLATES,
  SPELL_LEVEL_MAX,
  slotKey,
  slotMaxKey,
  spellSlots,
  type Character,
  type RestKind,
} from '@vtt/shared';
import { send } from '../lib/socket';
import { t } from '../i18n';

const LEVELS = Array.from({ length: SPELL_LEVEL_MAX }, (_, i) => i + 1);

/** Ganze Zahl 0–99 oder leer. */
function slotValue(raw: string): number | '' {
  if (raw.trim() === '') return '';
  const n = Math.trunc(Number(raw));
  return Number.isFinite(n) ? Math.min(Math.max(n, 0), 99) : '';
}

/**
 * Zauberplätze (D&D 5e: übrig/maximal je Grad) und Rast-Knöpfe. Wirken zieht Plätze
 * automatisch ab, die lange Rast füllt sie wieder auf.
 */
export function SheetResources({ c, editable }: { c: Character; editable: boolean }) {
  const hasSlots = SLOT_TEMPLATES.has(c.templateId);
  const slots = spellSlots(c.values);
  if (!editable && slots.length === 0) return null;
  const set = (values: Character['values']) => send({ type: 'character.update', id: c.id, values });
  const rest = (kind: RestKind) => send({ type: 'character.rest', id: c.id, kind });
  const shown = editable ? LEVELS : slots.map((s) => s.level);

  return (
    <fieldset className="sheet-resources" data-testid="sheet-resources">
      <legend>{hasSlots ? t('spellSlots') : t('rest')}</legend>
      {hasSlots && (
        <div className="slot-grid" role="group" aria-label={t('spellSlots')}>
          {shown.map((level) => {
            const s = slots.find((x) => x.level === level);
            return (
              <label key={level} className={`slot${s ? '' : ' unused'}`}>
                <span className="small muted">{t('slotLevel', { level })}</span>
                <span className="slot-values">
                  <input
                    key={`l${s?.left ?? ''}`}
                    className="num"
                    inputMode="numeric"
                    aria-label={t('slotLeft', { level })}
                    title={t('slotLeft', { level })}
                    defaultValue={s ? String(s.left) : ''}
                    disabled={!editable || !s}
                    onBlur={(e) => {
                      const v = slotValue(e.target.value);
                      if (s && v !== s.left) set({ [slotKey(level)]: v === '' ? s.max : v });
                    }}
                  />
                  /
                  <input
                    key={`m${s?.max ?? ''}`}
                    className="num"
                    inputMode="numeric"
                    aria-label={t('slotMax', { level })}
                    title={t('slotMax', { level })}
                    defaultValue={s ? String(s.max) : ''}
                    disabled={!editable}
                    onBlur={(e) => {
                      const v = slotValue(e.target.value);
                      if (v === (s?.max ?? '')) return;
                      // Neues Maximum: Stand gleich voll.
                      set({ [slotMaxKey(level)]: v, [slotKey(level)]: v });
                    }}
                  />
                </span>
              </label>
            );
          })}
        </div>
      )}
      {editable && (
        <div className="row rest-buttons">
          <button
            type="button"
            className="secondary small"
            title={t('restShortHint')}
            onClick={() => rest('short')}
          >
            ☕ {t('restShort')}
          </button>
          <button
            type="button"
            className="secondary small"
            title={t('restLongHint')}
            onClick={() => rest('long')}
          >
            🌙 {t('restLong')}
          </button>
        </div>
      )}
    </fieldset>
  );
}
