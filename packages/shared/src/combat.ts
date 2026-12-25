import { z } from 'zod';
import { handShape } from './hand-schema';
import type { Condition } from './types';
import type { SaveAbility } from './save';
import { ECONOMY_SLOTS, type ActionUse } from './economy';
import { MAX_TRIGGER, STANDARD_ACTIONS, readiedSchema, type Readied } from './standard';
import { lairActionMessage, legendaryMessage, type LairState } from './legendary';
import type { Reinforcement } from './encounters';
import type { BrutalEffect } from './melee';
import { maneuverMessage } from './maneuver';
import { MAX_TURN_SECONDS } from './turnOrder';
import type { CombatMark } from './combat-marks';

/** Zustand mit Rundendauer, z. B. „Vergiftet“ für 3 Runden. */
export interface CombatEffect {
  id: string;
  name: string;
  /** Verbleibende Runden; zählt zu Beginn des eigenen Zugs herunter. */
  rounds: number;
  /** Zustand an der Figur, der mit dem Effekt endet (z. B. aus einem Zauber). */
  condition?: Condition;
  /** Rettungswurf am Ende jedes eigenen Zugs; Erfolg beendet den Effekt. */
  save?: { ability: SaveAbility; dc: number; magic?: true };
  /** Endet schon, wenn der Zug dieses Teilnehmers beginnt (nur Server und SL). */
  until?: string;
  /** Endet, sobald die Figur Schaden nimmt (Lahmlegen, Feinde einschüchtern). */
  fragile?: true;
  /** Wer daneben steht, beendet ihn mit einer Aktion (Wachrütteln). */
  shake?: true;
  /** Vorstufe: Misslingt `save` am Zugende, beginnt dieser Zustand (Schlaf 2024). */
  deepen?: Condition;
  /** Nachricht, deren Schaden den Effekt nicht beendet (nur Server und SL). */
  cause?: string;
  /** Im Zug nur eines: Bewegung, Aktion oder Bonusaktion. */
  daze?: true;
}

export interface Combatant {
  id: string;
  name: string;
  tokenId: string | null;
  characterId: string | null;
  initiative: number | null;
  /** Verdeckt: nur der Spielleiter sieht den Eintrag. */
  hidden: boolean;
  effects: CombatEffect[];
  /** Bewegung in diesem Zug (Meter); setzt sich bei Zugbeginn zurück. */
  moved?: number;
  /** Strecke auf Reittier oder Fahrzeug in diesem Zug (Meter); zählt gegen dessen Bewegungsrate. */
  rode?: number;
  /** Spurt in diesem Zug: doppelte Bewegungsrate. */
  dash?: boolean;
  /** Aktion in diesem Zug verbraucht (wofür); fehlt = frei. */
  action?: ActionUse;
  /** Angriffswürfe der Angriffsaktion (Mehrfachangriff). */
  attacks?: number;
  /** Bonusaktion in diesem Zug verbraucht. */
  bonus?: boolean;
  /** Reaktion verbraucht; erneuert sich zu Beginn des eigenen Zugs. */
  reaction?: boolean;
  /** Rückzug: keine Gelegenheitsangriffe bis Zugende. */
  disengage?: boolean;
  /** Ausweichen bis zum nächsten eigenen Zug. */
  dodge?: boolean;
  /** Helfen: Figur (ID), gegen die der nächste Angriff eines Verbündeten Vorteil hat. */
  help?: string;
  /** Hält eine Aktion bereit (Auslöser steht im Protokoll). */
  ready?: boolean;
  /** Was bereitgehalten wird (Angriff/Zauber zum Auslösen per Reaktion). */
  readied?: Readied;
  /** Schild (Reaktionszauber): +5 RK bis zum eigenen Zugbeginn. */
  shield?: boolean;
  /** Hat sich seit dem eigenen Zug gegen einen Nahkampfangriff gewehrt (Call of Cthulhu). */
  defended?: boolean;
  /** Zielt (Call of Cthulhu, Delta Green): `set` in diesem Zug, `ready` wirkt auf den Angriff. */
  aim?: 'set' | 'ready';
  /** Hat sich seit dem eigenen Zug in Deckung geworfen: geschafft oder nicht. */
  dive?: 'ok' | 'fail';
  /** Lag in Deckung: kein Angriff in diesem Zug. */
  dove?: boolean;
  /** Zuletzt benutzte Waffe (Schnellwurf), fällt beim Entwaffnen. Nur SL. */
  wields?: string;
  /** Hast: Zusatzaktion in diesem Zug verbraucht. */
  hasteAction?: boolean;
  /** Tatendrang (D&D 5e) in diesem Zug: Zusatzaktion offen bzw. verbraucht. */
  surge?: 'ready' | 'used';
  /** Hinterhältiger Angriff in diesem Zug (egal wessen) schon eingesetzt. */
  sneaked?: boolean;
  /** Tollkühner Angriff (Barbar) bis zum nächsten eigenen Zug. */
  reckless?: boolean;
  /** Brutaler Hieb (2024): angesagte Wirkungen bzw. in diesem Zug verbraucht. */
  brutal?: BrutalEffect[] | 'used';
  /** Zusätzlicher Angriff mit Spalten in diesem Zug (egal wessen) schon genutzt. */
  cleaved?: boolean;
  /** Betäubender Schlag in diesem Zug (egal wessen) schon eingesetzt (2024). */
  stunned?: boolean;
  /** Wilder Angreifer in diesem Zug (egal wessen) schon eingesetzt. */
  savaged?: boolean;
  /** Initiative schon getauscht (Talent „Wachsam“); ein neuer Wurf erlaubt es wieder. */
  swapped?: boolean;
  /** Angriff mit der leichten Zweitwaffe in diesem Zug schon ausgeführt (2024). */
  offhand?: boolean;
  /** Raffinierter Schlag „Zurückziehen“: halbe Bewegungsrate zusätzlich in diesem Zug. */
  slip?: boolean;
  /** Davon im Liegen gekrochen (m): zählt nach dem Aufstehen doppelt. */
  crawled?: number;
  /** Folgen von Treffern (Auslaugen, Plagen …), siehe combat-marks.ts. */
  marks?: CombatMark[];
  /** Verbrauchte Fähigkeiten mit Aufladung (Name); W6 zu Beginn des eigenen Zugs. Nur SL. */
  recharge?: string[];
  /** Regeneration setzt im nächsten eigenen Zug aus (Troll nach Feuer). Nur SL. */
  regenStop?: true;
  /** Diese Runde genutzte legendäre Aktionen (Kosten). Nur SL. */
  legendary?: number;
  /** Genutzte legendäre Resistenzen. Nur SL. */
  legendaryResist?: number;
  /** Initiative wie der Wirker (Bogen- bzw. Figuren-ID): steht direkt hinter ihm. */
  follows?: string;
  /** Gepackte Figuren (IDs); Kampfende oder Abstand lösen den Griff. */
  grapples?: string[];
  /** Griffe mit festem SG zum Befreien, je gepackter Figur. Nur SL. */
  holds?: Record<string, Hold>;
  /** Gruppe gleichartiger NSC: eine Initiative, gemeinsamer Zug (siehe turnOrder.ts). */
  group?: string;
  /** Überrascht (D&D 5e): bis zum Ende des ersten Zugs keine Bewegung, Aktion oder Reaktion. */
  surprised?: boolean;
  /** Überrascht nach Regelstand 2024: Nachteil auf die Initiative, sonst nichts. */
  ambushed?: boolean;
  /** Figur gelöscht, deren Namen Spieler nicht kannten (nur Server und SL, siehe knowledge.ts). */
  unknown?: boolean;
  /** Zug nach hinten geschoben: läuft beim nächsten Mal weiter, statt neu zu beginnen. */
  delayed?: boolean;
  /** Hort (D&D 5e): eigener Platz bei Initiative 20 ohne Figur, verliert Gleichstände. Inhalt nur SL. */
  lair?: LairState;
}

/** Überrascht, gleich in welchem Regelstand (verlorener Zug oder Nachteil auf Initiative). */
export const isSurprised = (c: Pick<Combatant, 'surprised' | 'ambushed'>): boolean =>
  !!c.surprised || !!c.ambushed;

/** Griff eines Monsters: SG zum Befreien und Zustände, die mit ihm enden. */
export interface Hold {
  dc: number;
  also: Condition[];
  /** Angriff, der hält; steht nur dabei, wenn sein Text eine Höchstzahl nennt. */
  by?: string;
}

export interface Combat {
  active: boolean;
  round: number;
  /** Wer gerade am Zug ist. Bei Spielern null, wenn ein verdeckter Eintrag dran ist. */
  currentId: string | null;
  /** Immer nach Initiative sortiert (absteigend, ohne Wert zuletzt). */
  combatants: Combatant[];
  /** Neue gleichartige NSC automatisch gruppieren; bleibt über das Kampfende hinaus. */
  groupNpcs?: boolean;
  /** Zug-Timer in Sekunden (nur Anzeige); fehlt = aus. Bleibt über das Kampfende hinaus. */
  turnSeconds?: number;
  /** Hausregel: Wer am Zug ist, darf ihn nach hinten schieben. Bleibt über das Kampfende hinaus. */
  delayTurns?: boolean;
  /** Angekündigte Verstärkung aus Begegnungen. Nur SL. */
  reinforcements?: Reinforcement[];
  /** Beginn des laufenden Zugs (Serverzeit), nur mit Zug-Timer. */
  turnStartedAt?: number;
  /** Kennung des laufenden Zugs, über Kämpfe hinweg eindeutig (Zauberplatz je Zug). Nur SL. */
  turnId?: string;
}

export const EMPTY_COMBAT: Combat = { active: false, round: 0, currentId: null, combatants: [] };

export const MAX_COMBATANTS = 100;
export const MAX_EFFECTS = 20;

const id = z.string().min(1).max(64);
const name = z.string().trim().min(1).max(60);
const initiative = z.number().int().min(-99).max(999);

/** Bezeichnung des Initiativewurfs im Protokoll (in beiden Sprachen gleich). */
export const INITIATIVE_LABEL = 'Initiative';

export const combatMessages = [
  z.object({ type: z.literal('combat.start') }),
  z.object({ type: z.literal('combat.end') }),
  z.object({
    type: z.literal('combat.add'),
    entries: z
      .array(
        z.object({
          name,
          tokenId: id.nullable(),
          characterId: id.nullable(),
          hidden: z.boolean(),
          initiative: initiative.nullable().optional(),
        }),
      )
      .min(1)
      .max(50),
  }),
  z.object({
    type: z.literal('combat.update'),
    id,
    name: name.optional(),
    initiative: initiative.nullable().optional(),
    hidden: z.boolean().optional(),
  }),
  z.object({ type: z.literal('combat.remove'), id }),
  /** Initiative würfeln; Spieler nur für eigene Einträge. */
  z.object({
    type: z.literal('combat.roll'),
    ids: z.array(id).min(1).max(MAX_COMBATANTS),
    ...handShape,
  }),
  /** Talent „Wachsam“: Initiative vor Kampfbeginn mit einem Verbündeten tauschen. */
  z.object({ type: z.literal('combat.swap'), id, withId: id }),
  /** Zug weitergeben; Spieler nur, wenn ihr eigener Eintrag dran ist. */
  z.object({ type: z.literal('combat.next') }),
  z.object({ type: z.literal('combat.prev') }),
  /** Zug hinter den Nächsten schieben (Hausregel); Spieler nur den eigenen. */
  z.object({ type: z.literal('combat.delay') }),
  /** Hort in die Reihenfolge aufnehmen oder entfernen (nur SL). */
  z.object({ type: z.literal('combat.lair'), on: z.boolean(), name: name.optional() }),
  lairActionMessage,
  /** Gruppeninitiative, Zug-Timer (0 = aus) und Verzögern einstellen (nur SL). */
  z.object({
    type: z.literal('combat.settings'),
    groupNpcs: z.boolean().optional(),
    turnSeconds: z.number().int().min(0).max(MAX_TURN_SECONDS).optional(),
    delayTurns: z.boolean().optional(),
  }),
  /** Teilnehmer aus seiner Gruppe lösen (nur SL). */
  z.object({ type: z.literal('combat.ungroup'), id }),
  /** Mitglied der Gruppe am Zug führen (nur SL). */
  z.object({ type: z.literal('combat.focus'), id }),
  /** Teilnehmer überrascht an/aus (nur SL). */
  z.object({
    type: z.literal('combat.surprise'),
    ids: z.array(id).min(1).max(MAX_COMBATANTS),
    on: z.boolean(),
  }),
  /** Spurt für den Zug am Zug an/aus; Spieler nur für den eigenen Zug. */
  z.object({ type: z.literal('combat.dash'), on: z.boolean() }),
  /** Aufstehen (Zustand „liegend“): kostet die halbe Bewegungsrate. */
  z.object({ type: z.literal('combat.stand') }),
  /** Aktion/Bonusaktion/Reaktion von Hand setzen; Spieler nur eigene und nur verbrauchen. */
  z.object({
    type: z.literal('combat.economy'),
    id,
    slot: z.enum(ECONOMY_SLOTS),
    used: z.boolean(),
  }),
  /** Standardaktion der Figur am Zug; Spieler nur im eigenen Zug. `bonus`: Raffinierte Aktion. */
  z.object({
    type: z.literal('combat.standard'),
    action: z.enum(STANDARD_ACTIONS),
    targetId: id.optional(),
    trigger: z.string().trim().max(MAX_TRIGGER).optional(),
    bonus: z.boolean().optional(),
    /** Bereithalten: konkreter Angriff/Zauber aus den Schnellwürfen. */
    readied: readiedSchema.optional(),
    ...handShape,
  }),
  z.object({
    type: z.literal('combat.effect.add'),
    id,
    name: z.string().trim().min(1).max(40),
    rounds: z.number().int().min(1).max(100),
  }),
  z.object({ type: z.literal('combat.effect.remove'), id, effectId: id }),
  /** Packen, Stoßen, Befreien, Loslassen (D&D 5e). */
  maneuverMessage,
  /** Legendäre Aktion eines Monsters außerhalb seines Zugs (nur SL). */
  legendaryMessage,
] as const;
