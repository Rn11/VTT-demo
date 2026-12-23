import { MB_LOAD_PENALTY, gearSlots, mbLoad, type Character } from '@vtt/shared';
import { t } from '../i18n';

/** Mörk Borg: Last gegen Tragkraft (Stärke + 8). */
function Load({ c }: { c: Character }) {
  const load = mbLoad(c);
  if (!load) return null;
  const { used, max, over, stuck } = load;
  return (
    <p
      className={`gear-slots small${over ? ' warn' : ' muted'}`}
      title={t('mbLoadHint')}
      data-testid="mb-load"
    >
      🎒 {t('mbLoad', { used, max })}
      {over && ` ⚠ ${stuck ? t('mbLoadStuck') : t('mbLoadOver', { dr: MB_LOAD_PENALTY })}`}
    </p>
  );
}

/** Shadowdark: belegte Ausrüstungsplätze (Rüstung zählt mehrfach) gegen Stärke. */
export function SheetGearSlots({ c }: { c: Character }) {
  const slots = gearSlots(c);
  if (!slots) return <Load c={c} />;
  const over = slots.used > slots.max;
  const parts = [
    ...(slots.armor ? [t('gearSlotsArmor', { n: slots.armor })] : []),
    ...(slots.coins ? [t('gearSlotsCoins', { n: slots.coins })] : []),
  ];
  return (
    <p className={`gear-slots small${over ? ' warn' : ' muted'}`} data-testid="gear-slots">
      🎒 {t('gearSlots', { used: slots.used, max: slots.max })}
      {parts.length > 0 && ` (${parts.join(', ')})`}
      {over && ` ⚠ ${t('gearSlotsOver')}`}
    </p>
  );
}
