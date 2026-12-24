import { z } from 'zod';
import type { Condition } from './types';

/**
 * Regelstand für D&D 5e, je Abenteuer gewählt: 2014 (SRD 5.1) oder 2024 (SRD 5.2.1). Bestehende
 * Abenteuer bleiben auf 2014. Alle Unterschiede stehen in `EDITION_RULES`; die Rechenwege in den
 * Fachmodulen fragen nur diese Werte ab, nie den Regelstand selbst. Andere Systeme betrifft er nicht.
 */
export const EDITIONS = ['2014', '2024'] as const;
export type Edition = (typeof EDITIONS)[number];
export const DEFAULT_EDITION: Edition = '2014';

export const isEdition = (raw: unknown): raw is Edition =>
  (EDITIONS as readonly unknown[]).includes(raw);
/** Gespeicherter oder eingelesener Wert; Unbekanntes und Fehlendes heißt 2014. */
export const normalizeEdition = (raw: unknown): Edition => (isEdition(raw) ? raw : DEFAULT_EDITION);

/** Regelstand des Abenteuers wechseln (nur SL). */
export const editionMessage = z.object({
  type: z.literal('edition.set'),
  edition: z.enum(EDITIONS),
});

export interface EditionRules {
  /**
   * Erschöpfung: `null` = Stufentabelle von 2014, sonst Abzug je Stufe auf jede W20-Prüfung und
   * auf die Bewegungsrate (Meter).
   */
  exhaustion: { roll: number; speed: number } | null;
  /** Überrascht: erster Zug verloren oder Nachteil auf die Initiative. */
  surprise: 'loseTurn' | 'initiative';
  /** Zustände, die den Initiativewurf ändern. */
  initiativeAdvantage: readonly Condition[];
  initiativeDisadvantage: readonly Condition[];
  /** Packen, Stoßen: vergleichende Probe oder Rettungswurf des Ziels gegen festen SG. */
  maneuver: 'contest' | 'save';
  /** Gepackte greifen jeden außer dem Packenden mit Nachteil an. */
  grappledAttack: boolean;
  /** Mit diesen Zuständen beträgt die Bewegungsrate 0. */
  speedZero: readonly Condition[];
  /** Trank trinken oder verabreichen; `null` = der Tisch zählt es nicht. */
  potion: 'bonus' | null;
  /** Höchstens ein Zauber mit Zauberplatz je Zug. */
  oneSlotPerTurn: boolean;
  /** Inspiration: zweiter W20, der bessere zählt, oder ein Würfel neu und das neue Ergebnis gilt. */
  inspiration: 'better' | 'replace';
  /** Verstecken: fester SG; `null` = gegen die passive Wahrnehmung. */
  hideDc: number | null;
  /** Höchster SG des Konzentrationswurfs. */
  concentrationDcMax: number;
  /** Trefferwürfel, die eine lange Rast zurückbringt. */
  restHitDice: 'half' | 'all';
  /** Ein Trefferwürfel heilt mindestens so viel. */
  hitDieMin: number;
  /** Tage ohne Essen bis zur ersten Erschöpfung; `null` = 3 + Konstitutionsmodifikator. */
  hungerDays: number | null;
  /**
   * Schwierigkeit einer Begegnung: angepasste EP (Aufschlag für mehrere Monster) gegen Schwellen
   * oder reine EP gegen das Budget der Gruppe.
   */
  encounter: 'thresholds' | 'budget';
}

const IMMOBILE = ['grappled', 'restrained', 'paralyzed', 'unconscious', 'dead'] as const;

export const EDITION_RULES: Readonly<Record<Edition, EditionRules>> = {
  '2014': {
    exhaustion: null,
    surprise: 'loseTurn',
    initiativeAdvantage: [],
    initiativeDisadvantage: [],
    maneuver: 'contest',
    grappledAttack: false,
    speedZero: [...IMMOBILE, 'stunned'],
    potion: null,
    oneSlotPerTurn: false,
    inspiration: 'better',
    hideDc: null,
    concentrationDcMax: Infinity,
    restHitDice: 'half',
    hitDieMin: 0,
    hungerDays: null,
    encounter: 'thresholds',
  },
  '2024': {
    exhaustion: { roll: 2, speed: 1.5 },
    surprise: 'initiative',
    // Wer sich versteckt hat, gilt als unsichtbar.
    initiativeAdvantage: ['invisible', 'hidden'],
    // Kampfunfähig ist Teil dieser Zustände.
    initiativeDisadvantage: ['paralyzed', 'stunned', 'unconscious'],
    maneuver: 'save',
    grappledAttack: true,
    // Betäubt nimmt Aktionen, aber nicht mehr die Bewegung.
    speedZero: IMMOBILE,
    potion: 'bonus',
    oneSlotPerTurn: true,
    inspiration: 'replace',
    hideDc: 15,
    concentrationDcMax: 30,
    restHitDice: 'all',
    hitDieMin: 1,
    // Am Ende des fünften Tags ohne Essen und jedes weiteren.
    hungerDays: 4,
    encounter: 'budget',
  },
};

export const rulesOf = (edition: Edition): EditionRules => EDITION_RULES[edition];
