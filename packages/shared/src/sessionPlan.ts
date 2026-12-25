import { z } from 'zod';

/**
 * Sitzung vorbereiten (D&D Beyond DM Prep): Ablaufplan der SL (`adventures.plan`) aus Schritten, die
 * ein Klick startet und abhakt, und Aufgaben der Gruppe (`adventures.quests`). Den Plan kennt nur die
 * SL; Aufgaben sehen Spieler erst, wenn die SL sie freigibt.
 */

export const PLAN_STEPS_MAX = 100;
export const PLAN_TEXT_MAX = 200;
export const QUESTS_MAX = 50;
export const QUEST_TITLE_MAX = 120;
export const QUEST_TEXT_MAX = 2000;

/** Was ein Schritt startet. */
export const PLAN_TARGETS = ['scene', 'encounter', 'handout', 'table', 'note', 'lore'] as const;
export type PlanTarget = (typeof PLAN_TARGETS)[number];

const id = z.string().min(1).max(64);
const stepText = z.string().trim().max(PLAN_TEXT_MAX);

export const planStepSchema = z.object({
  id,
  /** null = reiner Merkzettel: nur abhaken. */
  target: z.object({ kind: z.enum(PLAN_TARGETS), id }).nullable(),
  /** Stichwort der SL; bei Schritten ohne Ziel der ganze Inhalt. */
  text: stepText,
  done: z.boolean(),
});
export type PlanStep = z.infer<typeof planStepSchema>;

export const QUEST_STATUS = ['open', 'done', 'failed'] as const;
export type QuestStatus = (typeof QUEST_STATUS)[number];

const questTitle = z.string().trim().min(1).max(QUEST_TITLE_MAX);
const questText = z.string().max(QUEST_TEXT_MAX);
const questStatus = z.enum(QUEST_STATUS);

export const questSchema = z.object({
  id,
  title: questTitle,
  text: questText,
  status: questStatus,
  /** Sehen die Spieler die Aufgabe? */
  shown: z.boolean(),
});
export type Quest = z.infer<typeof questSchema>;

export const planMessages = [
  z.object({
    type: z.literal('plan.add'),
    target: planStepSchema.shape.target,
    text: stepText,
  }),
  z.object({
    type: z.literal('plan.set'),
    id,
    text: stepText.optional(),
    done: z.boolean().optional(),
  }),
  /** Um einen Platz nach oben bzw. unten. */
  z.object({ type: z.literal('plan.move'), id, by: z.union([z.literal(-1), z.literal(1)]) }),
  z.object({ type: z.literal('plan.remove'), id }),
  /** Alle erledigten Schritte entfernen. */
  z.object({ type: z.literal('plan.clearDone') }),
  /**
   * Schritt starten und abhaken: Szene zeigen, Begegnung beginnen, Handout für alle freigeben,
   * Person oder Ort aufdecken, auf der Tabelle würfeln. `again` = bewusst noch einmal; sonst startet ein Doppelklick nur einmal.
   */
  z.object({
    type: z.literal('plan.run'),
    id,
    again: z.boolean().optional(),
    lang: z.enum(['de', 'en']).optional(),
    /** TP aus den Trefferwürfeln statt Durchschnitt. */
    rollHp: z.boolean().optional(),
  }),
  z.object({
    type: z.literal('quest.add'),
    title: questTitle,
    text: questText,
    shown: z.boolean(),
  }),
  z.object({
    type: z.literal('quest.set'),
    id,
    title: questTitle.optional(),
    text: questText.optional(),
    status: questStatus.optional(),
    shown: z.boolean().optional(),
  }),
  z.object({ type: z.literal('quest.remove'), id }),
] as const;

/** Gespeicherte Liste lesen; Unbrauchbares fällt weg. */
function readList<T>(raw: unknown, schema: z.ZodType<T>, max: number): T[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .flatMap((x) => {
      const r = schema.safeParse(x);
      return r.success ? [r.data] : [];
    })
    .slice(0, max);
}

export const normalizePlan = (raw: unknown): PlanStep[] =>
  readList(raw, planStepSchema, PLAN_STEPS_MAX);

export const normalizeQuests = (raw: unknown): Quest[] => readList(raw, questSchema, QUESTS_MAX);

/** Spieler kennen nur freigegebene Aufgaben. */
export const playerQuests = (quests: readonly Quest[]): Quest[] => quests.filter((q) => q.shown);

/** Schritt um einen Platz verschieben; am Rand bleibt die Reihenfolge. */
export function moveStep(plan: readonly PlanStep[], stepId: string, by: -1 | 1): PlanStep[] {
  const from = plan.findIndex((s) => s.id === stepId);
  const step = plan[from];
  const to = from + by;
  if (!step || to < 0 || to >= plan.length) return [...plan];
  return plan.toSpliced(from, 1).toSpliced(to, 0, step);
}

/** Schritte mit neuen Kennungen (Import, Kopie); was kein Ziel mehr hat, entfällt. */
export const remapPlan = (
  plan: readonly PlanStep[],
  remap: (old: string) => string | null,
): PlanStep[] =>
  plan.flatMap((s) => {
    if (!s.target) return [s];
    const next = remap(s.target.id);
    return next ? [{ ...s, target: { ...s.target, id: next } }] : [];
  });
