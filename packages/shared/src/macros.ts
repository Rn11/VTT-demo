import { z } from 'zod';
import { STRESS_KINDS } from './adapt';
import { CHECK_MAX_DC, CHECK_MAX_TARGETS } from './check';
import { tensSchema } from './percent';
import { SANITY_LOSS_MAX_LENGTH } from './sanity';
import { ROLL_FIELD_MAX } from './skill-lines';

/**
 * Makroleiste (Foundry Hotbar, Roll20 Macro Bar): zehn Plätze je Person und Abenteuer
 * (Umschalt+1–0). Ein Makro merkt sich nur, *was* ausgelöst wird; ausgeführt wird es im Client
 * über die normalen Aktionen, der Server prüft dort Rechte und würfelt wie immer.
 * Nur die Person selbst sieht ihre Leiste.
 */

/** Plätze der Leiste (Umschalt+1 … Umschalt+0). */
export const MACRO_SLOTS = 10;
export const MACRO_LABEL_MAX = 40;
export const MACRO_COMMAND_MAX = 500;
/** Längste Bezeichnung eines Schnellwurfs (aus Gegenständen abgeleitet, samt Zusatz). */
const QUICK_LABEL_MAX = 120;

const id = z.string().min(1).max(64);
const label = z.string().trim().min(1).max(MACRO_LABEL_MAX);
/** Bogenfeld oder Zeile aus „Weitere Fertigkeiten“. */
const fieldKey = z.string().trim().min(1).max(ROLL_FIELD_MAX);
const loss = z.string().trim().min(1).max(SANITY_LOSS_MAX_LENGTH);

export const macroSchema = z.discriminatedUnion('kind', [
  /** Schnellwurf eines Bogens, gefunden über seine Bezeichnung (Werte bleiben aktuell). */
  z.object({
    kind: z.literal('quick'),
    label,
    characterId: id,
    roll: z.string().min(1).max(QUICK_LABEL_MAX),
    /** Verdeckt würfeln (Haken bzw. verborgenes Monster beim Ablegen). */
    hidden: z.boolean().optional(),
  }),
  /** Chat-Eingabe: Befehl (`/r 2W6+3`) oder Text. */
  z.object({
    kind: z.literal('command'),
    label,
    text: z.string().trim().min(1).max(MACRO_COMMAND_MAX),
    /** Flüster-Empfänger (Spieler-ID bzw. `gm`) für Text ohne Befehl; fehlt = an alle. */
    to: id.optional(),
  }),
  /** Probe vom eigenen Bogen (Fertigkeit, Attribut, Rettungswurf). */
  z.object({ kind: z.literal('check'), label, characterId: id, field: fieldKey }),
  /** Zufallstabelle würfeln (nur SL). */
  z.object({ kind: z.literal('table'), label, tableId: id, hidden: z.boolean() }),
  /** Probe von der Gruppe anfordern (nur SL). */
  z.object({
    kind: z.literal('request'),
    label,
    templateId: z.string().min(1).max(40),
    field: fieldKey,
    /** Fehlt = alle Spielercharaktere dieser Vorlage. */
    characterIds: z.array(id).min(1).max(CHECK_MAX_TARGETS).optional(),
    dc: z.number().int().min(1).max(CHECK_MAX_DC).optional(),
    dcHidden: z.boolean().optional(),
    blind: z.boolean().optional(),
    group: z.boolean().optional(),
    tens: tensSchema.optional(),
    sanity: z.object({ success: loss, fail: loss }).optional(),
    stress: z.enum(STRESS_KINDS).optional(),
  }),
]);
export type Macro = z.infer<typeof macroSchema>;

/** Leiste einer Person: immer `MACRO_SLOTS` Plätze, null = leer. */
export type MacroBar = (Macro | null)[];

export const EMPTY_MACROS: MacroBar = Array.from({ length: MACRO_SLOTS }, () => null);

/** Nur die Spielleitung kann Tabellen würfeln und Proben anfordern. */
export const isGmMacro = (m: Macro): boolean => m.kind === 'table' || m.kind === 'request';

/** Gespeicherte Leiste auf gültige Makros und genau `MACRO_SLOTS` Plätze bringen. */
export function normalizeMacros(raw: unknown): MacroBar {
  const list: unknown[] = Array.isArray(raw) ? raw : [];
  return EMPTY_MACROS.map((_, i) => macroSchema.safeParse(list[i]).data ?? null);
}

/** Bezeichnung auf die Länge eines Platzes kürzen (nie leer). */
export const macroLabel = (text: string): string =>
  text.trim().slice(0, MACRO_LABEL_MAX).trim() || '?';

const slot = z
  .number()
  .int()
  .min(0)
  .max(MACRO_SLOTS - 1);

export const macroMessages = [
  /** Platz belegen (null = leeren). */
  z.object({ type: z.literal('macro.set'), slot, macro: macroSchema.nullable() }),
  /** Zwei Plätze tauschen (Ziehen innerhalb der Leiste). */
  z.object({ type: z.literal('macro.swap'), from: slot, to: slot }),
] as const;
