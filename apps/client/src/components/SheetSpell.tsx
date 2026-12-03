import {
  SAVE_ABILITIES,
  SAVE_TEMPLATES,
  germanExpression,
  spellDc,
  type Character,
  type SaveAbility,
  type SheetItem,
  type SpellSave,
} from '@vtt/shared';
import { useShallow } from 'zustand/react/shallow';
import { useGame } from '../lib/store';
import { targetNames } from '../lib/attack';
import { castSpell, saveTargets, SAVE_ABILITY_KEY } from '../lib/save';
import { t } from '../i18n';

interface Props {
  c: Character;
  it: SheetItem;
  editable: boolean;
  onChange: (save: SheetItem['save']) => void;
}

/** Hat der Würfelausdruck echte Würfel (sonst kein Schaden)? */
const hasDice = (roll: string) => /\d*[dw]\d+/i.test(roll);

/** Zauberzeile einer Fähigkeit: Rettungswurf-Attribut, halb bei Erfolg, SG vom Bogen, Wirken. */
export function SheetSpell({ c, it, editable, onChange }: Props) {
  const targets = useGame(useShallow((s) => (editable ? saveTargets(s, c.id) : [])));
  const names = useGame((s) => targetNames(s, targets));
  if (!SAVE_TEMPLATES.has(c.templateId) || it.kind !== 'ability') return null;
  const save = it.save;
  if (!editable && !save) return null;
  const dc = spellDc(c);
  const set = (p: Partial<SpellSave>) =>
    onChange({ ability: save?.ability ?? 'dex', half: save?.half ?? true, ...p });
  const cast = () =>
    save &&
    castSpell({
      label: it.name,
      as: c.id,
      ability: save.ability,
      dc,
      half: save.half,
      damage: hasDice(it.roll) ? it.roll : undefined,
      targetIds: targets,
    });

  return (
    <div className="row sheet-weapon sheet-spell" data-testid={`spell-${it.name}`}>
      {editable && (
        <select
          aria-label={`${t('saveRoll')}: ${it.name}`}
          value={save?.ability ?? ''}
          onChange={(e) =>
            e.target.value ? set({ ability: e.target.value as SaveAbility }) : onChange(undefined)
          }
        >
          <option value="">{t('saveNone')}</option>
          {SAVE_ABILITIES.map((a) => (
            <option key={a} value={a}>
              {t(SAVE_ABILITY_KEY[a])}
            </option>
          ))}
        </select>
      )}
      {save && editable && (
        <label className="inline small">
          <input
            type="checkbox"
            checked={save.half}
            onChange={(e) => set({ half: e.target.checked })}
          />
          {t('saveHalf')}
        </label>
      )}
      {save && (
        <>
          <span className="small weapon-stats" data-testid="spell-stats">
            🛡 {t('saveDc', { dc })}
            {hasDice(it.roll) && ` · ${germanExpression(it.roll)}`}
          </span>
          {editable && (
            <button
              type="button"
              className={`small ${targets.length ? '' : 'secondary'}`}
              title={t(targets.length ? 'spellCastHint' : 'spellCastNoTargets', { names, dc })}
              onClick={cast}
            >
              {t('spellCast')}
              {targets.length > 0 && ' 🎯'}
            </button>
          )}
        </>
      )}
    </div>
  );
}
