import { useState } from 'react';
import {
  ASI_ABILITIES,
  BUILD_FEATURES_MAX,
  BUILD_LEVEL_MAX,
  BUILD_LIST_MAX,
  BUILD_NAME_MAX,
  FEATURE_SPELLS_MAX,
  FEATURE_TEXT_MAX,
  FEATURE_USES_MAX,
  OWN_RULES,
  REFRESHES,
  RULE_INFO,
  blankFeature,
  ruleByName,
  type BuildFeature,
  type DndClassKey,
  type OwnRule,
  type Refresh,
} from '@vtt/shared';
import { abilityName, className } from '../lib/buildFacts';
import { lang, t } from '../i18n';
import { ListInput } from './ListInput';
import { NumField } from './NumField';

const FIXED = 'fixed';
const NONE = 'none';

function UsesFields({ f, set }: { f: BuildFeature; set: (p: Partial<BuildFeature>) => void }) {
  const fixed = typeof f.uses === 'number';
  const pick = (v: string) =>
    set({
      uses: v === NONE ? null : v === FIXED ? 1 : (v as Exclude<BuildFeature['uses'], number>),
    });
  return (
    <>
      <label>
        {t('buildUses')}
        <select
          value={f.uses === null ? NONE : fixed ? FIXED : f.uses}
          onChange={(e) => pick(e.target.value)}
        >
          <option value={NONE}>{t('buildUsesNone')}</option>
          <option value={FIXED}>{t('buildUsesFixed')}</option>
          <option value="prof">{t('buildUsesProf')}</option>
          {ASI_ABILITIES.map((k) => (
            <option key={k} value={k}>
              {t('buildUsesMod', { ability: abilityName(k) })}
            </option>
          ))}
        </select>
      </label>
      {typeof f.uses === 'number' && (
        <label>
          {t('buildUsesCount')}
          <NumField
            className="num"
            value={f.uses}
            min={1}
            max={FEATURE_USES_MAX}
            onCommit={(uses) => set({ uses: uses ?? 1 })}
          />
        </label>
      )}
      {f.uses !== null && (
        <label>
          {t('buildRefresh')}
          <select value={f.refresh} onChange={(e) => set({ refresh: e.target.value as Refresh })}>
            {REFRESHES.map((r) => (
              <option key={r} value={r}>
                {t(`buildRefresh_${r}`)}
              </option>
            ))}
          </select>
        </label>
      )}
    </>
  );
}

const AUTO = 'auto';
const ruleLabel = (r: OwnRule): string =>
  `${RULE_INFO[r].name[lang === 'en' ? 1 : 0]} (${className(RULE_INFO[r].cls)})`;

/** Womit der Tisch das Merkmal rechnet: am Namen erkannt, ausdrücklich gewählt oder gar nicht. */
function RuleField({ f, set, like }: RowProps) {
  // Volk und Hintergrund (`like` fehlt): Gleiche Namen meinen dort anderes, es zählt nur die Wahl.
  const found = like === undefined ? null : ruleByName(f.name, like);
  const value = f.rule === undefined ? AUTO : (f.rule ?? NONE);
  const pick = (v: string) =>
    set({ rule: v === AUTO ? undefined : v === NONE ? null : (v as OwnRule) });
  return (
    <label className="grow">
      {t('buildRule')}
      <select title={t('buildRuleHint')} value={value} onChange={(e) => pick(e.target.value)}>
        <option value={AUTO}>
          {t('buildRuleAuto', { rule: found ? ruleLabel(found) : t('buildRuleNone') })}
        </option>
        {/* Ohne erkannte Regel sagt „Automatisch“ dasselbe. */}
        {(found || f.rule === null) && <option value={NONE}>{t('buildRuleNone')}</option>}
        {OWN_RULES.map((r) => (
          <option key={r} value={r}>
            {ruleLabel(r)}
          </option>
        ))}
      </select>
    </label>
  );
}

interface RowProps {
  f: BuildFeature;
  set: (p: Partial<BuildFeature>) => void;
  /** SRD-Klasse, deren Merkmale bei gleichem Namen gemeint sind; fehlt = nur ausdrücklich Gewähltes. */
  like: DndClassKey | null | undefined;
}

function FeatureRow({
  f,
  set,
  like,
  onRemove,
}: RowProps & {
  onRemove: () => void;
}) {
  // Nur beim Anlegen offen: sonst klappte die Zeile beim ersten Buchstaben zu.
  const [fresh] = useState(!f.name);
  return (
    <details className="build-feature" open={fresh} data-testid="build-feature">
      <summary>
        <span className="muted">
          {t('buildLevel')} {f.level}
        </span>{' '}
        {f.name || t('buildFeatureNew')}
      </summary>
      <div className="stack">
        <div className="row wrap">
          <label>
            {t('buildLevel')}
            <NumField
              className="num"
              value={f.level}
              min={1}
              max={BUILD_LEVEL_MAX}
              onCommit={(level) => set({ level: level ?? 1 })}
            />
          </label>
          <label className="grow">
            {t('name')}
            <input
              value={f.name}
              maxLength={BUILD_NAME_MAX}
              onChange={(e) => set({ name: e.target.value })}
            />
          </label>
          <label className="grow">
            {t('compRoll')}
            <input
              value={f.roll}
              maxLength={BUILD_LIST_MAX}
              onChange={(e) => set({ roll: e.target.value })}
            />
          </label>
        </div>
        <label>
          {t('compText')}
          <textarea
            rows={2}
            value={f.text}
            maxLength={FEATURE_TEXT_MAX}
            onChange={(e) => set({ text: e.target.value })}
          />
        </label>
        <div className="row wrap">
          <RuleField f={f} set={set} like={like} />
          <UsesFields f={f} set={set} />
          <label className="grow">
            {t('buildSpells')}
            <ListInput
              title={t('buildSpellsHint')}
              value={f.spells}
              onCommit={(all) =>
                set({
                  spells: all.slice(0, FEATURE_SPELLS_MAX).map((s) => s.slice(0, BUILD_NAME_MAX)),
                })
              }
            />
          </label>
        </div>
        <div className="row end">
          <button type="button" className="small secondary" onClick={onRemove}>
            {t('buildFeatureRemove')}
          </button>
        </div>
      </div>
    </details>
  );
}

/** Merkmale je Stufe, jede Zeile zum Aufklappen. */
export function BuildFeatures({
  features,
  like,
  onChange,
}: {
  like: DndClassKey | null | undefined;
  features: readonly BuildFeature[];
  onChange: (f: BuildFeature[]) => void;
}) {
  const add = () => onChange([...features, blankFeature(features.at(-1)?.level ?? 1)]);
  return (
    <fieldset className="stack build-features">
      <legend>{t('buildFeatures')}</legend>
      <p className="muted small">{t('buildFeaturesHint')}</p>
      {features.map((f, i) => (
        <FeatureRow
          key={i}
          f={f}
          like={like}
          set={(p) => onChange(features.map((x, k) => (k === i ? { ...x, ...p } : x)))}
          onRemove={() => onChange(features.filter((_, k) => k !== i))}
        />
      ))}
      {features.length < BUILD_FEATURES_MAX && (
        <button type="button" className="small secondary" onClick={add}>
          + {t('buildFeatureAdd')}
        </button>
      )}
    </fieldset>
  );
}
