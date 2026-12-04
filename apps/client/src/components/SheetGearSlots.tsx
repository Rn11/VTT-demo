import { gearSlots, type Character } from '@vtt/shared';
import { t } from '../i18n';

/** Shadowdark: belegte Ausrüstungsplätze (Rüstung zählt mehrfach) gegen Stärke. */
export function SheetGearSlots({ c }: { c: Character }) {
  const slots = gearSlots(c);
  if (!slots) return null;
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
