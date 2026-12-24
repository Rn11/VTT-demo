import {
  MASTERY_KEYS,
  WEAPON_KINDS,
  masteredKinds,
  masteryChoices,
  masterySlots,
  type Character,
  type WeaponKind,
} from '@vtt/shared';
import { editionOf } from '../lib/edition';
import { send } from '../lib/socket';
import { useGame } from '../lib/store';
import { lang, t } from '../i18n';

const kindName = (k: WeaponKind): string =>
  lang === 'de' ? WEAPON_KINDS[k].de[0] : WEAPON_KINDS[k].en;

const kindText = (k: WeaponKind): string =>
  `${kindName(k)} (${t(`mastery_${WEAPON_KINDS[k].mastery}`)})`;

/** Beherrschte Waffenarten wählen (Regelstand 2024); leer = aus dem Inventar aufgefüllt. */
export function MasterySelects({ c, editable }: { c: Character; editable: boolean }) {
  const edition = useGame(editionOf);
  const slots = masterySlots(edition, c);
  if (!slots) return null;
  const keys = MASTERY_KEYS.slice(0, slots);
  const choices = masteryChoices(c)
    .slice()
    .sort((a, b) => kindName(a).localeCompare(kindName(b), lang));
  const mastered = masteredKinds(edition, c);
  return (
    <div data-testid="weapon-masteries">
      {keys.map((key, i) => {
        const free = choices.filter((k) => !keys.some((o) => o !== key && c.values[o] === k));
        const value = free.find((k) => k === c.values[key]) ?? '';
        return (
          <label key={key} className="fighting-style">
            {t('weaponMastery')}
            <select
              value={value}
              disabled={!editable}
              data-testid={`mastery-${i + 1}`}
              onChange={(e) =>
                send({ type: 'character.update', id: c.id, values: { [key]: e.target.value } })
              }
            >
              <option value="">{t('masteryAuto')}</option>
              {free.map((k) => (
                <option key={k} value={k}>
                  {kindText(k)}
                </option>
              ))}
            </select>
            {value && (
              <span className="muted small">{t(`masteryHint_${WEAPON_KINDS[value].mastery}`)}</span>
            )}
          </label>
        );
      })}
      <p className="muted small" data-testid="mastered">
        {t('masteryNow', { list: mastered.map(kindText).join(', ') || '–' })}
      </p>
    </div>
  );
}
