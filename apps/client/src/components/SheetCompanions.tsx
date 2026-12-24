import { useState } from 'react';
import { companionForms, MAX_COMPANIONS, type Character } from '@vtt/shared';
import { useShallow } from 'zustand/react/shallow';
import { editionOf } from '../lib/edition';
import { useGame } from '../lib/store';
import { send } from '../lib/socket';
import { companionsOf, formName } from '../lib/summons';
import { lang, t } from '../i18n';

/** Begleiter (Tiergefährte, Reittier …): eigene Bögen, die am Charakter hängen. */
export function SheetCompanions({ c, editable }: { c: Character; editable: boolean }) {
  const list = useGame(useShallow((s) => companionsOf(s.characters, c)));
  const forms = companionForms(useGame(editionOf));
  const [picked, setForm] = useState('');
  // Nach einem Wechsel des Regelstands gilt die alte Wahl nicht mehr.
  const form = forms.includes(picked) ? picked : forms[0]!;
  // Nur D&D-Bögen; Begleiter haben keine eigenen Begleiter.
  if (c.templateId !== 'dnd5e' || c.companionOf) return null;
  if (!editable && list.length === 0) return null;
  return (
    <fieldset data-testid="companions">
      <legend>{t('companions')}</legend>
      {list.length === 0 && <p className="muted small">{t('companionsNone')}</p>}
      {list.map((x) => (
        <div key={x.id} className="row">
          <span>🐾 {x.name}</span>
          {editable && (
            <button
              type="button"
              className="small secondary danger"
              aria-label={t('companionRemove', { name: x.name })}
              onClick={() => send({ type: 'companion.remove', id: x.id })}
            >
              ✕
            </button>
          )}
        </div>
      ))}
      {editable && list.length < MAX_COMPANIONS && (
        <div className="row">
          <select
            aria-label={t('summonForm')}
            value={form}
            onChange={(e) => setForm(e.target.value)}
          >
            {forms.map((f) => (
              <option key={f} value={f}>
                {formName(f)}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="small"
            onClick={() => send({ type: 'companion.add', characterId: c.id, entryId: form, lang })}
          >
            + {t('companionAdd')}
          </button>
        </div>
      )}
    </fieldset>
  );
}
