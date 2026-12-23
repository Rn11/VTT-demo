import {
  NO_WEAPON,
  WEAPON_SKILLS,
  canUse,
  fireRateOf,
  fireRates,
  germanExpression,
  isFirearmSkill,
  isMeleeSkill,
  itemUse,
  percentSkillName,
  percentWeaponAttack,
  percentWeaponOf,
  percentWeaponSchema,
  type Character,
  type FireRate,
  type PercentSystem,
  type PercentWeapon as Weapon,
  type SheetItem,
} from '@vtt/shared';
import { attackTargets, targetNames } from '../lib/attack';
import { isSecretSheet } from '../lib/macros';
import { rollPercentAttack } from '../lib/percentAttack';
import { useAllowed } from '../lib/rights';
import { useGame } from '../lib/store';
import { lang, t, type TextKey } from '../i18n';
import { NumField } from './NumField';
import { PercentSituation } from './PercentSituation';

const LETHALITY_MAX = 99;

const RATE: Record<FireRate, TextKey> = {
  single: 'rateSingle',
  double: 'rateDouble',
  triple: 'rateTriple',
  burst: 'rateBurst',
  auto: 'rateAuto',
};

/** Angaben zur Waffe: Schadensbonus, Stichwaffe (Cthulhu), Tödlichkeit (Delta Green). */
function WeaponOptions({
  system,
  it,
  weapon,
  onChange,
}: {
  system: PercentSystem;
  it: SheetItem;
  weapon: Weapon;
  onChange: (weapon: Weapon) => void;
}) {
  const { name } = it;
  const rate = weapon.fire ?? fireRateOf(weapon.skill, it.note);
  const flag = (key: 'bonus' | 'impale') => (
    <label className="check small" title={t(key === 'bonus' ? 'pwBonusHint' : 'pwImpaleHint')}>
      <input
        type="checkbox"
        aria-label={`${t(key === 'bonus' ? 'pwBonus' : 'pwImpale')}: ${name}`}
        checked={weapon[key] ?? false}
        onChange={(e) => onChange({ ...weapon, [key]: e.target.checked || undefined })}
      />{' '}
      {t(key === 'bonus' ? 'pwBonus' : 'pwImpale')}
    </label>
  );
  return (
    <>
      {isMeleeSkill(weapon.skill) && flag('bonus')}
      {system === 'coc7' && flag('impale')}
      {isFirearmSkill(weapon.skill) && (
        <select
          className="small"
          aria-label={`${t('rateLabel')}: ${name}`}
          title={t('rateHint')}
          value={fireRates(system).includes(rate) ? rate : rate === 'auto' ? 'burst' : 'single'}
          onChange={(e) =>
            onChange({ ...weapon, fire: fireRates(system).find((r) => r === e.target.value) })
          }
        >
          {fireRates(system).map((r) => (
            <option key={r} value={r}>
              {t(RATE[r])}
            </option>
          ))}
        </select>
      )}
      {system === 'deltagreen' && (
        <label className="inline small" title={t('pwLethalityHint')}>
          {t('pwLethality')}
          <NumField
            className="narrow"
            aria-label={`${t('pwLethality')}: ${name}`}
            value={weapon.lethality ?? 0}
            min={0}
            max={LETHALITY_MAX}
            onCommit={(n) => onChange({ ...weapon, lethality: n || undefined })}
          />
        </label>
      )}
    </>
  );
}

/** Waffenzeile für Call of Cthulhu und Delta Green: Fertigkeit, Schaden, Angriffsknopf. */
export function PercentWeapon({
  c,
  it,
  system,
  editable,
  onChange,
  onReload,
}: {
  c: Character;
  it: SheetItem;
  system: PercentSystem;
  editable: boolean;
  onChange: (percent: Weapon | undefined) => void;
  /** Magazin füllen. */
  onReload: (rounds: number) => void;
}) {
  const targets = useGame((s) => (editable ? attackTargets(s, c.id).length : 0));
  const names = useGame((s) => (targets ? targetNames(s, attackTargets(s, c.id)) : ''));
  const mayRoll = useAllowed('dice');
  const weapon = percentWeaponOf(c.templateId, it);
  const a = percentWeaponAttack(c, it);
  if (!editable && !a) return null;
  const pick = (skill: string) => {
    const found = percentWeaponSchema.shape.skill.safeParse(skill);
    if (!found.success) return onChange(undefined);
    onChange({
      ...(weapon ?? {}),
      skill: found.data,
      fire: undefined,
      bonus: isMeleeSkill(found.data) ? (weapon?.bonus ?? !/[+-]/.test(it.roll)) : undefined,
    });
  };
  const usable = canUse(c, it);
  const attack = () => {
    if (!a) return;
    rollPercentAttack(
      { label: it.name, expression: 'd100', percent: a.attack, use: itemUse(c, it) ?? undefined },
      c.id,
      isSecretSheet(useGame.getState(), c),
    );
  };
  return (
    <div className="row wrap sheet-weapon" data-testid={`weapon-${it.name}`}>
      {editable && (
        <select
          aria-label={`${t('itemWeapon')}: ${it.name}`}
          title={t('pwSkillHint')}
          value={weapon?.skill ?? ''}
          onChange={(e) => pick(e.target.value || NO_WEAPON)}
        >
          <option value="">{t('weaponNone')}</option>
          {WEAPON_SKILLS[system].map((key) => (
            <option key={key} value={key}>
              {percentSkillName(system, key)?.[lang === 'en' ? 1 : 0]}
            </option>
          ))}
        </select>
      )}
      {editable && weapon && (
        <WeaponOptions system={system} it={it} weapon={weapon} onChange={onChange} />
      )}
      {a && (
        <>
          <span className="small weapon-stats" data-testid="weapon-stats">
            ⚔ {a.attack.value} %
            {a.attack.lethality
              ? ` · ☠ ${a.attack.lethality} %`
              : ` · ${germanExpression(a.damage)}`}
          </span>
          {editable && mayRoll && (
            <button
              type="button"
              className={`small ${targets ? '' : 'secondary'}`}
              disabled={!usable}
              title={
                !usable
                  ? t('useEmpty')
                  : targets
                    ? t('percentAttackHint', { names })
                    : t('percentAttackPlain')
              }
              onClick={attack}
            >
              {t('weaponAttack')}
              {targets > 0 && ' 🎯'}
            </button>
          )}
          {editable && it.usesMax !== null && !a.attack.melee && (it.uses ?? 0) < it.usesMax && (
            <button
              type="button"
              className="small secondary"
              title={t('reloadHint', { n: it.usesMax })}
              onClick={() => onReload(it.usesMax!)}
            >
              {t('reloadWeapon')} ({it.uses ?? 0}/{it.usesMax})
            </button>
          )}
          {editable && mayRoll && targets > 0 && (
            <PercentSituation system={system} fire={a.attack.fire} />
          )}
        </>
      )}
    </div>
  );
}
