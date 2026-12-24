import {
  WEAPON_TEMPLATES,
  canUse,
  masteryOf,
  germanExpression,
  itemUse,
  signed,
  weaponAttack,
  weaponRange,
  type Character,
  type SheetItem,
  type WeaponAbility,
} from '@vtt/shared';
import { send } from '../lib/socket';
import { useAllowed } from '../lib/rights';
import { useGame } from '../lib/store';
import { attackTargets, targetNames } from '../lib/attack';
import { editionOf } from '../lib/edition';
import { t, type TextKey } from '../i18n';

const ABILITIES: { value: WeaponAbility; key: TextKey }[] = [
  { value: 'str', key: 'weaponStr' },
  { value: 'dex', key: 'weaponDex' },
  { value: 'finesse', key: 'weaponFinesse' },
];

interface Props {
  c: Character;
  it: SheetItem;
  editable: boolean;
  onChange: (weapon: WeaponAbility | undefined) => void;
}

/** Angriff mit einer Waffe: gegen ausgewählte Ziele mit Treffer-/Schadensprüfung beim Server. */
function attackWith(c: Character, it: SheetItem): void {
  const state = useGame.getState();
  const a = weaponAttack(c, it, false, editionOf(state));
  if (!a) return;
  const targetIds = attackTargets(state, c.id);
  const range = weaponRange(it);
  send({
    type: 'dice.roll',
    expression: a.attack,
    label: it.name,
    as: c.id,
    rollKind: 'attack',
    use: itemUse(c, it) ?? undefined,
    attack: targetIds.length
      ? {
          targetIds,
          damage: a.damage,
          ...(it.damageType ? { damageType: it.damageType } : {}),
          ...(it.onHit ? { onHit: it.onHit } : {}),
          ...(range ? { range } : {}),
          ...(state.attackCover !== 'auto' ? { cover: state.attackCover } : {}),
        }
      : undefined,
  });
}

/** Waffenzeile eines Gegenstands: Waffenart wählen, Angriffs-/Schadenswerte, Angriffsknopf. */
export function SheetWeapon({ c, it, editable, onChange }: Props) {
  const targets = useGame((s) => (editable ? attackTargets(s, c.id).length : 0));
  const names = useGame((s) => (targets ? targetNames(s, attackTargets(s, c.id)) : ''));
  const edition = useGame(editionOf);
  const mayRoll = useAllowed('dice');
  if (!Object.hasOwn(WEAPON_TEMPLATES, c.templateId) || it.kind !== 'item') return null;
  const a = weaponAttack(c, it, false, edition);
  const mastery = masteryOf(edition, c, it);
  if (!editable && !a) return null;
  return (
    <div className="row sheet-weapon" data-testid={`weapon-${it.name}`}>
      {editable && (
        <select
          aria-label={`${t('itemWeapon')}: ${it.name}`}
          value={it.weapon ?? ''}
          onChange={(e) => onChange((e.target.value || undefined) as WeaponAbility | undefined)}
        >
          <option value="">{t('weaponNone')}</option>
          {ABILITIES.map((x) => (
            <option key={x.value} value={x.value}>
              {t(x.key)}
            </option>
          ))}
        </select>
      )}
      {a && (
        <>
          <span className="small weapon-stats" data-testid="weapon-stats">
            ⚔ {signed(a.bonus)} · {germanExpression(a.damage)}
          </span>
          {mastery && (
            <span
              className="muted small"
              title={t(`masteryHint_${mastery}`)}
              data-testid="weapon-mastery"
            >
              {t(`mastery_${mastery}`)}
            </span>
          )}
          {editable && mayRoll && (
            <button
              type="button"
              className={`small ${targets ? '' : 'secondary'}`}
              disabled={!canUse(c, it)}
              title={
                !canUse(c, it)
                  ? t('useEmpty')
                  : targets
                    ? t('attackHint', { names })
                    : t('weaponAttackHint', { damage: germanExpression(a.damage) })
              }
              onClick={() => attackWith(c, it)}
            >
              {t('weaponAttack')}
              {targets > 0 && ' 🎯'}
            </button>
          )}
        </>
      )}
    </div>
  );
}
