import { naturalD20, percentileOutcome, type Message } from '@vtt/shared';

export type RollDrama = 'crit' | 'fumble';

/** Wartezeit, bis die 3D-Würfel liegen (ms). */
export const AFTER_DICE_MS = 1300;

/** Besonderer Wurf? Natürliche 20/1 beim W20, extremer Erfolg/Patzer beim Prozentwurf. */
export function rollDrama(m: Pick<Message, 'kind' | 'roll' | 'target'>): RollDrama | null {
  if (m.kind !== 'roll' || !m.roll) return null;
  if (m.target !== null) {
    const outcome = percentileOutcome(m.roll.total, m.target);
    if (outcome === 'extreme') return 'crit';
    if (outcome === 'fumble') return 'fumble';
    return null;
  }
  const nat = naturalD20(m.roll);
  return nat === 20 ? 'crit' : nat === 1 ? 'fumble' : null;
}
