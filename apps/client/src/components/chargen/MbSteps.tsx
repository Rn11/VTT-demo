import {
  MB_ABILITY_KEYS,
  MB_ABILITY_NAMES,
  MB_ABILITY_ROLL_EXPRESSION,
  MB_ARMORS,
  MB_BODIES,
  MB_BOOST,
  MB_CLASSES,
  MB_CLASS_KEYS,
  MB_CONTAINERS,
  MB_FLAWS,
  MB_GEAR,
  MB_HABITS,
  MB_ODDITIES,
  MB_TOOLS,
  MB_WEAPONS,
  mbAbilities,
  mbArmorDie,
  mbGearDice,
  mbHasScroll,
  mbScoresFromValues,
  signed,
  type MbAbility,
  type MbChoice,
  type MbClassKey,
  type MbFind,
  type MbScores,
} from '@vtt/shared';
import { diceExpr, t } from '../../i18n';
import { useAllowed } from '../../lib/rights';
import { toggle } from './draft';
import { useAbilityRoll } from './StepAbilities';
import { Cards, tr } from './StepsBasics';

/** Entwurf: `null` würfelt der Server beim Erstellen. */
export interface MbDraft extends Omit<MbChoice, 'cls' | 'boosts'> {
  cls: MbClassKey;
  boosts: MbAbility[];
}

export interface MbStepProps {
  d: MbDraft;
  set: (patch: Partial<MbDraft>) => void;
}

export const MB_BOOSTS = 2;

const gearDice = (d: MbDraft) => mbGearDice(d.cls, mbHasScroll(d));

/** Waffe und Rüstung, die nach einer Änderung nicht mehr erlaubt sind, wieder offen lassen. */
export function fitGear(d: MbDraft): MbDraft {
  const dice = gearDice(d);
  return {
    ...d,
    weapon: d.weapon !== null && d.weapon >= dice.weapon ? null : d.weapon,
    armor: d.armor !== null && d.armor >= dice.armor ? null : d.armor,
  };
}

function Abilities({ scores, d }: { scores: MbScores | null; d: MbDraft | null }) {
  const values = scores && d ? mbAbilities(scores, d.cls, d.boosts) : null;
  return (
    <table className="chargen-scores">
      <tbody>
        {MB_ABILITY_KEYS.map((k) => (
          <tr key={k}>
            <th>{tr(MB_ABILITY_NAMES[k])}</th>
            <td data-testid={`mb-score-${k}`}>
              {scores ? (
                <strong>{values ? signed(values[k]) : scores[k]}</strong>
              ) : (
                <span className="muted">–</span>
              )}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function MbStepAbilities({ d, set, onRandom }: MbStepProps & { onRandom: () => void }) {
  const mayRoll = useAllowed('dice');
  const { roll, waiting } = useAbilityRoll(
    (values) => set({ scores: mbScoresFromValues(values) }),
    MB_ABILITY_ROLL_EXPRESSION,
    t('chargenMbRollLabel'),
  );
  return (
    <div className="stack">
      <div className="row wrap">
        <button type="button" onClick={onRandom} data-testid="mb-random">
          {t('chargenMbRandom')}
        </button>
        <span className="muted small grow">{t('chargenMbRandomHint')}</span>
      </div>
      <p className="muted small">{t('chargenMbRollHint')}</p>
      <div className="row">
        <button type="button" className="secondary" onClick={roll} disabled={waiting || !mayRoll}>
          {waiting ? t('chargenRollWait') : t('chargenRoll')}
        </button>
        {!mayRoll && <span className="muted">{t('diceOff')}</span>}
      </div>
      <Abilities scores={d.scores} d={null} />
    </div>
  );
}

function classInfo(k: MbClassKey): string {
  const c = MB_CLASSES[k];
  const adjust = MB_ABILITY_KEYS.filter((a) => c.adjust[a])
    .map((a) => `${tr(MB_ABILITY_NAMES[a])} ${signed(c.adjust[a]!)}`)
    .join(', ');
  return [
    adjust,
    t('chargenMbDice', {
      hp: diceExpr(`d${c.hpDie}`),
      omens: diceExpr(`d${c.omenDie}`),
      silver: diceExpr(`${c.silverDice}d6`),
    }),
    c.powers ? t('chargenMbPowers', { n: c.powers }) : '',
  ]
    .filter(Boolean)
    .join(' · ');
}

/** Auswahl aus einer Liste; leer = der Server würfelt. */
function Pick({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly string[];
  value: number | null;
  onChange: (i: number | null) => void;
}) {
  return (
    <label className="field">
      <span>{label}</span>
      <select
        value={value ?? ''}
        onChange={(e) => onChange(e.target.value === '' ? null : Number(e.target.value))}
      >
        <option value="">{t('chargenMbByServer')}</option>
        {options.map((text, i) =>
          // Häufigeres steht in der Liste doppelt, zur Wahl nur einmal.
          options.indexOf(text) === i ? (
            <option key={text} value={i}>
              {text}
            </option>
          ) : null,
        )}
      </select>
    </label>
  );
}

export function MbStepClass({ d, set }: MbStepProps) {
  const cls = MB_CLASSES[d.cls];
  const gift = d.gift === null ? undefined : cls.gifts[d.gift];
  return (
    <div className="stack">
      <Cards
        name="mb-class"
        label={t('chargenStepClass')}
        keys={MB_CLASS_KEYS}
        value={d.cls}
        onChange={(c) => set({ cls: c, gift: null, boosts: [] })}
        title={(k) => tr(MB_CLASSES[k].name)}
        info={classInfo}
      />
      <p className="small">{tr(cls.text)}</p>
      {cls.boosts && (
        <fieldset className="chargen-checks">
          <legend>
            {t('chargenMbBoosts', { plus: MB_BOOST, picked: d.boosts.length, n: MB_BOOSTS })}
          </legend>
          {MB_ABILITY_KEYS.map((k) => (
            <label key={k} className="check">
              <input
                type="checkbox"
                checked={d.boosts.includes(k)}
                disabled={!d.boosts.includes(k) && d.boosts.length >= MB_BOOSTS}
                onChange={() => set({ boosts: toggle(d.boosts, k, MB_BOOSTS) })}
              />
              {tr(MB_ABILITY_NAMES[k])}
            </label>
          ))}
        </fieldset>
      )}
      {cls.gifts.length > 0 && (
        <>
          <Pick
            label={t('chargenMbGift')}
            options={cls.gifts.map((g) => tr(g.name))}
            value={d.gift}
            onChange={(v) => set({ gift: v })}
          />
          {gift && <p className="muted small">{tr(gift.note)}</p>}
        </>
      )}
      <Abilities scores={d.scores} d={d} />
    </div>
  );
}

export function MbStepFlaws({ d, set }: MbStepProps) {
  return (
    <div className="stack">
      <Pick
        label={t('chargenMbFlaw')}
        options={MB_FLAWS.map(tr)}
        value={d.flaw}
        onChange={(flaw) => set({ flaw })}
      />
      <Pick
        label={t('chargenMbBody')}
        options={MB_BODIES.map(tr)}
        value={d.body}
        onChange={(body) => set({ body })}
      />
      <Pick
        label={t('chargenMbHabit')}
        options={MB_HABITS.map(tr)}
        value={d.habit}
        onChange={(habit) => set({ habit })}
      />
    </div>
  );
}

function findName(f: MbFind): string {
  if (f === 'scrollBlack') return t('chargenMbScrollBlack');
  if (f === 'scrollWhite') return t('chargenMbScrollWhite');
  return tr(MB_GEAR.find((g) => g.key === f)!.name);
}

const weaponName = (w: (typeof MB_WEAPONS)[number]) => `${tr(w.name)} (${diceExpr(w.roll)})`;
const armorName = (a: (typeof MB_ARMORS)[number]) =>
  `${tr(a.name)} (−${diceExpr(`d${mbArmorDie(a.tier)}`)})`;

export function MbStepGear({ d, set }: MbStepProps) {
  const dice = gearDice(d);
  const armors = [t('chargenMbNoArmor'), ...MB_ARMORS.map(armorName)];
  return (
    <div className="stack">
      <Pick
        label={t('chargenMbContainer')}
        options={MB_CONTAINERS.map((c) => (c ? findName(c) : t('chargenMbBareHands')))}
        value={d.container}
        onChange={(container) => set({ container })}
      />
      <Pick
        label={t('chargenMbTool')}
        options={MB_TOOLS.map(findName)}
        value={d.tool}
        onChange={(tool) => set({ tool })}
      />
      <Pick
        label={t('chargenMbOddity')}
        options={MB_ODDITIES.map(findName)}
        value={d.oddity}
        onChange={(oddity) => set({ oddity })}
      />
      <Pick
        label={t('chargenMbWeapon')}
        options={MB_WEAPONS.slice(0, dice.weapon).map(weaponName)}
        value={d.weapon}
        onChange={(weapon) => set({ weapon })}
      />
      <Pick
        label={t('chargenMbArmor')}
        options={armors.slice(0, dice.armor)}
        value={d.armor}
        onChange={(armor) => set({ armor })}
      />
      <p className="muted small">{t('chargenMbScrollLimit')}</p>
    </div>
  );
}

export function MbSummary({ d }: { d: MbDraft }) {
  if (!d.scores) return null;
  const cls = MB_CLASSES[d.cls];
  const { toughness } = mbAbilities(d.scores, d.cls, d.boosts);
  const gift = d.gift === null ? undefined : cls.gifts[d.gift];
  return (
    <div className="chargen-summary" data-testid="chargen-summary">
      <p>{[tr(cls.name), ...(gift ? [tr(gift.name)] : [])].join(' · ')}</p>
      <Abilities scores={d.scores} d={d} />
      <p className="small">
        {t('chargenMbServerRolls', {
          hp: `${diceExpr(`d${cls.hpDie}`)}${toughness ? signed(toughness) : ''}`,
          omens: diceExpr(`d${cls.omenDie}`),
        })}
      </p>
      <p className="muted small">{t('chargenSummaryHint')}</p>
    </div>
  );
}
