import { z } from 'zod';
import type { Combat, Combatant } from './combat';
import type { Character, SheetItem, Token } from './types';
import { withMagic } from './magic';
import { fieldBonus, getTemplate } from './sheets';
import { SPEED_ZERO } from './movement';
import { rulesOf, type Edition } from './edition';
import { SPELL_LEVEL_MAX } from './uses';

/**
 * Standardaktionen (D&D 5e), je eine Aktion: Rückzug (keine Gelegenheitsangriffe bis Zugende),
 * Ausweichen (Angriffe gegen die Figur mit Nachteil, GE-Rettungswürfe mit Vorteil bis zum
 * nächsten eigenen Zug), Helfen (nächster Angriff eines Verbündeten auf das Ziel mit Vorteil),
 * Verstecken (Heimlichkeitswurf, Zustand „versteckt“: Vorteil auf den nächsten Angriff),
 * Bereithalten (Auslöser ansagen, später per Reaktion). Zielen nur in Call of Cthulhu und Delta
 * Green (percentManeuver.ts). Spurt: eigener Schalter (`combat.dash`).
 */
export const STANDARD_ACTIONS = ['disengage', 'dodge', 'help', 'hide', 'ready', 'aim'] as const;
export type StandardAction = (typeof STANDARD_ACTIONS)[number];

/** Raffinierte Aktion (Schurke): Rückzug und Verstecken auch als Bonusaktion. */
export const CUNNING_ACTIONS: readonly StandardAction[] = ['disengage', 'hide'];
const CUNNING = /raffinierte aktion|cunning action/i;

/** Höchstlänge des Auslösers beim Bereithalten. */
export const MAX_TRIGGER = 120;

/** Verbrauch eines Wurfs (Eintrag im Bogen des Sprechers, optional Zauberplatz-Grad). */
export const itemUseSchema = z.object({
  item: z.string().trim().min(1).max(80),
  slot: z.number().int().min(1).max(SPELL_LEVEL_MAX).optional(),
  spell: z.string().trim().min(1).max(80).optional(),
});

/** Bereitgehaltener Angriff/Zauber (Schnellwurf des Bogens, per Name). */
export const readiedSchema = z.object({
  label: z.string().trim().min(1).max(120),
  /** Zauber: Platz wird beim Bereithalten verbraucht. */
  use: itemUseSchema.optional(),
  /** Konzentrationszauber (Konzentration bleibt nach dem Auslösen). */
  concentration: z.boolean().optional(),
});

/** Was ein Teilnehmer bereithält (am Kampfeintrag). */
export interface Readied {
  /** Name des Schnellwurfs; fehlt = nur Auslöser (frei). */
  label?: string;
  /** Zauber mit verbrauchtem Platz: Konzentration hält ihn bis zum Auslösen. */
  spell?: boolean;
  /** Verbrauchter Zauberplatz-Grad (Zusatzwürfel beim Auslösen). */
  slot?: number;
  /** Ist der Zauber selbst ein Konzentrationszauber? */
  concentration?: boolean;
  /** NSC: Spieler sehen nicht, dass bzw. was er bereithält. */
  secret?: boolean;
}

/** Bereitgehaltene Aktion auslösen? Nur mit Schnellwurf und freier Reaktion. */
export function canRelease(c: Pick<Combatant, 'readied' | 'reaction'>): boolean {
  return !!c.readied?.label && !c.reaction;
}

/** Passive Wahrnehmung: 10 + Wahrnehmungsbonus. */
export const PASSIVE_BASE = 10;
const PERCEPTION_FIELD = 'perception';

/** Passive Wahrnehmung eines Bogens (Feld „Wahrnehmung“); ohne Bogen bzw. Feld 10. */
export function passivePerception(
  sheet: (Pick<Character, 'templateId' | 'values'> & { items?: readonly SheetItem[] }) | null,
): number {
  if (!sheet) return PASSIVE_BASE;
  const c = withMagic(sheet);
  const field = getTemplate(c.templateId)
    .sections.flatMap((s) => s.fields)
    .find((f) => f.key === PERCEPTION_FIELD);
  const bonus = field?.roll ? fieldBonus(field, c.values[PERCEPTION_FIELD], c.values) : null;
  return PASSIVE_BASE + (bonus ?? 0);
}

/** Versteckt, wenn die Heimlichkeit jede passive Wahrnehmung erreicht (2024: festen SG). */
export function hideOutcome(
  edition: Edition,
  stealth: number,
  passives: readonly number[],
): boolean {
  const { hideDc } = rulesOf(edition);
  if (hideDc !== null) return stealth >= hideDc;
  return passives.every((p) => stealth >= p);
}

/** Kennt der Bogen die Raffinierte Aktion (Merkmale)? */
export function hasCunningAction(values: Readonly<Record<string, unknown>> | undefined): boolean {
  return CUNNING.test(String(values?.['features'] ?? ''));
}

/** Kampfeintrag einer Figur (direkt oder über denselben Bogen). */
export function combatantOfToken(
  combat: Combat,
  t: Pick<Token, 'id' | 'characterId'>,
): Combatant | undefined {
  return combat.combatants.find(
    (c) => c.tokenId === t.id || (t.characterId !== null && c.characterId === t.characterId),
  );
}

/** Weicht die Figur aus? Wirkt nicht, wenn sie handlungsunfähig ist oder sich nicht bewegen kann. */
export function dodging(
  combat: Combat,
  t: Pick<Token, 'id' | 'characterId' | 'conditions'>,
): boolean {
  if (!combat.active) return false;
  const c = combatantOfToken(combat, t);
  return !!c?.dodge && !t.conditions.some((x) => SPEED_ZERO.includes(x));
}

/** Kampfeinträge, die dem Angreifer gegen dieses Ziel helfen (nicht er selbst). */
export function helpersFor(
  combat: Combat,
  targetId: string,
  self: (c: Combatant) => boolean,
): Combatant[] {
  if (!combat.active) return [];
  return combat.combatants.filter((c) => c.help === targetId && !self(c));
}

/** Hilfe verbraucht: der erste Angriff hat sie genutzt. */
export function consumeHelp(combat: Combat, helperIds: readonly string[]): Combat {
  return {
    ...combat,
    combatants: combat.combatants.map((c) => {
      if (!helperIds.includes(c.id)) return c;
      const { help: _h, ...rest } = c;
      return rest;
    }),
  };
}

/** Bereithalten endet (ausgelöst oder verfallen). */
export function clearReady(c: Combatant): Combatant {
  if (!c.ready && !c.readied) return c;
  const { ready: _r, readied: _d, ...rest } = c;
  return rest;
}

/** Zugende: Rückzug und Überraschung enden. */
export function endTurn(c: Combatant): Combatant {
  if (!c.disengage && !c.surprised && !c.ambushed && !c.surge) return c;
  const { disengage: _d, surprised: _s, ambushed: _a, surge: _u, ...rest } = c;
  return rest;
}
