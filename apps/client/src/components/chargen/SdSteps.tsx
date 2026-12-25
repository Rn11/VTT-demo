import {
  ABILITY_SHORT,
  ASI_ABILITIES,
  SD_ABILITY_ROLL_EXPRESSION,
  SD_ALIGNMENTS,
  SD_ALIGNMENT_KEYS,
  SD_ANCESTRIES,
  SD_ANCESTRY_KEYS,
  SD_BACKGROUNDS,
  SD_BACKGROUND_KEYS,
  SD_CLASSES,
  SD_CLASS_KEYS,
  abilityModifier,
  sdArmorClass,
  sdHpExpression,
  sdScoresFromValues,
  SD_LEVEL_MAX,
  sdSpellCounts,
  sdSpellKey,
  sdSpellOptions,
  sdTalentRolls,
  signed,
  type SdAlignmentKey,
  type SdAncestryKey,
  type SdBackgroundKey,
  type SdClassKey,
  type Scores,
  type StartHpMode,
} from '@vtt/shared';
import { diceExpr, t } from '../../i18n';
import { toggle } from './draft';
import { useAllowed } from '../../lib/rights';
import { useAbilityRoll } from './StepAbilities';
import { LevelPick, StartHpPick } from './StartLevel';
import { Cards, spellName, tr } from './StepsBasics';

export interface SdDraft {
  scores: Scores | null;
  ancestry: SdAncestryKey;
  cls: SdClassKey;
  alignment: SdAlignmentKey;
  background: SdBackgroundKey;
  backgroundName: string;
  deity: string;
  spells: string[];
  level: number;
  levelHp: StartHpMode;
}

export interface SdStepProps {
  d: SdDraft;
  set: (patch: Partial<SdDraft>) => void;
}

export const initialSdDraft: SdDraft = {
  scores: null,
  ancestry: 'human',
  cls: 'fighter',
  alignment: 'neutral',
  background: 'mercenary',
  backgroundName: '',
  deity: '',
  spells: [],
  level: 1,
  levelHp: 'average',
};

const ROLL_TALENT_BANDS = ['2', '3–6', '7–9', '10–11', '12'] as const;

export function SdStepAbilities({ d, set }: SdStepProps) {
  const mayRoll = useAllowed('dice');
  const { roll, waiting } = useAbilityRoll(
    (values) => set({ scores: sdScoresFromValues(values) }),
    SD_ABILITY_ROLL_EXPRESSION,
    t('chargenSdRollLabel'),
  );
  return (
    <div className="stack">
      <p className="muted small">{t('chargenSdRollHint')}</p>
      <div className="row">
        <button type="button" onClick={roll} disabled={waiting || !mayRoll}>
          {waiting ? t('chargenRollWait') : t('chargenRoll')}
        </button>
        {!mayRoll && <span className="muted">{t('diceOff')}</span>}
      </div>
      <table className="chargen-scores">
        <tbody>
          {ASI_ABILITIES.map((k) => (
            <tr key={k}>
              <th>{tr(ABILITY_SHORT[k])}</th>
              <td data-testid={`sd-score-${k}`}>
                {d.scores ? (
                  <>
                    <strong>{d.scores[k]}</strong> ({signed(abilityModifier(d.scores[k]))})
                  </>
                ) : (
                  <span className="muted">–</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function SdStepAncestry({ d, set }: SdStepProps) {
  return (
    <Cards
      name="sd-ancestry"
      label={t('chargenSdStepAncestry')}
      keys={SD_ANCESTRY_KEYS}
      value={d.ancestry}
      onChange={(ancestry) => set({ ancestry })}
      title={(k) => tr(SD_ANCESTRIES[k].name)}
      info={(k) => `${tr(SD_ANCESTRIES[k].trait)} · ${tr(SD_ANCESTRIES[k].languages)}`}
    />
  );
}

export function SdStepClass({ d, set }: SdStepProps) {
  const cls = SD_CLASSES[d.cls];
  return (
    <div className="stack">
      <LevelPick
        value={d.level}
        onChange={(level) => set({ level, spells: [] })}
        max={SD_LEVEL_MAX}
        templateId="shadowdark"
      />
      {d.level > 1 && <StartHpPick value={d.levelHp} onChange={(levelHp) => set({ levelHp })} />}
      <Cards
        name="sd-class"
        label={t('chargenStepClass')}
        keys={SD_CLASS_KEYS}
        value={d.cls}
        onChange={(c) => set({ cls: c, spells: [] })}
        title={(k) => tr(SD_CLASSES[k].name)}
        info={(k) =>
          [
            t('chargenHitDie', { die: diceExpr(`d${SD_CLASSES[k].die}`) }),
            tr(ABILITY_SHORT[SD_CLASSES[k].primary]),
            ...(SD_CLASSES[k].spells ? [t('chargenCaster')] : []),
          ].join(' · ')
        }
      />
      <ul className="small">
        {cls.features.map((f) => (
          <li key={f[0]}>{tr(f)}</li>
        ))}
      </ul>
      <table className="small" aria-label={t('chargenSdTalentTable')}>
        <caption>{t('chargenSdTalentTable')}</caption>
        <tbody>
          {cls.talents.map((tal, i) => (
            <tr key={ROLL_TALENT_BANDS[i]}>
              <th>{ROLL_TALENT_BANDS[i]}</th>
              <td>{tr(tal.text)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function SdStepDetails({ d, set }: SdStepProps) {
  return (
    <div className="stack">
      <label className="field">
        <span>{t('chargenAlignment')}</span>
        <select
          value={d.alignment}
          onChange={(e) => set({ alignment: e.target.value as SdAlignmentKey })}
        >
          {SD_ALIGNMENT_KEYS.map((k) => (
            <option key={k} value={k}>
              {tr(SD_ALIGNMENTS[k])}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        <span>{t('chargenSdBackground')}</span>
        <select
          value={d.background}
          onChange={(e) => set({ background: e.target.value as SdBackgroundKey })}
        >
          {SD_BACKGROUND_KEYS.map((k) => (
            <option key={k} value={k}>
              {k === 'custom' ? t('chargenSdCustom') : tr(SD_BACKGROUNDS[k])}
            </option>
          ))}
        </select>
      </label>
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
        <span>{t('chargenSdDeity')}</span>
        <input value={d.deity} maxLength={40} onChange={(e) => set({ deity: e.target.value })} />
      </label>
    </div>
  );
}

export function SdStepSpells({ d, set }: SdStepProps) {
  return (
    <>
      {sdSpellCounts(d.cls, d.level).map((n, i) => {
        const tier = i + 1;
        const options = sdSpellOptions(d.cls, tier);
        const keys = options.map(sdSpellKey);
        const picked = d.spells.filter((k) => keys.includes(k));
        const others = d.spells.filter((k) => !keys.includes(k));
        return (
          <fieldset
            key={tier}
            className="chargen-checks"
            data-testid={tier === 1 ? 'sd-spells' : `sd-spells-${tier}`}
          >
            <legend>{t('chargenSdSpells', { tier, picked: picked.length, n })}</legend>
            {options.map((e) => {
              const key = sdSpellKey(e);
              return (
                <label key={e.id} className="check" title={e.text}>
                  <input
                    type="checkbox"
                    checked={picked.includes(key)}
                    disabled={!picked.includes(key) && picked.length >= n}
                    onChange={() => set({ spells: [...others, ...toggle(picked, key, n)] })}
                  />
                  {spellName(e)}
                </label>
              );
            })}
          </fieldset>
        );
      })}
    </>
  );
}

export function SdSummary({ d }: { d: SdDraft }) {
  if (!d.scores) return null;
  const cls = SD_CLASSES[d.cls];
  const anc = SD_ANCESTRIES[d.ancestry];
  const ac = sdArmorClass(d.cls, abilityModifier(d.scores.dex), 0);
  const con = signed(abilityModifier(d.scores.con));
  const hp = `${diceExpr(sdHpExpression(d))}${con}${anc.hpBonus ? ` +${anc.hpBonus}` : ''}`;
  return (
    <div className="chargen-summary" data-testid="chargen-summary">
      <p>{[tr(anc.name), tr(cls.name), tr(SD_ALIGNMENTS[d.alignment])].join(' · ')}</p>
      <p className="chargen-stats">
        <span>
          {t('chargenAc')} <strong data-testid="chargen-ac">{ac}</strong>
        </span>
      </p>
      <p className="small">{t('chargenSdServerRolls', { hp, n: sdTalentRolls(d) })}</p>
      {d.level > 1 && (
        <p className="small">
          {t('chargenSdLevels', {
            level: d.level,
            hp: t(d.levelHp === 'roll' ? 'levelUpRoll' : 'levelUpAverage'),
          })}
        </p>
      )}
      <p className="muted small">{t('chargenSummaryHint')}</p>
    </div>
  );
}
