import {
  ABILITY_SHORT,
  ASI_SCORE_MAX,
  EPIC_SCORE_MAX,
  FEATS,
  INITIATE_CANTRIPS,
  INITIATE_LISTS,
  DND_CLASSES,
  SKILLED_COUNT,
  fieldNumber,
  spellKeyOf,
  type AsiAbility,
  type Character,
  type CompendiumEntry,
  type FeatKey,
  type FeatPick,
  type InitiateList,
  openStyles,
  type FightingStyle,
  type SkillKey,
} from '@vtt/shared';
import { t } from '../i18n';
import { toggle } from './chargen/draft';
import { SkillChecks, SpellChecks } from './chargen/StepsChoices';
import { tr } from './chargen/StepsBasics';

export interface FeatFieldsProps {
  value: FeatPick;
  onChange: (v: FeatPick) => void;
  /** Talente zur Wahl; eines = fest vorgegeben. */
  keys: readonly FeatKey[];
  /** Zauberlisten zur Wahl. */
  lists?: readonly InitiateList[];
  /** Bogenwerte: Attribute am Höchstwert sind gesperrt. */
  values?: Character['values'];
  /** Vorgegebene Zauberliste (Hintergrund). */
  fixedList?: InitiateList;
  spells: (f: FeatPick, level: 0 | 1) => readonly CompendiumEntry[];
  skills: readonly SkillKey[];
  testId: string;
}

/** Zauber für „Eingeweihter der Magie“: Liste, zwei Zaubertricks, ein Zauber des 1. Grades. */
function InitiateFields({
  value,
  onChange,
  lists = INITIATE_LISTS,
  fixedList,
  spells,
  testId,
}: FeatFieldsProps) {
  const cantrips = value.cantrips ?? [];
  const picked = value.spell ? [value.spell] : [];
  const only = (list: readonly CompendiumEntry[], xs: readonly string[]) =>
    xs.filter((k) => list.some((e) => spellKeyOf(e) === k));
  const [c, s] = [spells(value, 0), spells(value, 1)];
  return (
    <>
      {!fixedList && (
        <label className="field">
          <span>{t('featList')}</span>
          <select
            aria-label={t('featList')}
            value={value.list ?? ''}
            onChange={(e) =>
              onChange({ pick: value.pick, list: e.target.value as InitiateList, cantrips: [] })
            }
          >
            {!value.list && <option value="">{t('chargenNone')}</option>}
            {lists.map((k) => (
              <option key={k} value={k}>
                {tr(DND_CLASSES[k].name)}
              </option>
            ))}
          </select>
        </label>
      )}
      {value.list && (
        <>
          <SpellChecks
            testId={`${testId}-cantrips`}
            legend={t('chargenCantrips', { n: INITIATE_CANTRIPS, picked: cantrips.length })}
            options={c}
            picked={only(c, cantrips)}
            max={INITIATE_CANTRIPS}
            onToggle={(k) =>
              onChange({ ...value, cantrips: toggle(only(c, cantrips), k, INITIATE_CANTRIPS) })
            }
          />
          <SpellChecks
            testId={`${testId}-spell`}
            legend={t('chargenSpells', { n: 1, picked: picked.length })}
            options={s}
            picked={only(s, picked)}
            max={1}
            onToggle={(k) => {
              const { spell, ...rest } = value;
              onChange(spell === k ? rest : { ...rest, spell: k });
            }}
          />
        </>
      )}
    </>
  );
}

/** Talent aus dem SRD 5.2.1 wählen, samt Attribut, Zaubern oder Fertigkeiten. */
export function FeatFields(props: FeatFieldsProps) {
  const { value, onChange, keys, skills, testId } = props;
  const feat = FEATS[value.pick];
  const picked = value.skills ?? [];
  const cap = feat.kind === 'epic' ? EPIC_SCORE_MAX : ASI_SCORE_MAX;
  const full = (k: AsiAbility) => (fieldNumber(props.values?.[k]) ?? 0) >= cap;
  return (
    <div className="stack" data-testid={testId}>
      {keys.length > 1 ? (
        <label className="field">
          <span>{t('featLabel')}</span>
          <select
            aria-label={t('featLabel')}
            value={value.pick}
            onChange={(e) => onChange({ pick: e.target.value as FeatKey })}
          >
            {keys.map((k) => (
              <option key={k} value={k}>
                {tr(FEATS[k].name)}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <strong>{tr(feat.name)}</strong>
      )}
      <p className="muted small">{tr(feat.text)}</p>
      {feat.abilities && (
        <label className="field">
          <span>{t('featAbility')}</span>
          <select
            aria-label={t('featAbility')}
            value={value.ability ?? ''}
            onChange={(e) =>
              onChange({ ...value, ability: e.target.value as NonNullable<FeatPick['ability']> })
            }
          >
            {!value.ability && <option value="">{t('chargenNone')}</option>}
            {feat.abilities.map((k) => (
              <option key={k} value={k} disabled={full(k)}>
                {tr(ABILITY_SHORT[k])}
              </option>
            ))}
          </select>
        </label>
      )}
      {value.pick === 'fightingStyle' && (
        <label className="field">
          <span>{t('fightingStyle')}</span>
          <select
            aria-label={t('fightingStyle')}
            value={value.style ?? ''}
            onChange={(e) => onChange({ ...value, style: e.target.value as FightingStyle })}
          >
            {!value.style && <option value="">{t('chargenNone')}</option>}
            {openStyles(props.values ?? {}).map((s) => (
              <option key={s} value={s}>
                {t(`style_${s}`)}
              </option>
            ))}
          </select>
        </label>
      )}
      {value.pick === 'magicInitiate' && <InitiateFields {...props} />}
      {value.pick === 'skilled' && (
        <SkillChecks
          testId={`${testId}-skills`}
          legend={t('chargenPickSkills', { n: SKILLED_COUNT, picked: picked.length })}
          keys={skills}
          picked={picked}
          blocked={[]}
          max={SKILLED_COUNT}
          onToggle={(s) => onChange({ ...value, skills: toggle(picked, s, SKILLED_COUNT) })}
        />
      )}
    </div>
  );
}
