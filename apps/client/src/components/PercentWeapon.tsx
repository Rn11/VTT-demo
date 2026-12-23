import {
  NO_WEAPON,
  WEAPON_SKILLS,
  canUse,
  germanExpression,
  isMeleeSkill,
  itemUse,
  percentSkillName,
  percentWeaponAttack,
  percentWeaponOf,
  percentWeaponSchema,
  type Character,
  type PercentSystem,
  type PercentWeapon as Weapon,
  type SheetItem,
} from '@vtt/shared';
import { attackTargets, targetNames } from '../lib/attack';
import { isSecretSheet } from '../lib/macros';
import { rollPercentAttack } from '../lib/percentAttack';
import { useAllowed } from '../lib/rights';
import { useGame } from '../lib/store';
import { lang, t } from '../i18n';
import { NumField } from './NumField';
import { PercentSituation } from './PercentSituation';

const LETHALITY_MAX = 99;

/** Angaben zur Waffe: Schadensbonus, Stichwaffe (Cthulhu), Tödlichkeit (Delta Green). */
function WeaponOptions({
  system,
  name,
  weapon,
  onChange,
}: {
  system: PercentSystem;
  name: string;
  weapon: Weapon;
  onChange: (weapon: Weapon) => void;
}) {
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
}: {
  c: Character;
  it: SheetItem;
  system: PercentSystem;
  editable: boolean;
  onChange: (percent: Weapon | undefined) => void;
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
        <WeaponOptions system={system} name={it.name} weapon={weapon} onChange={onChange} />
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
          {editable && mayRoll && targets > 0 && <PercentSituation system={system} />}
        </>
      )}
    </div>
  );
}
