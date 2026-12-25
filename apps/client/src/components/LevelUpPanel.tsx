import { useEffect, useState } from 'react';
import { HP_FIXED_MAX, LEVEL_TEMPLATES, levelUpTo, type Character, type HpMode } from '@vtt/shared';
import { send } from '../lib/socket';
import { useGame } from '../lib/store';
import { useBook } from '../lib/book';
import { editionOf } from '../lib/edition';
import { lang, t } from '../i18n';
import { LevelFields, LevelHints, LevelPreview } from './LevelFields';
import { EMPTY_LEVEL, levelReady, viewLevel, type LevelDraft } from './levelDraft';

const FLASH_MS = 1600;

/**
 * Geführter Stufenaufstieg im Bogen (D&D 5e mit Klasse, Shadowdark nur Stufe + TP).
 * Vorschau rechnet lokal, Wurf und Speichern übernimmt der Server.
 */
export function LevelUpPanel({ c, editable }: { c: Character; editable: boolean }) {
  const edition = useGame(editionOf);
  const book = useBook();
  const [open, setOpen] = useState(false);
  const [flash, setFlash] = useState(false);
  const [draft, setDraft] = useState<LevelDraft>(EMPTY_LEVEL);
  const [hp, setHp] = useState<HpMode>('roll');
  const [fixed, setFixed] = useState(1);
  useEffect(() => {
    if (!flash) return;
    const id = window.setTimeout(() => setFlash(false), FLASH_MS);
    return () => window.clearTimeout(id);
  }, [flash]);

  if (!editable || !LEVEL_TEMPLATES.has(c.templateId)) return null;
  const ready = levelUpTo(c) !== null;
  const view = open ? viewLevel(c, draft, edition, book) : null;
  const plan = view?.plan;
  const dnd = c.templateId === 'dnd5e';

  const confirm = () => {
    if (!view) return;
    const { cls, ...choice } = view.choice;
    const pickDie = !dnd || (view.cls === '' && typeof plan === 'object' && plan.cls === null);
    send({
      type: 'character.levelUp',
      id: c.id,
      ...(dnd && cls ? { cls } : {}),
      ...(pickDie && draft.die ? { die: draft.die } : {}),
      hp,
      ...(hp === 'fixed' ? { hpFixed: fixed } : {}),
      ...choice,
      lang,
    });
    setOpen(false);
    setFlash(true);
  };

  return (
    <div className={`levelup${flash ? ' levelup-flash' : ''}`}>
      <button
        type="button"
        className={`secondary small${ready ? ' levelup-ready' : ''}`}
        aria-expanded={open}
        title={ready ? t('levelUpReady') : undefined}
        onClick={() => {
          if (!open) {
            setDraft(EMPTY_LEVEL);
          }
          setOpen(!open);
        }}
      >
        ⬆ {t('levelUp')}
      </button>
      {open && (
        <fieldset className="levelup-form" data-testid="levelup">
          <legend>{t('levelUp')}</legend>
          {view && <LevelFields c={c} view={view} draft={draft} onChange={setDraft} />}
          <div className="levelup-hp" role="radiogroup" aria-label={t('levelUpHp')}>
            {(['roll', 'average', 'fixed'] as const).map((m) => (
              <label key={m} className="check">
                <input
                  type="radio"
                  name={`levelup-hp-${c.id}`}
                  checked={hp === m}
                  onChange={() => setHp(m)}
                />
                {t(
                  m === 'roll'
                    ? 'levelUpRoll'
                    : m === 'average'
                      ? 'levelUpAverage'
                      : 'levelUpFixed',
                )}
              </label>
            ))}
            {hp === 'fixed' && (
              <input
                type="number"
                className="num"
                aria-label={t('levelUpFixed')}
                min={0}
                max={HP_FIXED_MAX}
                value={fixed}
                onChange={(e) =>
                  setFixed(
                    Math.min(HP_FIXED_MAX, Math.max(0, Math.trunc(Number(e.target.value)) || 0)),
                  )
                }
              />
            )}
          </div>
          {view && <LevelHints view={view} />}
          {typeof plan === 'object' && <LevelPreview plan={plan} hp={hp} fixed={fixed} />}
          <div className="row">
            <button type="button" disabled={!view || !levelReady(view)} onClick={confirm}>
              {t('levelUpConfirm')}
            </button>
            <button type="button" className="secondary" onClick={() => setOpen(false)}>
              {t('cancel')}
            </button>
          </div>
        </fieldset>
      )}
    </div>
  );
}
