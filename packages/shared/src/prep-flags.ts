import type { Character, SheetItem } from './types';

/**
 * Markierungen vorbereiteter Zauber (ohne Abhängigkeiten, für Schnellwürfe und Verbrauch).
 * Ohne Vorbereitung (alte Bögen) gilt alles als bereit; ab der ersten Vorbereitung (Merker
 * `prepActive`, nur Server/SL) nur `prepared: true`. Gegenstände und Zaubertricks sind immer
 * bereit. Regeln: prepare.ts.
 */

/** Merker im Bogen: es wurde schon vorbereitet. */
export const PREP_ACTIVE_KEY = 'prepActive';
/** Merker im Bogen: lange Rast (oder Aufstieg) erlaubt eine neue Vorbereitung. */
export const PREP_OPEN_KEY = 'prepOpen';
/** Merker im Bogen: kurze Rast gehalten, dabei darf ein Gegenstand untersucht werden (unidentified.ts). */
export const STUDY_KEY = 'studyReady';
/** Merker im Bogen: Tage ohne Essen und letzter Spieltag mit abgerechneter Mahlzeit (meals.ts). */
export const HUNGER_KEY = 'hungerDays';
export const MEAL_DAY_KEY = 'mealDay';
/** Diese Werte setzt nur der Server bzw. die Spielleitung. */
export const PREP_KEYS: readonly string[] = [
  PREP_ACTIVE_KEY,
  PREP_OPEN_KEY,
  STUDY_KEY,
  HUNGER_KEY,
  MEAL_DAY_KEY,
];

type Sheet = Pick<Character, 'values'>;

/** Zauber, die vorbereitet werden (Fähigkeit mit Grad ≥ 1). */
export const isPreparable = (it: Pick<SheetItem, 'kind' | 'level'>): boolean =>
  it.kind === 'ability' && (it.level ?? 0) >= 1;

/** Wurde schon vorbereitet? */
export const preparationActive = (c: Sheet): boolean => Boolean(c.values[PREP_ACTIVE_KEY]);

/** Ist der Eintrag einsatzbereit (nicht als unvorbereiteter Zauber gesperrt)? */
export const isReady = (c: Sheet, it: SheetItem): boolean =>
  !isPreparable(it) || !preparationActive(c) || it.prepared === true || isAlwaysPrepared(it);

/** Domänen-/Eidzauber: immer vorbereitet, zählt nicht zur Grenze. */
export const isAlwaysPrepared = (it: Pick<SheetItem, 'alwaysPrepared'>): boolean =>
  it.alwaysPrepared === true;
