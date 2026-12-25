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

/** Wert ab einer Stufe, höchste Stufe zuerst. */
export type Steps = readonly (readonly [level: number, value: number])[];
export const stepValue = (steps: Steps, level: number): number =>
  steps.find(([from]) => level >= from)?.[1] ?? 0;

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
  /** Talent „Wachsam“: Initiative mit einem Verbündeten tauschen. */
  initiativeSwap: boolean;
  /** Taktischer Meister: Beherrschung je Angriff gegen Stoßen, Auslaugen, Verlangsamen tauschen. */
  tacticalMaster: boolean;
  /** Lanze: Nachteil gegen Ziele direkt daneben. */
  lanceClose: boolean;
  /** Wilder Angreifer gilt auch im Fernkampf. */
  savageRanged: boolean;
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
    /** Zielsuchzauber und Verwandelter Zauber stehen zur Wahl. */
    more: boolean;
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
  /** Geführte Erstellung: Attributsboni kommen vom Volk oder vom Hintergrund (samt Herkunftstalent). */
  creation: 'species' | 'background';
  /** Talente aus der Liste des SRD wählbar (feats-2024.ts). */
  featList: boolean;
  /** Das SRD nennt Startgeld und magische Gegenstände für den Einstieg über Stufe 1. */
  startWealth: boolean;
  /** Halbzauberer: Plätze schon ab Stufe 1, halbe Stufe auch bei Mehrfachklassen aufgerundet. */
  halfCasterUp: boolean;
  /** Vorbereitete Zauber: Anzahl aus der Klassentabelle oder Attribut + Stufe. */
  prepared: 'table' | 'modifier';
  /** Nutzungen je Klassenstufe, höchste zuerst. */
  uses: { channelCleric: Steps; channelPaladin: Steps; secondWind: Steps };
  /** Göttliche Macht: was Kleriker und Paladin damit können. */
  divinity: {
    /** Göttlicher Funke (Kleriker). */
    spark: boolean;
    /** Untote, die der Vertreibung nicht widerstehen, vergehen (HG) oder nehmen Schaden. */
    undead: 'destroy' | 'sear';
    /** Paladin: Unheilige vertreiben (Eid der Hingabe) oder Feinde einschüchtern. */
    paladin: 'turnUnholy' | 'abjureFoes';
    /** Göttliches Gespür über die Göttliche Macht (Paladin). */
    sense: boolean;
  };
  /** Jünger des Lebens: ab dieser Klerikerstufe; nur Zauber mit Zauberplatz oder jeder ab Grad 1. */
  disciple: { level: number; slotOnly: boolean };
  /** Zirkel des Landes: Natürliche Erholung ab dieser Druidenstufe. */
  naturalRecoveryLevel: number;
  /** Gestalt wechseln (forms.ts). */
  forms: {
    /** Eigene TP bleiben, die Gestalt gibt temporäre; sonst gelten die TP des Tiers. */
    ownHp: boolean;
    wildCost: 'action' | 'bonus';
    /** Tiergestalt mit Schwimmbewegung ab dieser Druidenstufe. */
    swimLevel: number;
  };
  /** Gegenzauber: Probe des Wirkers ab höherem Grad oder KO-Rettungswurf des Unterbrochenen. */
  counterspell: 'check' | 'save';
  reactions: {
    /** Mönch ab 3: nur Fernkampfwaffen oder jeder Angriff mit Hieb, Stich oder Wucht (später alles). */
    deflect: 'missiles' | { anyTypeFrom: number };
    /** Zurückwerfen: Fernkampfangriff des Mönchs oder Rettungswurf des neuen Ziels. */
    redirect: 'attack' | 'save';
    /** Schneidende Worte: wirkungslos gegen alle, die gegen Bezauberung immun sind. */
    wordsCharm: boolean;
  };
  /** Was Heilung und Massen-Heilung außer Wunden beenden. */
  healEnds: readonly Condition[];
  /** Schlaf wirkt nicht: gegen Bezauberung oder gegen Erschöpfung Immune. */
  sleepless: 'charmed' | 'exhaustion';
  /** Versetzte Zauberflächen treffen sofort, wen sie erreichen. */
  areaMoveHits: boolean;
  /** Kampfstile: jede Klasse alle, Champion der zweite ab dieser Kämpferstufe. */
  fightingStyles: { any: boolean; second: number };
  /** Zirkel des Landes: nach jeder langen Rast ein neues Land. */
  landPerRest: boolean;
  /** Pakt des Buches: Zahl der Rituale; nach jeder Rast ein neues Buch. */
  tome: { rituals: number; perRest: boolean };
  /** Merkmale, die von selbst zählen (traits.ts). */
  traits: {
    /** Gefahrengespür nur gegen Wirkungen, die man sieht. */
    dangerSenseSees: boolean;
    /** Zwergische Unverwüstlichkeit gegen jedes Gift statt nur gegen den Zustand „vergiftet“. */
    dwarfPoisonDamage: boolean;
    /** Gnomische Gerissenheit nur gegen Magie. */
    gnomeMagicOnly: boolean;
    /** Kein Entrinnen, solange man kampfunfähig ist. */
    evasionAware: boolean;
  };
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
    initiativeSwap: false,
    tacticalMaster: false,
    lanceClose: true,
    savageRanged: false,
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
      more: false,
    },
    freeSlotToPoints: false,
    createdSlotLevel: [1, 1, 1, 1, 1],
    layOnHands: 'action',
    shortRestOne: false,
    encounter: 'thresholds',
    creation: 'species',
    featList: false,
    startWealth: false,
    halfCasterUp: false,
    prepared: 'modifier',
    uses: {
      channelCleric: [
        [18, 3],
        [6, 2],
        [2, 1],
      ],
      channelPaladin: [[3, 1]],
      secondWind: [[1, 1]],
    },
    divinity: { spark: false, undead: 'destroy', paladin: 'turnUnholy', sense: false },
    disciple: { level: 1, slotOnly: false },
    naturalRecoveryLevel: 2,
    forms: { ownHp: false, wildCost: 'action', swimLevel: 4 },
    counterspell: 'check',
    reactions: { deflect: 'missiles', redirect: 'attack', wordsCharm: true },
    healEnds: ['blinded'],
    sleepless: 'charmed',
    areaMoveHits: false,
    fightingStyles: { any: false, second: 10 },
    landPerRest: false,
    tome: { rituals: 0, perRest: false },
    traits: {
      dangerSenseSees: true,
      dwarfPoisonDamage: true,
      gnomeMagicOnly: true,
      evasionAware: false,
    },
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
    initiativeSwap: true,
    tacticalMaster: true,
    lanceClose: false,
    savageRanged: true,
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
      more: true,
    },
    freeSlotToPoints: true,
    createdSlotLevel: [2, 3, 5, 7, 9],
    layOnHands: 'bonus',
    shortRestOne: true,
    encounter: 'budget',
    creation: 'background',
    featList: true,
    startWealth: true,
    halfCasterUp: true,
    prepared: 'table',
    uses: {
      channelCleric: [
        [18, 4],
        [6, 3],
        [2, 2],
      ],
      channelPaladin: [
        [11, 3],
        [3, 2],
      ],
      secondWind: [
        [10, 4],
        [4, 3],
        [1, 2],
      ],
    },
    divinity: { spark: true, undead: 'sear', paladin: 'abjureFoes', sense: true },
    disciple: { level: 3, slotOnly: true },
    naturalRecoveryLevel: 6,
    forms: { ownHp: true, wildCost: 'bonus', swimLevel: 2 },
    counterspell: 'save',
    reactions: { deflect: { anyTypeFrom: 13 }, redirect: 'save', wordsCharm: false },
    healEnds: ['blinded', 'poisoned'],
    sleepless: 'exhaustion',
    areaMoveHits: true,
    fightingStyles: { any: true, second: 7 },
    landPerRest: true,
    tome: { rituals: 2, perRest: true },
    traits: {
      dangerSenseSees: false,
      dwarfPoisonDamage: false,
      gnomeMagicOnly: false,
      evasionAware: true,
    },
  },
};

export const rulesOf = (edition: Edition): EditionRules => EDITION_RULES[edition];

/**
 * Merker im Bogen: nach welchem Regelstand er geführt wird (Erstellung 2024 bzw. „Als 2024 führen“).
 * Fehlt er, ist der Bogen von 2014; umgerechnet wird nie. Nur für Zahlen, die am Bogen hängen
 * (Nutzungen, Kampfstile); was der Tisch regelt, richtet sich nach dem Abenteuer.
 */
export const SHEET_EDITION_KEY = 'rulesEdition';
type Marked = { values: Readonly<Record<string, unknown>> };
/** Marke für neue Bögen; ohne Marke gilt die Vorgabe. */
export const editionMark = (templateId: string, edition: Edition): Record<string, Edition> =>
  templateId === 'dnd5e' && edition !== DEFAULT_EDITION ? { [SHEET_EDITION_KEY]: edition } : {};
export const sheetEdition = (c: Marked): Edition => normalizeEdition(c.values[SHEET_EDITION_KEY]);
/** Derselbe Bogen, nach diesem Regelstand geführt. */
export const inRules = <T extends Marked>(c: T, edition: Edition): T => ({
  ...c,
  values: { ...c.values, [SHEET_EDITION_KEY]: edition },
});
