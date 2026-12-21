import { z } from 'zod';

/**
 * Mehrere Figuren gemeinsam (Lasso): Formation verschieben, Figuren kopieren und einfügen.
 */

/** So viele Figuren lassen sich auf einmal bewegen bzw. einfügen. */
export const TOKEN_GROUP_MAX = 50;
/** Höchstzahl Wegpunkte einer Bewegung (ohne Start und Ziel). */
export const MOVE_WAYPOINTS_MAX = 40;

const id = z.string().min(1).max(64);
const coord = z.number().finite().min(-100_000).max(100_000);
/** Zielpunkt einer Figur; `path`: Wegpunkte zwischen Start und Ziel. */
const target = { id, x: coord, y: coord };

export const tokenGroupMessages = [
  /** Formation verschieben (Spieler: nur eigene Figuren). Alle ziehen oder keine. */
  z.object({
    type: z.literal('token.moveMany'),
    moves: z
      .array(
        z.object({
          ...target,
          path: z
            .array(z.object({ x: coord, y: coord }))
            .max(MOVE_WAYPOINTS_MAX)
            .optional(),
        }),
      )
      .min(1)
      .max(TOKEN_GROUP_MAX)
      .refine((m) => new Set(m.map((x) => x.id)).size === m.length),
  }),
  /** Kopien vorhandener Figuren in eine Szene setzen (nur SL). */
  z.object({
    type: z.literal('token.paste'),
    sceneId: id,
    copies: z.array(z.object(target)).min(1).max(TOKEN_GROUP_MAX),
  }),
] as const;

/** „Goblin 2“ → „Goblin“: Name ohne laufende Nummer. */
export const baseName = (name: string): string => name.replace(/\s+\d+$/, '') || name;

/** Nächster freier Name: „Goblin“, „Goblin 2“, „Goblin 3“ … */
export function nextFreeName(name: string, taken: ReadonlySet<string>): string {
  if (!taken.has(name)) return name;
  const base = baseName(name);
  for (let n = 2; ; n++) if (!taken.has(`${base} ${n}`)) return `${base} ${n}`;
}
