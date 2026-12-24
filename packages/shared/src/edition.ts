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
  /** Waffen haben Beherrschungen (weapon-mastery.ts). */
  weaponMastery: boolean;
  /** Eine leichte Zweitwaffe greift nur einmal je Zug an. */
  offhandOnce: boolean;
  rage: {
    rounds: number;
    /** Erlittener Schaden verlängert; sonst nur Angriff, erzwungene Rettung oder Bonusaktion. */
    fedByDamage: boolean;
    /** Bonusaktion verlängert den Kampfrausch. */
    hold: boolean;
    /** Zustände, die ihn am Zugende beenden (ab Stufe 15 nur noch Bewusstlosigkeit). */
    endsOn: readonly Condition[];
  };
  /** Kampfrausch und Tollkühn gelten für jeden Angriff mit Stärke, auch geworfen. */
  strengthThrown: boolean;
  /** Tollkühn wirkt auch in fremden Zügen (Gelegenheitsangriff). */
  recklessAway: boolean;
  /** Barbar ab 9: Würfel bei kritischem Treffer oder Brutaler Hieb statt Vorteil. */
  brutal: 'critical' | 'strike';
  /** Göttliches Niederstrecken: Zauber mit Bonusaktion oder freier Zusatz am Treffer. */
  smite: { spell: boolean; diceMax: number; unarmed: boolean; free: boolean };
  /** Schurke ab 5: Würfel des Hinterhältigen Angriffs gegen Wirkungen tauschen. */
  cunningStrike: boolean;
  /** Mönch: Kampfkunstwürfel ab Stufe 1/5/11/17, Kriegswaffen, Schlaghagel, Ki-Aktionen. */
  monk: {
    dice: readonly [number, number, number, number];
    /** Leichte Kriegswaffen statt nur des Kurzschwerts. */
    lightMartial: boolean;
    /** Schlaghagel nur nach einem Angriff mit der Aktion. */
    flurryAfterAttack: boolean;
    /** Ab dieser Stufe drei Schläge; `null` = immer zwei. */
    thirdBlow: number | null;
    /** Rückzug und Spurt als Bonusaktion ohne Ki, Bezahltes kann mehr. */
    freeSteps: boolean;
    /** Betäubender Schlag: einmal je Zug, bis zum eigenen nächsten Zug, mit Folge bei Erfolg. */
    shortStun: boolean;
  };
  metamagic: {
    /** Gekannte Arten je Stufe, höchste zuerst. */
    slots: readonly (readonly [level: number, count: number])[];
    heightened: number;
    /** Zwilling: zweites Ziel zum Preis des Grads oder ein Grad mehr für ein Zusatzziel. */
    twin: 'second' | 'upcast';
    /** Verschonte nehmen auch keinen halben Schaden. */
    carefulUnharmed: boolean;
    /** Beschleunigt verträgt keinen weiteren Zauber ab Grad 1 im selben Zug. */
    quickenedAlone: boolean;
  };
  /** Zauberplatz in Zauberpunkte umwandeln kostet nichts statt einer Bonusaktion. */
  freeSlotToPoints: boolean;
  /** Mindeststufe des Zauberers je geschaffenem Platz (Grad 1–5). */
  createdSlotLevel: readonly number[];
  layOnHands: 'action' | 'bonus';
  /** Eine kurze Rast bringt nur eine Nutzung zurück (Kampfrausch, Durchatmen, Göttliche Macht …). */
  shortRestOne: boolean;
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
    weaponMastery: false,
    offhandOnce: false,
    rage: { rounds: 10, fedByDamage: true, hold: false, endsOn: ['unconscious'] },
    strengthThrown: false,
    recklessAway: false,
    brutal: 'critical',
    smite: { spell: false, diceMax: 5, unarmed: false, free: false },
    cunningStrike: false,
    monk: {
      dice: [4, 6, 8, 10],
      lightMartial: false,
      flurryAfterAttack: true,
      thirdBlow: null,
      freeSteps: false,
      shortStun: false,
    },
    metamagic: {
      slots: [
        [17, 4],
        [10, 3],
        [3, 2],
      ],
      heightened: 3,
      twin: 'second',
      carefulUnharmed: false,
      quickenedAlone: false,
    },
    freeSlotToPoints: false,
    createdSlotLevel: [1, 1, 1, 1, 1],
    layOnHands: 'action',
    shortRestOne: false,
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
    weaponMastery: true,
    offhandOnce: true,
    // Höchstens 10 Minuten.
    rage: {
      rounds: 100,
      fedByDamage: false,
      hold: true,
      endsOn: ['unconscious', 'paralyzed', 'stunned'],
    },
    strengthThrown: true,
    recklessAway: true,
    brutal: 'strike',
    smite: { spell: true, diceMax: Infinity, unarmed: true, free: true },
    cunningStrike: true,
    monk: {
      dice: [6, 8, 10, 12],
      lightMartial: true,
      flurryAfterAttack: false,
      thirdBlow: 10,
      freeSteps: true,
      shortStun: true,
    },
    metamagic: {
      slots: [
        [17, 6],
        [10, 4],
        [2, 2],
      ],
      heightened: 2,
      twin: 'upcast',
      carefulUnharmed: true,
      quickenedAlone: true,
    },
    freeSlotToPoints: true,
    createdSlotLevel: [2, 3, 5, 7, 9],
    layOnHands: 'bonus',
    shortRestOne: true,
    encounter: 'budget',
  },
};

export const rulesOf = (edition: Edition): EditionRules => EDITION_RULES[edition];
