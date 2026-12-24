import { useGame } from '../../lib/store';
import { editionOf } from '../../lib/edition';
import { sortSpells } from '../../lib/spellPicker';
import {
  ABILITY_SHORT,
  ALIGNMENTS,
  ANCESTRIES,
  ANCESTRY_KEYS,
  ASI_ABILITIES,
  BACKGROUNDS,
  BACKGROUND_KEYS,
  CHARGEN_CLASSES,
  DAMAGE_TYPE_NAMES,
  DND_CLASSES,
  DND_CLASS_KEYS,
  SKILL_NAMES,
  SPECIES,
  SPECIES_KEYS,
  elfCantripOptions,
  signed,
  type Name,
} from '@vtt/shared';
import { diceExpr, lang, t } from '../../i18n';
import { spellKey, toggle, type Draft } from './draft';

export const tr = (n: Name): string => n[lang === 'en' ? 1 : 0];
export const spellName = (e: { name: string; nameEn: string }): string =>
  lang === 'en' ? e.nameEn || e.name : e.name;

export interface StepProps {
  d: Draft;
  set: (patch: Partial<Draft>) => void;
}

/** Auswahlkarten (Radio) mit Titel und Kurzinfo. */
export function Cards<K extends string>({
  name,
  label,
  keys,
  value,
  onChange,
  title,
  info,
}: {
  name: string;
  label: string;
  keys: readonly K[];
  value: K | null;
  onChange: (k: K) => void;
  title: (k: K) => string;
  info: (k: K) => string;
}) {
  return (
    <div className="chargen-cards" role="radiogroup" aria-label={label}>
      {keys.map((k) => (
        <label key={k} className={`chargen-card${k === value ? ' active' : ''}`}>
          <input
            type="radio"
            name={name}
            value={k}
            checked={k === value}
            onChange={() => onChange(k)}
          />
          <strong>{title(k)}</strong>
          <span className="muted small">{info(k)}</span>
        </label>
      ))}
    </div>
  );
}

const bonusText = (b: Partial<Record<string, number>>) =>
  ASI_ABILITIES.filter((k) => b[k])
    .map((k) => `${tr(ABILITY_SHORT[k])} ${signed(b[k]!)}`)
    .join(', ');

function speciesInfo(k: (typeof SPECIES_KEYS)[number]): string {
  const s = SPECIES[k];
  return [
    bonusText(s.bonus) + (s.freeBonus ? ` +1/+1` : ''),
    t('chargenSpeed', { m: s.speed.toLocaleString(lang) }),
    ...(s.darkvision ? [t('chargenDarkvision', { m: s.darkvision })] : []),
    ...s.traits.map(tr),
  ].join(' · ');
}

export function StepSpecies({ d, set }: StepProps) {
  const edition = useGame(editionOf);
  const sp = SPECIES[d.species];
  return (
    <div className="stack">
      <Cards
        name="species"
        label={t('chargenStepSpecies')}
        keys={SPECIES_KEYS}
        value={d.species}
        onChange={(species) => set({ species })}
        title={(k) => tr(SPECIES[k].name)}
        info={speciesInfo}
      />
      {sp.ancestry && (
        <label className="field">
          <span>{t('chargenAncestry')}</span>
          <select
            aria-label={t('chargenAncestry')}
            value={d.ancestry ?? ''}
            onChange={(e) => set({ ancestry: (e.target.value || null) as Draft['ancestry'] })}
          >
            <option value="">{t('chargenNone')}</option>
            {ANCESTRY_KEYS.map((k) => (
              <option key={k} value={k}>
                {tr(ANCESTRIES[k].name)} ({DAMAGE_TYPE_NAMES[lang][ANCESTRIES[k].type]})
              </option>
            ))}
          </select>
        </label>
      )}
      {sp.freeBonus && (
        <fieldset className="chargen-checks">
          <legend>{t('chargenFreeBonus')}</legend>
          {ASI_ABILITIES.filter((k) => !sp.bonus[k]).map((k) => (
            <label key={k} className="check">
              <input
                type="checkbox"
                checked={d.speciesBonus.includes(k)}
                onChange={() => set({ speciesBonus: toggle(d.speciesBonus, k, sp.freeBonus!) })}
              />
              {tr(ABILITY_SHORT[k])}
            </label>
          ))}
        </fieldset>
      )}
      {sp.wizardCantrip && (
        <label className="field">
          <span>{t('chargenElfCantrip')}</span>
          <select
            aria-label={t('chargenElfCantrip')}
            value={d.speciesCantrip ?? ''}
            onChange={(e) => set({ speciesCantrip: e.target.value || null })}
          >
            <option value="">{t('chargenNone')}</option>
            {sortSpells(elfCantripOptions(edition), lang).map((e) => (
              <option key={e.id} value={spellKey(e.id)}>
                {spellName(e)}
              </option>
            ))}
          </select>
        </label>
      )}
    </div>
  );
}

function classInfo(k: (typeof DND_CLASS_KEYS)[number]): string {
  const c = CHARGEN_CLASSES[k];
  return [
    t('chargenHitDie', { die: diceExpr(`d${DND_CLASSES[k].die}`) }),
    t('chargenSaves', { list: c.saves.map((s) => tr(ABILITY_SHORT[s])).join(', ') }),
    ...(c.spells ? [t('chargenCaster')] : []),
  ].join(' · ');
}

export function StepClass({ d, set }: StepProps) {
  return (
    <Cards
      name="class"
      label={t('chargenStepClass')}
      keys={DND_CLASS_KEYS}
      value={d.cls}
      onChange={(cls) => set({ cls })}
      title={(k) => tr(DND_CLASSES[k].name)}
      info={classInfo}
    />
  );
}

function backgroundInfo(k: (typeof BACKGROUND_KEYS)[number]): string {
  const b = BACKGROUNDS[k];
  return [
    ...b.skills.map((s) => tr(SKILL_NAMES[s])),
    ...(b.freeSkills ? [t('chargenFreeSkills', { picked: '–', n: b.freeSkills })] : []),
    ...(b.feature ? [tr(b.feature)] : []),
  ].join(' · ');
}

export function StepBackground({ d, set }: StepProps) {
  return (
    <div className="stack">
      <Cards
        name="background"
        label={t('chargenStepBackground')}
        keys={BACKGROUND_KEYS}
        value={d.background}
        onChange={(background) => set({ background })}
        title={(k) => tr(BACKGROUNDS[k].name)}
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
