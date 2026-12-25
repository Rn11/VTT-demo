import { INITIATIVE_LABEL, type Message } from '@vtt/shared';
import { countsSuccesses } from '@vtt/shared/dice';

/**
 * Bekommt ein Wurf im Protokoll Knöpfe für Schaden und Heilung? Proben sind nie Schaden. Würfe mit
 * Text vom Server (`i18n`) hat er schon gebucht (Durchatmen, Effekt je Runde): Ein Klick zählte doppelt.
 */
export function offersHp({ text, roll, save, i18n }: Message): boolean {
  if (!roll || save || i18n || text === INITIATIVE_LABEL || countsSuccesses(roll)) return false;
  return !roll.terms.some((x) => x.type === 'dice' && (x.sides === 20 || x.sides === 100));
}
