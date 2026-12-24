import { z } from 'zod';
import { SCENE_LIGHTS_MAX } from './lights';
import { PROPS_MAX } from './props';
import { TOKEN_DELETE_MAX, TOKEN_GROUP_MAX, moveSchema, placedSchema } from './tokenGroup';

/**
 * Mehreres auf einmal (nur SL): Figuren, Objekte und feste Lichter einer Szene gemeinsam ziehen,
 * kopieren, sperren, zeigen und löschen. Jede Nachricht ist ein Schritt im Rückgängig.
 */
const id = z.string().min(1).max(64);
const props = z.array(id).max(PROPS_MAX);
const lights = z.array(id).max(SCENE_LIGHTS_MAX);
const spots = {
  props: z.array(placedSchema).max(PROPS_MAX),
  lights: z.array(placedSchema).max(SCENE_LIGHTS_MAX),
};
const picked = { sceneId: id, tokens: z.array(id).max(TOKEN_DELETE_MAX), props, lights };

const patchSchema = z
  .object({
    /** Figuren und Objekte; Lichter kennen kein Verstecken. */
    hidden: z.boolean(),
    /** Figuren und Objekte. */
    locked: z.boolean(),
    /** Nur Lichter. */
    on: z.boolean(),
  })
  .partial();
export type MapGroupPatch = z.infer<typeof patchSchema>;

export const mapGroupMessages = [
  /** Neue Stellen; Figuren wie bei `token.moveMany`. */
  z.object({
    type: z.literal('mapGroup.move'),
    sceneId: id,
    tokens: z
      .array(moveSchema)
      .max(TOKEN_GROUP_MAX)
      .refine((m) => new Set(m.map((x) => x.id)).size === m.length),
    ...spots,
  }),
  z.object({ type: z.literal('mapGroup.update'), ...picked, patch: patchSchema }),
  z.object({ type: z.literal('mapGroup.delete'), ...picked }),
  /** Kopien setzen; `from`: Szene, auf der die kopierten Objekte und Lichter stehen. */
  z.object({
    type: z.literal('mapGroup.paste'),
    sceneId: id,
    from: id,
    tokens: z.array(placedSchema).max(TOKEN_GROUP_MAX),
    ...spots,
  }),
] as const;
