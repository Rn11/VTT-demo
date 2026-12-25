import { useState } from 'react';
import {
  FORM_MODES,
  FORM_TEMPLATE,
  durationText,
  formModes,
  mayTakeForm,
  wildShapeItem,
  type Character,
  type CompendiumEntry,
  type FormMode,
} from '@vtt/shared';
import { editionOf, editionText } from '../lib/edition';
import { useGame } from '../lib/store';
import { send } from '../lib/socket';
import { entryName, filterEntries } from '../lib/compendium';
import { lang, t } from '../i18n';

const NO_ENTRIES: readonly CompendiumEntry[] = [];

/** Laufende Gestalt mit eigenen TP und Knopf zurück. */
function ActiveForm({ c, editable }: { c: Character; editable: boolean }) {
  const form = c.form!;
  const isGm = useGame((s) => s.me?.role === 'gm');
  const endHint = form.ownHp ? editionText('shapeEndHint', '2024') : 'shapeEndHint';
  return (
    <fieldset className="sheet-form" data-testid="shape">
      <legend>{t('shapeTitle')}</legend>
      <div className="row">
        <strong>
          🐾 {t('shapeActive', { mode: t(`shapeMode_${form.mode}`), name: form.name })}
        </strong>
        {form.hp !== null && (
          <span className="muted">
            {t('shapeOwnHp', { hp: form.hp, max: form.hpMax ?? form.hp })}
          </span>
        )}
        {form.left !== undefined && (
          <span className="muted" title={t('shapeLeftHint')}>
            ⏳ {t('shapeLeft', { time: durationText(form.left) })}
          </span>
        )}
        {editable && (isGm || !form.foreign) && (
          <button
            type="button"
            className="small"
            onClick={() => send({ type: 'form.end', characterId: c.id })}
          >
            {t('shapeEnd')}
          </button>
        )}
      </div>
      <p className="muted small">{t(endHint)}</p>
    </fieldset>
  );
}

/** Tiergestalt/Verwandlung (D&D 5e): Spieler erlaubte Tiere, SL jedes Monster. */
export function SheetForm({ c, editable }: { c: Character; editable: boolean }) {
  const isGm = useGame((s) => s.me?.role === 'gm');
  const custom = useGame((s) => s.compendium);
  const edition = useGame(editionOf);
  const own = formModes(c);
  const modes: readonly FormMode[] = isGm ? FORM_MODES : own;
  const [picked, setMode] = useState<FormMode | null>(null);
  const [form, setForm] = useState('');
  const sheets = useGame((s) => s.characters);
  const [caster, setCaster] = useState<string | null>(null);
  if (c.form) return <ActiveForm c={c} editable={editable} />;
  const mode = picked && modes.includes(picked) ? picked : (own[0] ?? modes.at(-1));
  if (!editable || !mode || c.templateId !== FORM_TEMPLATE) return null;
  const options = filterEntries(isGm ? Object.values(custom) : NO_ENTRIES, 'monster', '', {
    edition,
  }).filter((e) => e.monster && (isGm || mayTakeForm(edition, c, e, mode)));
  const chosen = options.find((e) => e.id === form) ?? options[0];
  // Wirker der Verwandlung: Spieler immer selbst, die SL wählt (leer = ohne Dauer).
  const casters = Object.values(sheets).filter((x) => x.templateId === FORM_TEMPLATE);
  const picksCaster = isGm && mode === 'polymorph';
  const casterId = caster ?? (own.includes('polymorph') ? c.id : '');
  const uses = mode === 'wild' ? wildShapeItem(c.items) : undefined;
  return (
    <fieldset className="sheet-form" data-testid="shape">
      <legend>{t('shapeTitle')}</legend>
      <div className="row">
        {modes.length > 1 && (
          <select
            aria-label={t('shapeMode')}
            value={mode}
            onChange={(e) => setMode(e.target.value as FormMode)}
          >
            {modes.map((m) => (
              <option key={m} value={m}>
                {t(`shapeMode_${m}`)}
              </option>
            ))}
          </select>
        )}
        {chosen ? (
          <>
            <select
              aria-label={t('shapeForm')}
              value={chosen.id}
              onChange={(e) => setForm(e.target.value)}
            >
              {options.map((e) => (
                <option key={e.id} value={e.id}>
                  {entryName(e)} ({e.monster!.cr})
                </option>
              ))}
            </select>
            {picksCaster && (
              <select
                aria-label={t('shapeCaster')}
                title={t('shapeCasterHint')}
                value={casterId}
                onChange={(e) => setCaster(e.target.value)}
              >
                <option value="">{t('shapeNoCaster')}</option>
                {casters.map((x) => (
                  <option key={x.id} value={x.id}>
                    {t('shapeCasterOption', { name: x.name })}
                  </option>
                ))}
              </select>
            )}
            <button
              type="button"
              className="small"
              disabled={uses?.uses === 0}
              title={uses?.uses === 0 ? t('useEmpty') : undefined}
              onClick={() =>
                send({
                  type: 'form.take',
                  characterId: c.id,
                  entryId: chosen.id,
                  mode,
                  lang,
                  ...(picksCaster && casterId ? { caster: casterId } : {}),
                })
              }
            >
              🐾 {t('shapeTake')}
            </button>
            {uses && <span className="muted small">{t('shapeUses', { n: uses.uses ?? 0 })}</span>}
          </>
        ) : (
          <span className="muted small">{t('shapeNone')}</span>
        )}
      </div>
      <p className="muted small">{t(editionText(`shapeHint_${mode}`, edition))}</p>
    </fieldset>
  );
}
