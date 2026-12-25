import { z } from 'zod';
import type { Combat, Combatant } from './combat';
import type { Condition, SheetItem, Token } from './types';
import { abilityModifier, fieldNumber } from './sheets';

/**
 * Reaktionszauber (D&D 5e): Schild (+5 RK bis zum eigenen Zugbeginn, auch gegen den
 * auslösenden Treffer) und Gegenzauber (unterbricht einen Zauber in 18 m). Der Server
 * bietet sie passenden Figuren an; Annehmen kostet Reaktion und Zauberplatz.
 */

export const REACTION_SPELLS = ['shield', 'counterspell', 'protection'] as const;
/** `protection`: Kampfstil „Schutz“, kein Zauber (kostet nur die Reaktion). */
export type ReactionSpell = (typeof REACTION_SPELLS)[number];
type RealSpell = Exclude<ReactionSpell, 'protection'>;
export const reactionSpellSchema = z.enum(REACTION_SPELLS);

export const SHIELD_AC = 5;
/** Mindestgrad je Reaktionszauber. */
export const REACTION_LEVEL: Record<RealSpell, number> = { shield: 1, counterspell: 3 };
/** Reichweite des Gegenzaubers (18 m = 60 ft). */
export const COUNTER_RANGE_M = 18;

const NAMES: Record<RealSpell, RegExp> = {
  shield: /^\s*(schild|shield)\s*$/i,
  counterspell: /^\s*(gegenzauber|counterspell)\s*$/i,
};

/** Zauber im Bogen (Fähigkeit, nicht der Gegenstand „Schild“). */
export function reactionSpellItem(
  items: readonly SheetItem[],
  spell: RealSpell,
): SheetItem | undefined {
  return items.find((it) => it.kind === 'ability' && NAMES[spell].test(it.name));
}

/** Wer so daliegt, kann nicht reagieren. */
export const NO_REACTION: readonly Condition[] = [
  'unconscious',
  'paralyzed',
  'stunned',
  'turned',
  'dead',
];

export interface ReactionOffer {
  spell: ReactionSpell;
  /** Figur, die reagieren darf. */
  tokenId: string;
  name: string;
  /** Spieler, dem das Angebot gilt; null = Spielleitung. */
  owner: string | null;
  /** Kampfrunde, in der das Angebot gilt. */
  round: number;
}

export interface MessageReactions {
  offers: ReactionOffer[];
  /** Grad des gewirkten Zaubers (nur SL und Wirker sehen ihn). */
  level?: number;
  /** Bogen oder Figur des Wirkers (nur Server und SL). */
  caster?: string;
  /** Ein Zauberplatz hat bezahlt: Er kommt zurück, wenn der Gegenzauber ihn verschont (nur Server und SL). */
  paid?: true;
  /** Gegenzauber: wer, und ob er gelang. */
  countered?: {
    by: string;
    ok: boolean;
    /** Spieler kennen den Namen nicht (nur Server und SL). */
    unknown?: boolean;
  };
}

/** Macht Schild aus dem Treffer einen Fehlschlag? */
export function shieldTurnsMiss(total: number, ac: number): boolean {
  return total < ac + SHIELD_AC;
}

/** Kampfeintrag zu einer Figur (direkt oder über ihren Bogen). */
export function combatantOf(
  combat: Combat,
  t: Pick<Token, 'id' | 'characterId'>,
): Combatant | undefined {
  return combat.combatants.find(
    (c) => c.tokenId === t.id || (t.characterId !== null && c.characterId === t.characterId),
  );
}

/** Steht für die Figur gerade Schild (+5 RK)? */
export function shielded(combat: Combat | undefined, t: Pick<Token, 'id' | 'characterId'>) {
  return !!combat?.active && !!combatantOf(combat, t)?.shield;
}

/**
 * Zaubermodifikator aus dem Bogen: Zauber-SG − 8 − Übungsbonus, sonst der beste aus IN/WE/CH.
 */
export function spellcastingModifier(values: Readonly<Record<string, unknown>>): number {
  const dc = fieldNumber(values['spellDc']);
  const prof = fieldNumber(values['prof']);
  if (dc !== null && prof !== null) return dc - 8 - prof;
  const mods = ['int', 'wis', 'cha'].map((k) => fieldNumber(values[k]));
  const known = mods.filter((n): n is number => n !== null).map(abilityModifier);
  return known.length ? Math.max(...known) : 0;
}

/** SG der Attributsprobe, wenn der Gegenzauber-Platz niedriger als der Zauber ist. */
export const counterDc = (level: number): number => 10 + level;

/** Gelingt der Gegenzauber automatisch (Platz ≥ Zaubergrad)? */
export const counterAuto = (slot: number, level: number): boolean => slot >= level;
