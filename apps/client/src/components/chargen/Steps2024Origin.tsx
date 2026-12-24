import {
  ABILITY_SHORT,
  ALIGNMENTS,
  BACKGROUNDS_2024,
  BACKGROUND_2024_KEYS,
  BOOST_POINTS,
  CHARGEN_CLASSES,
  CHARGEN_CLASSES_2024,
  CLASS_OPTIONS,
  DAMAGE_TYPE_NAMES,
  DND_CLASSES,
  DND_CLASS_KEYS,
  FEATS,
  FIGHTING_STYLES,
  SKILL_NAMES,
  SPECIES_2024,
  SPECIES_2024_KEYS,
  lineagesOf,
  srdEntry,
  type AsiAbility,
  type Background2024Key,
  type DndClassKey,
  type FightingStyle,
  type Lineage,
  type Species2024Key,
} from '@vtt/shared';
import { diceExpr, lang, t } from '../../i18n';
import { suggestOrder } from './draft';
import { boosted, type Draft2024 } from './draft2024';
import { AbilityFields } from './StepAbilities';
import { Cards, spellName, tr } from './StepsBasics';

export interface Step2024Props {
  d: Draft2024;
  set: (patch: Partial<Draft2024>) => void;
}

const abilityList = (keys: readonly AsiAbility[]) =>
  keys.map((k) => tr(ABILITY_SHORT[k])).join(', ');

function classInfo(k: DndClassKey): string {
  return [
    t('chargenHitDie', { die: diceExpr(`d${DND_CLASSES[k].die}`) }),
    t('chargenSaves', { list: abilityList(CHARGEN_CLASSES[k].saves) }),
    ...(CHARGEN_CLASSES_2024[k].spellAbility ? [t('chargenCaster')] : []),
  ].join(' · ');
}

export function Step2024Class({ d, set }: Step2024Props) {
  const { options, style } = CHARGEN_CLASSES_2024[d.cls];
  return (
    <div className="stack">
      <Cards
        name="class"
        label={t('chargenStepClass')}
        keys={DND_CLASS_KEYS}
        value={d.cls}
        onChange={(cls) => set({ cls, order: suggestOrder(cls) })}
        title={(k) => tr(DND_CLASSES[k].name)}
        info={classInfo}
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

function backgroundInfo(k: Background2024Key): string {
  const b = BACKGROUNDS_2024[k];
  return [
    k === 'custom' ? t('chargenAnyAbility') : abilityList(b.abilities),
    b.feat ? tr(FEATS[b.feat].name) : t('chargenAnyFeat'),
    ...b.skills.map((s) => tr(SKILL_NAMES[s])),
    ...(b.freeSkills ? [t('chargenAnySkills', { n: b.freeSkills })] : []),
  ].join(' · ');
}

/** Drei Attributspunkte des Hintergrunds verteilen (höchstens zwei auf eines). */
function BoostFields({ d, set }: Step2024Props) {
  const count = (k: AsiAbility) => d.boost.filter((x) => x === k).length;
  const left = BOOST_POINTS - d.boost.length;
  const drop = (k: AsiAbility) => {
    const at = d.boost.lastIndexOf(k);
    set({ boost: d.boost.filter((_, i) => i !== at) });
  };
  return (
    <fieldset className="chargen-checks" data-testid="chargen-boost">
      <legend>{t('chargenBoost', { n: left })}</legend>
      {BACKGROUNDS_2024[d.background].abilities.map((k) => (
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
  return (
    <div className="stack">
      <Cards
        name="background"
        label={t('chargenStepBackground')}
        keys={BACKGROUND_2024_KEYS}
        value={d.background}
        onChange={(background) => set({ background })}
        title={(k) => tr(BACKGROUNDS_2024[k].name)}
        info={backgroundInfo}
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

const speciesInfo = (k: Species2024Key): string => {
  const s = SPECIES_2024[k];
  return [t('chargenSpeed', { m: s.speed.toLocaleString(lang) }), ...s.traits.map(tr)].join(' · ');
};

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
  const lineages = lineagesOf(d.species);
  const label = SPECIES_2024[d.species].lineageLabel;
  return (
    <div className="stack">
      <Cards
        name="species"
        label={t('chargenStepSpecies2024')}
        keys={SPECIES_2024_KEYS}
        value={d.species}
        onChange={(species) => set({ species })}
        title={(k) => tr(SPECIES_2024[k].name)}
        info={speciesInfo}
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
