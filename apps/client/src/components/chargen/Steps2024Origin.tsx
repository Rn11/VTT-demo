import {
  ABILITY_SHORT,
  ALIGNMENTS,
  ASI_ABILITIES,
  BOOST_POINTS,
  CLASS_OPTIONS,
  DAMAGE_TYPE_NAMES,
  FEATS,
  FIGHTING_STYLES,
  SKILL_NAMES,
  fromBook,
  srdEntry,
  type AsiAbility,
  type Background2024,
  type FightingStyle,
  type Lineage,
  type Species2024,
} from '@vtt/shared';
import { useBook } from '../../lib/book';
import { lang, t } from '../../i18n';
import { suggestOrder } from './draft';
import { boosted, type Draft2024 } from './draft2024';
import { AbilityFields } from './StepAbilities';
import { Cards, classInfo, spellName, tr } from './StepsBasics';

export interface Step2024Props {
  d: Draft2024;
  set: (patch: Partial<Draft2024>) => void;
}

const abilityList = (keys: readonly AsiAbility[]) =>
  keys.map((k) => tr(ABILITY_SHORT[k])).join(', ');

export function Step2024Class({ d, set }: Step2024Props) {
  const book = useBook();
  const { classes } = book;
  const { options, style } = fromBook(classes, d.cls).create2024;
  return (
    <div className="stack">
      <Cards
        name="class"
        label={t('chargenStepClass')}
        keys={Object.keys(classes)}
        value={d.cls}
        onChange={(cls) => set({ cls, order: suggestOrder(cls, book) })}
        title={(k) => tr(classes[k]!.name)}
        info={(k) => classInfo(classes[k]!)}
      />
      {options && (
        <>
          <strong>{tr(options.label)}</strong>
          <Cards
            name="class-option"
            label={tr(options.label)}
            keys={options.keys}
            value={d.option}
            onChange={(option) => set({ option })}
            title={(k) => tr(CLASS_OPTIONS[k].name)}
            info={(k) => tr(CLASS_OPTIONS[k].text)}
          />
        </>
      )}
      {style && (
        <label className="field">
          <span>{t('fightingStyle')}</span>
          <select
            aria-label={t('fightingStyle')}
            value={d.style}
            onChange={(e) => set({ style: e.target.value as FightingStyle })}
          >
            {FIGHTING_STYLES.map((k) => (
              <option key={k} value={k}>
                {t(`style_${k}`)}
              </option>
            ))}
          </select>
        </label>
      )}
    </div>
  );
}

function backgroundInfo(b: Background2024): string {
  return [
    b.abilities.length === ASI_ABILITIES.length ? t('chargenAnyAbility') : abilityList(b.abilities),
    b.feat ? tr(FEATS[b.feat].name) : t('chargenAnyFeat'),
    ...b.skills.map((s) => tr(SKILL_NAMES[s])),
    ...(b.freeSkills ? [t('chargenAnySkills', { n: b.freeSkills })] : []),
  ].join(' · ');
}

/** Drei Attributspunkte des Hintergrunds verteilen (höchstens zwei auf eines). */
function BoostFields({ d, set }: Step2024Props) {
  const { backgrounds2024 } = useBook();
  const count = (k: AsiAbility) => d.boost.filter((x) => x === k).length;
  const left = BOOST_POINTS - d.boost.length;
  const drop = (k: AsiAbility) => {
    const at = d.boost.lastIndexOf(k);
    set({ boost: d.boost.filter((_, i) => i !== at) });
  };
  return (
    <fieldset className="chargen-checks" data-testid="chargen-boost">
      <legend>{t('chargenBoost', { n: left })}</legend>
      {fromBook(backgrounds2024, d.background).abilities.map((k) => (
        <span key={k} className="chargen-stepper">
          <button
            type="button"
            className="secondary"
            aria-label={`${tr(ABILITY_SHORT[k])} −1`}
            disabled={count(k) === 0}
            onClick={() => drop(k)}
          >
            −
          </button>
          <span className="num" aria-live="polite">
            +{count(k)}
          </span>
          <button
            type="button"
            className="secondary"
            aria-label={`${tr(ABILITY_SHORT[k])} +1`}
            disabled={left === 0 || count(k) >= 2}
            onClick={() => set({ boost: [...d.boost, k] })}
          >
            +
          </button>
          {tr(ABILITY_SHORT[k])}
        </span>
      ))}
    </fieldset>
  );
}

export function Step2024Background({ d, set }: Step2024Props) {
  const { backgrounds2024 } = useBook();
  return (
    <div className="stack">
      <Cards
        name="background"
        label={t('chargenStepBackground')}
        keys={Object.keys(backgrounds2024)}
        value={d.background}
        onChange={(background) => set({ background })}
        title={(k) => tr(backgrounds2024[k]!.name)}
        info={(k) => backgroundInfo(backgrounds2024[k]!)}
      />
      {d.background === 'custom' && (
        <label className="field">
          <span>{t('chargenBgName')}</span>
          <input
            value={d.backgroundName}
            maxLength={40}
            onChange={(e) => set({ backgroundName: e.target.value })}
          />
        </label>
      )}
      <BoostFields d={d} set={set} />
      <label className="field">
        <span>{t('chargenAlignment')}</span>
        <select value={d.alignment} onChange={(e) => set({ alignment: e.target.value })}>
          <option value="">{t('chargenNone')}</option>
          {ALIGNMENTS.map((a) => (
            <option key={a[0]} value={tr(a)}>
              {tr(a)}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}

const speciesInfo = (s: Species2024): string =>
  [t('chargenSpeed', { m: s.speed.toLocaleString(lang) }), ...s.traits.map(tr)].join(' · ');

function lineageInfo(l: Lineage): string {
  const spell = (k: string) => {
    const e = srdEntry('s', k, '2024');
    return e ? spellName(e) : k;
  };
  return [
    ...(l.resist ? [t('chargenResist', { type: DAMAGE_TYPE_NAMES[lang][l.resist] })] : []),
    ...(l.darkvision ? [t('chargenDarkvision', { m: l.darkvision })] : []),
    ...(l.speed ? [t('chargenSpeed', { m: l.speed.toLocaleString(lang) })] : []),
    ...(l.cantrips ?? []).map(spell),
    ...(l.spells ?? []).map(([at, k]) =>
      at > 1 ? t('chargenSpellAt', { name: spell(k), level: at }) : spell(k),
    ),
    ...(l.feature ? [`${tr(l.feature.name)}: ${tr(l.feature.note)}`] : []),
  ].join(' · ');
}

export function Step2024Species({ d, set }: Step2024Props) {
  const { species2024 } = useBook();
  const { lineages = {}, lineageLabel: label } = fromBook(species2024, d.species);
  return (
    <div className="stack">
      <Cards
        name="species"
        label={t('chargenStepSpecies2024')}
        keys={Object.keys(species2024)}
        value={d.species}
        onChange={(species) => set({ species })}
        title={(k) => tr(species2024[k]!.name)}
        info={(k) => speciesInfo(species2024[k]!)}
      />
      {label && (
        <>
          <strong>{tr(label)}</strong>
          <Cards
            name="lineage"
            label={tr(label)}
            keys={Object.keys(lineages)}
            value={d.lineage}
            onChange={(lineage) => set({ lineage })}
            title={(k) => tr(lineages[k]!.name)}
            info={(k) => lineageInfo(lineages[k]!)}
          />
        </>
      )}
    </div>
  );
}

export function Step2024Abilities({ d, set }: Step2024Props) {
  return (
    <AbilityFields d={d} set={set} final={boosted(d)} finalLabel={t('chargenFinalBackground')} />
  );
}
