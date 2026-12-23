import { germanExpression, hasCharges, type PartyItem } from '@vtt/shared';

const dash = '–';

/** Werte in Kurzform, damit gleichnamige Gegenstände unterscheidbar sind: „+1 · 1W8 · 3/7“. */
export function statsText({ stats }: Pick<PartyItem, 'stats'>): string {
  if (!stats) return '';
  const { magic, roll, uses, usesMax } = stats;
  return [
    magic && (magic.bonus ? `✨ +${magic.bonus}` : '✨'),
    roll && germanExpression(roll),
    hasCharges(stats) && `${uses ?? dash}/${usesMax ?? dash}`,
  ]
    .filter(Boolean)
    .join(' · ');
}
