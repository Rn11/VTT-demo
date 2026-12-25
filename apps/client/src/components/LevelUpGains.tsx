import { useId } from 'react';
import {
  CLASS_OPTIONS,
  STYLE_CANTRIP_COUNT,
  spellKeyOf,
  type ClassOptionKey,
  type CompendiumEntry,
  type FightingStyle,
  type GainChoice,
  type GainOffer,
  type SkillKey,
  type SkillOffer,
  type SpellSwap,
} from '@vtt/shared';
import { t } from '../i18n';
import { toggle } from './chargen/draft';
import { SkillChecks, SpellChecks } from './chargen/StepsChoices';
import { tr } from './chargen/StepsBasics';

/** Wahl aus den Klassenmerkmalen der neuen Stufe (levelup-gains.ts). */

/** Wert im Auswahlfeld „Kampfstil“: zwei Zaubertricks statt eines Stils. */
const CANTRIPS = 'cantrips';
export interface GainDraft extends GainChoice {
  /** Zaubertricks statt Kampfstil gewählt (auch solange noch keiner angekreuzt ist). */
  warrior?: boolean;
}

const NO_SWAP: SpellSwap = { out: '', in: '' };
const keysOf = (list: readonly CompendiumEntry[]) => new Set(list.map(spellKeyOf));

const skillsIn = (offer: SkillOffer | null, picked: readonly SkillKey[] = []) =>
  picked.filter((s) => offer?.options.includes(s)).slice(0, offer?.count ?? 0);

/** Nur, was die Stufe anbietet und schon vollständig ist. `taken` = anderswo gewählte Zauber. */
export function gainValue(
  offer: GainOffer,
  d: GainDraft,
  taken: readonly string[],
): GainChoice | undefined {
  const free = (list: readonly CompendiumEntry[] = []) =>
    new Set([...keysOf(list)].filter((k) => !taken.includes(k)));
  const skills = skillsIn(offer.skills, d.skills);
  const expertise = skillsIn(offer.expertise, d.expertise);
  const tricks = free(offer.style?.cantrips);
  const cantrips = d.warrior ? (d.styleCantrips ?? []).filter((k) => tricks.has(k)) : [];
  const open = free(offer.discovery?.options);
  const found = (d.discoveries ?? []).filter((k) => open.has(k));
  const swap = d.discoverySwap;
  const swaps =
    swap?.in &&
    offer.discoverySwap?.known.includes(swap.out) &&
    free(offer.discoverySwap.options).has(swap.in);
  const out: GainChoice = {
    ...(skills.length ? { skills } : {}),
    ...(expertise.length ? { expertise } : {}),
    ...(!d.warrior && d.style && offer.style?.styles.includes(d.style) ? { style: d.style } : {}),
    ...(cantrips.length === STYLE_CANTRIP_COUNT ? { styleCantrips: cantrips } : {}),
    ...(d.option && offer.option?.keys.includes(d.option) ? { option: d.option } : {}),
    ...(found.length ? { discoveries: found } : {}),
    ...(swaps ? { discoverySwap: swap } : {}),
  };
  return Object.keys(out).length ? out : undefined;
}

/** Zaubertricks statt Kampfstil angefangen, aber nicht fertig: nicht still verlieren. */
export const gainOpen = (offer: GainOffer, d: GainDraft, g: GainChoice | undefined): boolean =>
  Boolean(d.warrior && offer.style?.cantrips.length && !g?.styleCantrips);

/** Alle in den Klassenmerkmalen gewählten Zauber: stehen für die Klasse nicht noch einmal zur Wahl. */
export const gainSpells = (g: GainChoice | undefined): string[] => [
  ...(g?.styleCantrips ?? []),
  ...(g?.discoveries ?? []),
  ...(g?.discoverySwap ? [g.discoverySwap.in] : []),
];

interface Props {
  offer: GainOffer;
  value: GainDraft;
  onChange: (v: GainDraft) => void;
  /** Zauber, die schon für die Klasse oder ein Talent gewählt sind. */
  taken: readonly string[];
}

function SkillField(props: {
  offer: SkillOffer;
  picked: SkillKey[];
  legend: 'levelUpSkills' | 'levelUpExpertise';
  testId: string;
  onChange: (v: SkillKey[]) => void;
}) {
  const { offer, picked, legend, testId, onChange } = props;
  return (
    <SkillChecks
      testId={testId}
      legend={t(legend, { n: offer.count, picked: picked.length })}
      keys={[...offer.options]}
      picked={picked}
      blocked={[]}
      max={offer.count}
      onToggle={(s) => onChange(toggle(picked, s, offer.count))}
    />
  );
}

function StyleField({ offer, value, onChange, taken }: Props) {
  const { styles, cantrips } = offer.style!;
  const open = cantrips.filter((e) => !taken.includes(spellKeyOf(e)));
  const picked = (value.styleCantrips ?? []).filter((k) => keysOf(open).has(k));
  const pick = (v: string) => {
    const { style: _style, warrior: _warrior, ...rest } = value;
    if (v === CANTRIPS) onChange({ ...rest, warrior: true });
    else onChange(v ? { ...rest, style: v as FightingStyle } : rest);
  };
  return (
    <>
      <label className="field">
        <span>{t('fightingStyle')}</span>
        <select
          aria-label={t('fightingStyle')}
          value={value.warrior ? CANTRIPS : (value.style ?? '')}
          onChange={(e) => pick(e.target.value)}
        >
          <option value="">{t('levelUpSubLater')}</option>
          {styles.map((s) => (
            <option key={s} value={s}>
              {t(`style_${s}`)}
            </option>
          ))}
          {cantrips.length > 0 && <option value={CANTRIPS}>{t('levelUpStyleCantrips')}</option>}
        </select>
      </label>
      {value.warrior && (
        <SpellChecks
          testId="levelup-style-cantrips"
          legend={t('levelUpCantrips', { n: STYLE_CANTRIP_COUNT, picked: picked.length })}
          options={open}
          picked={picked}
          max={STYLE_CANTRIP_COUNT}
          onToggle={(k) =>
            onChange({ ...value, styleCantrips: toggle(picked, k, STYLE_CANTRIP_COUNT) })
          }
        />
      )}
    </>
  );
}

function OptionField({ offer, value, onChange }: Props) {
  const { label, keys } = offer.option!;
  const hint = useId();
  return (
    <label className="field">
      <span>{tr(label)}</span>
      <select
        aria-label={tr(label)}
        aria-describedby={hint}
        value={value.option ?? ''}
        onChange={(e) => {
          const { option: _option, ...rest } = value;
          const option = e.target.value as ClassOptionKey | '';
          onChange(option ? { ...rest, option } : rest);
        }}
      >
        <option value="">{t('levelUpSubLater')}</option>
        {keys.map((k) => (
          <option key={k} value={k}>
            {tr(CLASS_OPTIONS[k].name)}
          </option>
        ))}
      </select>
      <span id={hint} className="muted small">
        {value.option && tr(CLASS_OPTIONS[value.option].text)}
      </span>
    </label>
  );
}

function DiscoveryFields({ offer, value, onChange, taken }: Props) {
  const { discovery, discoverySwap } = offer;
  const free = (list: readonly CompendiumEntry[]) =>
    list.filter((e) => !taken.includes(spellKeyOf(e)));
  const options = free(discovery?.options ?? []);
  const picked = (value.discoveries ?? []).filter((k) => keysOf(options).has(k));
  const swap = value.discoverySwap ?? NO_SWAP;
  return (
    <>
      {discovery && (
        <SpellChecks
          testId="levelup-discoveries"
          grade
          legend={t('levelUpDiscoveries', { n: discovery.count, picked: picked.length })}
          options={options}
          picked={picked}
          max={discovery.count}
          onToggle={(k) => onChange({ ...value, discoveries: toggle(picked, k, discovery.count) })}
        />
      )}
      {discoverySwap && (
        <div data-testid="levelup-discovery-swap">
          <span className="muted small">{t('levelUpDiscoverySwap')}</span>
          <div className="row">
            <select
              aria-label={t('levelUpDiscoveryOut')}
              value={swap.out}
              onChange={(e) =>
                onChange({
                  ...value,
                  discoverySwap: e.target.value ? { ...swap, out: e.target.value } : NO_SWAP,
                })
              }
            >
              <option value="">{t('levelUpSwapNone')}</option>
              {discoverySwap.known.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
            →
            <select
              aria-label={t('levelUpDiscoveryIn')}
              value={swap.in}
              disabled={!swap.out}
              onChange={(e) =>
                onChange({ ...value, discoverySwap: { ...swap, in: e.target.value } })
              }
            >
              <option value="">{t('levelUpSwapNone')}</option>
              {free(discoverySwap.options).map((e) => (
                <option key={e.id} value={spellKeyOf(e)}>
                  {tr([e.name, e.nameEn || e.name])}
                  {e.level ? ` · ${t('slotLevel', { level: e.level })}` : ''}
                </option>
              ))}
            </select>
          </div>
        </div>
      )}
    </>
  );
}

export function GainFields(props: Props) {
  const { offer, value, onChange } = props;
  if (!Object.values(offer).some(Boolean)) return null;
  return (
    <div className="levelup-choice" data-testid="levelup-gains">
      {offer.option && <OptionField {...props} />}
      {offer.skills && (
        <SkillField
          testId="levelup-skills"
          legend="levelUpSkills"
          offer={offer.skills}
          picked={skillsIn(offer.skills, value.skills)}
          onChange={(skills) => onChange({ ...value, skills })}
        />
      )}
      {offer.expertise && (
        <SkillField
          testId="levelup-expertise"
          legend="levelUpExpertise"
          offer={offer.expertise}
          picked={skillsIn(offer.expertise, value.expertise)}
          onChange={(expertise) => onChange({ ...value, expertise })}
        />
      )}
      {offer.style && <StyleField {...props} />}
      <DiscoveryFields {...props} />
    </div>
  );
}
