import { germanExpression, hasCharges, type PartyItem } from '@vtt/shared';
import { t } from '../i18n';

const dash = '–';

/** Werte in Kurzform, damit gleichnamige Gegenstände unterscheidbar sind: „+1 · 1W8 · 3/7“. */
export function statsText({ stats }: Pick<PartyItem, 'stats'>): string {
  if (!stats) return '';
  const { magic, roll, uses, usesMax } = stats;
  return [
    stats.secret && `❔ ${t('itemUnknown')}`,
    magic && (magic.bonus ? `✨ +${magic.bonus}` : '✨'),
    roll && germanExpression(roll),
    hasCharges({ uses, usesMax }) && `${uses ?? dash}/${usesMax ?? dash}`,
  ]
    .filter(Boolean)
    .join(' · ');
}
