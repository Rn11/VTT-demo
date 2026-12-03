import {
  ARMOR_STR_SPEED_PENALTY_M,
  ARMOR_TEMPLATES,
  armorOf,
  computeAc,
  type Character,
  type UnarmoredKind,
} from '@vtt/shared';
import { t, type TextKey } from '../i18n';

const UNARMORED: Record<UnarmoredKind, TextKey> = {
  base: 'acBaseUnarmored',
  barbarian: 'acBaseBarbarian',
  monk: 'acBaseMonk',
  draconic: 'acBaseDraconic',
};

const signed = (n: number) => (n < 0 ? `${n}` : `+${n}`);

/** RK-Aufschlüsselung über dem Inventar (D&D 5e), mit Hinweisen zu Stärke und Heimlichkeit. */
export function SheetArmor({ c }: { c: Character }) {
  if (!ARMOR_TEMPLATES.has(c.templateId)) return null;
  const auto = c.values['acAuto'] === true;
  if (!auto && !c.items.some((it) => armorOf(it))) return null;
  const ac = computeAc(c);
  const parts = [
    ac.armor
      ? `${ac.armor.name} ${ac.armor.base}${ac.armor.dex ? ` ${t('acDex', { dex: signed(ac.armor.dex) })}` : ''}`
      : t(UNARMORED[ac.unarmored ?? 'base']),
    ...(ac.shield ? [`${ac.shield.name} +${ac.shield.bonus}`] : []),
    ...ac.magic.map((m) => `✨ ${m.name} +${m.bonus}`),
  ];
  return (
    <div className="sheet-armor small" data-testid="sheet-armor">
      <strong>{t('acTitle', { ac: ac.ac })}</strong> = {parts.join(' + ')}{' '}
      <span className="muted">({auto ? t('acAuto') : t('acManual')})</span>
      {ac.strNeed !== null && (
        <div className="warn">
          ⚠ {t('acStrNeed', { need: ac.strNeed, m: ARMOR_STR_SPEED_PENALTY_M })}
        </div>
      )}
      {ac.stealthDis && <div className="warn">⚠ {t('acStealth')}</div>}
    </div>
  );
}
