import {
  ABILITY_SHORT,
  ASI_ABILITIES,
  ASI_SCORE_MAX,
  CHARGEN_CLASSES,
  parseClasses,
  FEAT_MAX_CHARS,
  SUBCLASS_MAX_CHARS,
  featOptions,
  fieldNumber,
  initiateLists,
  initiateOptions,
  spellKeyOf,
  subclassData,
  untrainedSkills,
  type AsiAbility,
  type AsiChoice,
  type Character,
  type DndClassKey,
  type Edition,
  type FeatPick,
} from '@vtt/shared';
import { FeatFields } from './FeatFields';
import { featDone } from './chargen/draft2024';
import { lang, t } from '../i18n';

/** Wahl im Aufstiegsdialog: Unterklasse (SRD, eigene, später) und Attributswerterhöhung. */

const L = () => (lang === 'en' ? 1 : 0);

export type SubPick = { mode: 'srd' } | { mode: 'later' } | { mode: 'custom'; text: string };

export function subValue(
  edition: Edition,
  pick: SubPick,
  key: DndClassKey | null,
): string | undefined {
  if (pick.mode === 'later' || !key) return undefined;
  if (pick.mode === 'srd') return subclassData(edition, key).name[L()];
  return pick.text.trim() || undefined;
}

export function SubclassChoice({
  edition,
  cls,
  value,
  onChange,
}: {
  edition: Edition;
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
          <option value="srd">{subclassData(edition, cls).name[L()]}</option>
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
  /** Talent aus der Liste (Regelstand 2024). */
  | { mode: 'list'; pick: FeatPick }
  | { mode: 'feat'; text: string }
  | { mode: 'later' };

export function asiValue(pick: AsiPick): AsiChoice | undefined {
  if (pick.mode === 'two') return { plus: [pick.a, pick.a] };
  if (pick.mode === 'split') return { plus: [pick.a, pick.b] };
  if (pick.mode === 'list') return featDone(pick.pick) ? pick.pick : undefined;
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

/** Wichtigste Attribute der ersten Klasse, z. B. Weisheit beim Kleriker. */
const favored = (c: Character): readonly AsiAbility[] => {
  const cls = parseClasses(String(c.values['class'] ?? ''))[0]?.key;
  return cls ? CHARGEN_CLASSES[cls].primary : [];
};

/** Erstes Attribut (wichtige zuerst), das noch `need` Punkte verträgt. */
const firstOpen = (c: Character, need: number, not?: AsiAbility): AsiAbility =>
  [...favored(c), ...ASI_ABILITIES].find(
    (k) => k !== not && (fieldNumber(c.values[k]) ?? 10) + need <= ASI_SCORE_MAX,
  ) ?? 'str';

export function defaultAsi(c: Character): AsiPick {
  return { mode: 'two', a: firstOpen(c, 2) };
}

/** Was der Bogen bei der Talentwahl mitbringt. */
export interface FeatContext {
  edition: Edition;
  /** Epische Gaben wählbar (Stufe 19). */
  boon: boolean;
  caster: boolean;
  prof: number;
  /** Bogenwerte mit schon erhöhtem Übungsbonus, wie der Server sie prüft. */
  values: Character['values'];
  /** Gerade für die Klasse gewählte Zauber. */
  taken: readonly string[];
}

const listPick = (c: Character, ctx: FeatContext): AsiPick => {
  const keys = featOptions(c.values, ctx.boon, ctx.caster);
  return { mode: 'list', pick: { pick: (ctx.boon ? keys.at(-1) : keys[0]) ?? 'skilled' } };
};

/** Vorgabe: Auf Stufe 19 liegt die Epische Gabe nahe, sonst +2. */
export const defaultPick = (c: Character, ctx: FeatContext | null): AsiPick =>
  ctx?.boon ? listPick(c, ctx) : defaultAsi(c);

export function AsiChoiceField({
  c,
  feats,
  value,
  onChange,
}: {
  c: Character;
  /** `null` = Regelstand ohne Talentliste. */
  feats: FeatContext | null;
  value: AsiPick;
  onChange: (v: AsiPick) => void;
}) {
  const title = t(feats?.boon ? 'levelUpBoon' : 'levelUpAsi');
  const modes = [
    ['two', 'levelUpAsiTwo'],
    ['split', 'levelUpAsiSplit'],
    ...(feats ? ([['list', 'levelUpAsiList']] as const) : []),
    ['feat', feats ? 'levelUpAsiOwnFeat' : 'levelUpAsiFeat'],
    ['later', 'levelUpSubLater'],
  ] as const satisfies readonly (readonly [AsiPick['mode'], string])[];
  const setMode = (m: AsiPick['mode']) => {
    if (m === 'two') onChange({ mode: m, a: firstOpen(c, 2) });
    else if (m === 'split') {
      const a = firstOpen(c, 1);
      onChange({ mode: m, a, b: firstOpen(c, 1, a) });
    } else if (m === 'feat') onChange({ mode: m, text: '' });
    else if (m === 'list') {
      if (feats) onChange(listPick(c, feats));
    } else onChange({ mode: m });
  };
  return (
    <fieldset className="levelup-choice" data-testid="levelup-asi">
      <legend>{title}</legend>
      <div className="levelup-hp" role="radiogroup" aria-label={title}>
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
      {value.mode === 'list' && feats && (
        <FeatFields
          testId="levelup-feat"
          value={value.pick}
          onChange={(pick) => onChange({ mode: 'list', pick })}
          keys={featOptions(c.values, feats.boon, feats.caster)}
          spells={(f, level) =>
            f.list
              ? initiateOptions(feats.edition, f.list, level, c.items).filter(
                  (e) => !feats.taken.includes(spellKeyOf(e)),
                )
              : []
          }
          skills={untrainedSkills(feats.values, feats.prof)}
          lists={initiateLists(c.values)}
          values={c.values}
        />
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
