import { z } from 'zod';

/**
 * Rechte der Spieler je Abenteuer (`adventures.player_rights`), Ausnahmen je Spieler
 * (`players.rights`) und Rolle „Zuschauer“
 * (`players.spectator`). Die SL darf immer alles, Zuschauer dürfen nur zusehen.
 */
export const PLAYER_RIGHTS = ['draw', 'ruler', 'ping', 'journal', 'dice', 'ownDice'] as const;
export type PlayerRight = (typeof PLAYER_RIGHTS)[number];
export type PlayerRights = Record<PlayerRight, boolean>;

/** Voreinstellung: alles erlaubt; echte Würfel (`ownDice`, hand.ts) schaltet erst die SL ein. */
export const DEFAULT_RIGHTS: PlayerRights = {
  draw: true,
  ruler: true,
  ping: true,
  journal: true,
  dice: true,
  ownDice: false,
};

/** Gespeicherte Rechte lesen; für Fehlendes oder Kaputtes gilt die Voreinstellung. */
export function normalizeRights(raw: unknown): PlayerRights {
  const given =
    raw && typeof raw === 'object' ? (raw as Partial<Record<PlayerRight, unknown>>) : {};
  return Object.fromEntries(
    PLAYER_RIGHTS.map((r) => [r, typeof given[r] === 'boolean' ? given[r] : DEFAULT_RIGHTS[r]]),
  ) as PlayerRights;
}

/** Ausnahmen eines einzelnen Spielers (`players.rights`); Fehlendes gilt wie bei der Gruppe. */
export type OwnRights = Partial<PlayerRights>;

/** Gespeicherte Ausnahmen lesen; Fremdes und Kaputtes fällt weg (= wie Gruppe). */
export function normalizeOwnRights(raw: unknown): OwnRights {
  const given = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return Object.fromEntries(
    PLAYER_RIGHTS.filter((r) => typeof given[r] === 'boolean').map((r) => [r, given[r]]),
  ) as OwnRights;
}

/** Gilt das Recht für diesen Spieler? Eigene Ausnahme geht vor, sonst zählt die Gruppe. */
export const hasRight = (
  group: PlayerRights,
  own: OwnRights | undefined,
  right: PlayerRight,
): boolean => own?.[right] ?? group[right];

const ownRight = z.boolean().nullable().optional();

export const rightsMessages = [
  /** Rechte der Spieler ändern (nur SL); fehlende Felder bleiben. */
  z.object({
    type: z.literal('rights.update'),
    rights: z.object({
      draw: z.boolean().optional(),
      ruler: z.boolean().optional(),
      ping: z.boolean().optional(),
      journal: z.boolean().optional(),
      dice: z.boolean().optional(),
      ownDice: z.boolean().optional(),
    }),
  }),
  /** Ausnahmen für einen Spieler (nur SL): `null` = wieder wie Gruppe; fehlende Felder bleiben. */
  z.object({
    type: z.literal('rights.player'),
    id: z.string().min(1).max(64),
    rights: z.object({
      draw: ownRight,
      ruler: ownRight,
      ping: ownRight,
      journal: ownRight,
      dice: ownRight,
      ownDice: ownRight,
    }),
  }),
] as const;

const DICE_ACTIONS: ReadonlySet<string> = new Set([
  'flurry',
  'turnUndead',
  'turnUnholy',
  'divineSpark',
  'abjureFoes',
]);

/**
 * Welches Recht braucht diese Aktion eines Spielers? Von der SL oder den Regeln verlangte Würfe
 * (Proben, Rettungen, Initiative, Todesrettung) bleiben ohne „Würfeln“ möglich, ebenso das
 * Löschen eigener Zeichnungen und das Beenden von Lineal und Zeigestock.
 */
export function requiredRight(msg: {
  type: string;
  line?: unknown;
  at?: unknown;
  action?: unknown;
}): PlayerRight | null {
  switch (msg.type) {
    case 'drawing.create':
    case 'darkzone.add':
    case 'area.cast':
    case 'area.move':
      return 'draw';
    case 'map.ruler':
      return msg.line ? 'ruler' : null;
    case 'map.ping':
      return 'ping';
    case 'map.pointer':
      return msg.at ? 'ping' : null;
    case 'journal.create':
    case 'journal.update':
    case 'journal.delete':
    case 'lore.remark':
    case 'lore.unremark':
      return 'journal';
    case 'dice.roll':
    case 'percent.attack':
    case 'percent.maneuver':
    case 'mb.attack':
    case 'mb.use':
    case 'spell.cast':
    case 'spell.use':
    case 'spell.check':
    case 'scroll.read':
    case 'caster.boost':
    case 'feature.mastery':
      return 'dice';
    case 'caster.use':
      // Schlagen, Funke und Vertreiben würfeln, der Rest bucht nur um.
      return DICE_ACTIONS.has(String(msg.action)) ? 'dice' : null;
    default:
      return null;
  }
}

/**
 * „Augen“ eines Zuschauers: Er sieht, was die Figuren aller Spieler zusammen sehen. Steht überall,
 * wo sonst die Spieler-ID über eigene Figuren entscheidet (IDs sind base64url, nie `*`).
 */
export const GROUP_EYES = '*';

/** Trennt die Spieler in den Augen eines Vertreters (kommt in IDs nicht vor). */
const EYES_SEPARATOR = '+';

/** Augen eines Spielers, der andere vertritt: Er sieht (und handelt) durch die Figuren aller. */
export const jointEyes = (playerIds: readonly string[]): string => playerIds.join(EYES_SEPARATOR);

/** Sieht der Betrachter durch die Figur dieses Besitzers? */
export const seesThrough = (ownerPlayerId: string | null, eyes: string): boolean =>
  ownerPlayerId !== null &&
  (eyes === GROUP_EYES ||
    ownerPlayerId === eyes ||
    (eyes.includes(EYES_SEPARATOR) && eyes.split(EYES_SEPARATOR).includes(ownerPlayerId)));
