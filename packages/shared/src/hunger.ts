import { HUNGER_KEY } from './prep-flags';
import { fieldNumber } from './sheets';
import type { Character } from './types';

/** Hunger am Bogen, ohne weitere Abhängigkeiten (Regeln und Folgen: meals.ts). */

/** Tage ohne Essen. */
export const hungerDays = (values: Readonly<Character['values']>): number =>
  Math.max(0, Math.trunc(fieldNumber(values[HUNGER_KEY]) ?? 0));

/** Wer hungrig rastet, erholt sich hier gar nicht. */
export const restsHungry = (c: Pick<Character, 'templateId' | 'values'>): boolean =>
  (c.templateId === 'shadowdark' || c.templateId === 'morkborg') && hungerDays(c.values) > 0;
