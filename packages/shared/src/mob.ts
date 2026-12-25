import { z } from 'zod';
import { ATTACK_MAX_TARGETS, hasD20, pairedDamage, pairedDamageType } from './attack';
import type { Combat } from './combat';
import type { ClientMessage } from './protocol';
import { coverChoiceSchema, type CoverChoice } from './cover';
import { DiceError, rollDice, type Rng } from './dice';
import { changesDamage } from './reaction-features';
import type { ReactionOffer } from './reactions';
import type { Message, QuickRoll } from './types';

/**
 * Viele Gegner auf einmal: Alle Mitglieder einer Gruppe greifen mit einem Klick an. Jeder Angriff
 * bleibt ein eigener Eintrag (Reaktionen, Folgen, Schaden); die gemeinsame Marke fasst sie zusammen.
 */

const id = z.string().min(1).max(64);
/** So viele Angriffe je Figur (Mehrfachangriff). */
const MOB_LABELS_MAX = 8;
/** So viele Angriffe je Klick, über alle Figuren. */
export const MOB_ATTACKS_MAX = 150;

export const mobMessages = [
  z.object({
    type: z.literal('mob.attack'),
    /** Schnellwürfe in dieser Reihenfolge; mehrere = Mehrfachangriff. */
    labels: z.array(z.string().min(1).max(120)).min(1).max(MOB_LABELS_MAX),
    /** Bei mehreren Zielen greift jeder das nächste an. */
    targetIds: z.array(id).min(1).max(ATTACK_MAX_TARGETS),
    /** Alle verdeckt würfeln; im Kampf Verdeckte würfeln immer verdeckt. */
    hidden: z.boolean().optional(),
    cover: coverChoiceSchema.optional(),
  }),
  /** Schaden aller Treffer anwenden, die noch offen sind; hält an, wenn ein Ziel fällt. */
  z.object({
    type: z.literal('mob.apply'),
    mobId: id,
    /** Nicht auf Reaktionen warten, die noch möglich sind (Schild). */
    force: z.boolean().optional(),
  }),
] as const;

/** Wer nicht angegriffen hat und warum (Anzahl Figuren). */
export interface MobSkips {
  reach: number;
  /** Aktion schon verbraucht. */
  spent: number;
  /** Gefallen, handlungsunfähig, überrascht oder ohne diesen Angriff. */
  unable: number;
  /** Angriffe, die ein früherer der Gruppe unmöglich machte (Ziel weggestoßen, Munition leer). */
  dropped: number;
}
export const NO_SKIPS: MobSkips = { reach: 0, spent: 0, unable: 0, dropped: 0 };

/** Marke an jedem Angriff einer Gruppe. */
export interface MobTag {
  id: string;
  /** Angreifer, als Zufallskennung: Spieler zählen daran nur, was sie sehen. */
  by: string;
  /** Nur am ersten Angriff und nur für die SL. */
  skipped?: MobSkips;
  /** Treffer ohne Wirkung (immun, schon gefallen): nichts mehr anzuwenden. Nur für die SL. */
  settled?: boolean;
}

/** Angebote, die gerade noch gelten (das Zurückwerfen gehört zur schon bezahlten Reaktion). */
export function liveReactions(m: Message, combat: Combat): ReactionOffer[] {
  if (!combat.active) return [];
  const spent = (id: string) => combat.combatants.some((c) => c.tokenId === id && c.reaction);
  return (m.reactions?.offers ?? []).filter(
    (o) => o.round === combat.round && (o.spell === 'redirect' || !spent(o.tokenId)),
  );
}

/** Figuren, deren Reaktion am Schaden dieses Angriffs noch etwas ändern kann. */
export const openReactions = (m: Message, combat: Combat): string[] =>
  liveReactions(m, combat)
    .filter((o) => changesDamage(o.spell))
    .map((o) => o.tokenId);

type RollMessage = Extract<ClientMessage, { type: 'dice.roll' }>;
export type RollAttack = NonNullable<RollMessage['attack']>;

/** Angriffsangabe für Schnellwurf `i`: nur W20-Würfe mit Ziel; Schaden aus dem „⚔“-Paar, Zusatzwirkung vom Wurf. */
export function quickAttack(
  rolls: readonly QuickRoll[],
  i: number,
  targetIds: string[],
  cover: CoverChoice = 'auto',
): RollAttack | undefined {
  const q = rolls[i];
  // Eine Zauberprobe (Shadowdark) ist kein Angriff.
  if (!q || q.spellDc || !targetIds.length) return undefined;
  if (!hasD20(q.expression) || q.label.endsWith('⚔')) return undefined;
  const damage = pairedDamage(rolls, i);
  const damageType = pairedDamageType(rolls, i);
  return {
    targetIds,
    ...(damage ? { damage } : {}),
    ...(damageType ? { damageType } : {}),
    ...(q.onHit ? { onHit: q.onHit } : {}),
    ...(q.hitEffect ? { hitEffect: q.hitEffect } : {}),
    ...(q.range ? { range: q.range } : {}),
    ...(cover !== 'auto' ? { cover } : {}),
  };
}

/** Taugt der Schnellwurf für die ganze Gruppe? Zauberplätze zahlt jeder für sich, von Hand. */
export const isMobRoll = (rolls: readonly QuickRoll[], i: number): boolean => {
  const q = rolls[i];
  return (
    !!q &&
    !q.percent &&
    !q.mb &&
    !q.save?.dc &&
    !q.heal &&
    !q.use?.slot &&
    !!quickAttack(rolls, i, ['x'])?.damage
  );
};

/** TP aus den Trefferwürfeln (mindestens 1); null = keine lesbaren Trefferwürfel. */
export function rolledHp(hitDice: string | undefined, rng: Rng): number | null {
  if (!hitDice || !/\d\s*[dw]\s*\d/i.test(hitDice)) return null;
  try {
    return Math.max(1, Math.floor(rollDice(hitDice, rng).total));
  } catch (err) {
    if (err instanceof DiceError) return null;
    throw err;
  }
}
