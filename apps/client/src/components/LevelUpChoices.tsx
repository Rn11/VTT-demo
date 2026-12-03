import {
  ABILITY_SHORT,
  ASI_ABILITIES,
  ASI_SCORE_MAX,
  FEAT_MAX_CHARS,
  SUBCLASSES,
  SUBCLASS_MAX_CHARS,
  fieldNumber,
  type AsiAbility,
  type AsiChoice,
  type Character,
  type DndClassKey,
} from '@vtt/shared';
import { lang, t } from '../i18n';

/** Wahl im Aufstiegsdialog: Unterklasse (SRD, eigene, später) und Attributswerterhöhung. */

const L = () => (lang === 'en' ? 1 : 0);

export type SubPick = { mode: 'srd' } | { mode: 'later' } | { mode: 'custom'; text: string };

export function subValue(pick: SubPick, key: DndClassKey | null): string | undefined {
  if (pick.mode === 'later' || !key) return undefined;
  if (pick.mode === 'srd') return SUBCLASSES[key].name[L()];
  return pick.text.trim() || undefined;
}

export function SubclassChoice({
  cls,
  value,
  onChange,
}: {
  cls: DndClassKey;
  value: SubPick;
  onChange: (v: SubPick) => void;
}) {
  return (
    <div className="levelup-choice">
      <label className="field">
        <span>{t('levelUpSubclass')}</span>
        <select
          aria-label={t('levelUpSubclass')}
          value={value.mode}
          onChange={(e) => {
            const mode = e.target.value as SubPick['mode'];
            onChange(mode === 'custom' ? { mode, text: '' } : { mode });
          }}
        >
          <option value="srd">{SUBCLASSES[cls].name[L()]}</option>
          <option value="custom">{t('levelUpSubCustom')}</option>
          <option value="later">{t('levelUpSubLater')}</option>
        </select>
      </label>
      {value.mode === 'custom' && (
        <input
          type="text"
          aria-label={t('levelUpSubName')}
          placeholder={t('levelUpSubName')}
          maxLength={SUBCLASS_MAX_CHARS}
          value={value.text}
          onChange={(e) =>
            onChange({ mode: 'custom', text: e.target.value.replace(/[()/,;]/g, '') })
          }
        />
      )}
    </div>
  );
}

export type AsiPick =
  | { mode: 'two'; a: AsiAbility }
  | { mode: 'split'; a: AsiAbility; b: AsiAbility }
  | { mode: 'feat'; text: string }
  | { mode: 'later' };

export function asiValue(pick: AsiPick): AsiChoice | undefined {
  if (pick.mode === 'two') return { plus: [pick.a, pick.a] };
  if (pick.mode === 'split') return { plus: [pick.a, pick.b] };
  if (pick.mode === 'feat' && pick.text.trim()) return { feat: pick.text.trim() };
  return undefined;
}

function AbilitySelect({
  c,
  value,
  need,
  label,
  onChange,
}: {
  c: Character;
  value: AsiAbility;
  need: number;
  label: string;
  onChange: (v: AsiAbility) => void;
}) {
  return (
    <select
      aria-label={label}
      value={value}
      onChange={(e) => onChange(e.target.value as AsiAbility)}
    >
      {ASI_ABILITIES.map((k) => {
        const score = fieldNumber(c.values[k]) ?? 10;
        return (
          <option key={k} value={k} disabled={score + need > ASI_SCORE_MAX}>
            {ABILITY_SHORT[k][L()]} ({score})
          </option>
        );
      })}
    </select>
  );
}

/** Erstes Attribut, das noch `need` Punkte verträgt. */
const firstOpen = (c: Character, need: number, not?: AsiAbility): AsiAbility =>
  ASI_ABILITIES.find(
    (k) => k !== not && (fieldNumber(c.values[k]) ?? 10) + need <= ASI_SCORE_MAX,
  ) ?? 'str';

export function defaultAsi(c: Character): AsiPick {
  return { mode: 'two', a: firstOpen(c, 2) };
}

export function AsiChoiceField({
  c,
  value,
  onChange,
}: {
  c: Character;
  value: AsiPick;
  onChange: (v: AsiPick) => void;
}) {
  const modes = [
    ['two', 'levelUpAsiTwo'],
    ['split', 'levelUpAsiSplit'],
    ['feat', 'levelUpAsiFeat'],
    ['later', 'levelUpSubLater'],
  ] as const;
  const setMode = (m: AsiPick['mode']) => {
    if (m === 'two') onChange({ mode: m, a: firstOpen(c, 2) });
    else if (m === 'split') {
      const a = firstOpen(c, 1);
      onChange({ mode: m, a, b: firstOpen(c, 1, a) });
    } else if (m === 'feat') onChange({ mode: m, text: '' });
    else onChange({ mode: m });
  };
  return (
    <fieldset className="levelup-choice" data-testid="levelup-asi">
      <legend>{t('levelUpAsi')}</legend>
      <div className="levelup-hp" role="radiogroup" aria-label={t('levelUpAsi')}>
        {modes.map(([m, key]) => (
          <label key={m} className="check">
            <input
              type="radio"
              name={`levelup-asi-${c.id}`}
              checked={value.mode === m}
              onChange={() => setMode(m)}
            />
            {t(key)}
          </label>
        ))}
      </div>
      {value.mode === 'two' && (
        <AbilitySelect
          c={c}
          need={2}
          label={t('levelUpAsiAbility')}
          value={value.a}
          onChange={(a) => onChange({ ...value, a })}
        />
      )}
      {value.mode === 'split' && (
        <div className="row">
          <AbilitySelect
            c={c}
            need={1}
            label={`${t('levelUpAsiAbility')} 1`}
            value={value.a}
            onChange={(a) =>
              onChange({ ...value, a, b: a === value.b ? firstOpen(c, 1, a) : value.b })
            }
          />
          <AbilitySelect
            c={c}
            need={1}
            label={`${t('levelUpAsiAbility')} 2`}
            value={value.b}
            onChange={(b) =>
              onChange({ ...value, b, a: b === value.a ? firstOpen(c, 1, b) : value.a })
            }
          />
        </div>
      )}
      {value.mode === 'feat' && (
        <input
          type="text"
          aria-label={t('levelUpFeatName')}
          placeholder={t('levelUpFeatName')}
          maxLength={FEAT_MAX_CHARS}
          value={value.text}
          onChange={(e) => onChange({ mode: 'feat', text: e.target.value })}
        />
      )}
    </fieldset>
  );
}
