import { z } from 'zod';

/**
 * Klangbrett (Owlbear DJinni): Kacheln der Spielleitung, die ein Geräusch sofort einmal abspielen.
 * Nur die Spielleitung sieht es; Spieler bekommen beim Auslösen nur das Geräusch selbst.
 */

export const SOUNDBOARD_MAX = 40;
export const SOUND_LABEL_MAX = 40;

const id = z.string().min(1).max(64);

export const soundTileSchema = z.object({
  id,
  assetId: id,
  label: z.string().trim().min(1).max(SOUND_LABEL_MAX),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  volume: z.number().min(0).max(1),
  /** Buchstabe a–z, löst mit Umschalt aus; null = nur per Klick. */
  key: z
    .string()
    .regex(/^[a-z]$/)
    .nullable(),
});
export type SoundTile = z.infer<typeof soundTileSchema>;

const unique = (list: readonly string[]): boolean => new Set(list).size === list.length;

export const soundboardSchema = z
  .array(soundTileSchema)
  .max(SOUNDBOARD_MAX)
  .refine((tiles) => unique(tiles.map((x) => x.id)))
  .refine((tiles) => unique(tiles.flatMap((x) => (x.key ? [x.key] : []))));

export const soundboardMessages = [
  /** Ganzes Klangbrett speichern (nur SL). */
  z.object({ type: z.literal('soundboard.set'), tiles: soundboardSchema }),
] as const;

/** Gespeichertes Klangbrett lesen; unbrauchbare Kacheln entfallen. */
export function normalizeSoundboard(raw: unknown): SoundTile[] {
  const list: unknown[] = Array.isArray(raw) ? raw : [];
  return list.flatMap((x) => soundTileSchema.safeParse(x).data ?? []).slice(0, SOUNDBOARD_MAX);
}

/** Dateien umschreiben (Import); `null` = Kachel entfällt. */
export const remapSoundboard = (
  tiles: readonly SoundTile[],
  remap: (assetId: string) => string | null,
): SoundTile[] =>
  tiles.flatMap((x) => {
    const assetId = remap(x.assetId);
    return assetId ? [{ ...x, assetId }] : [];
  });

/** Kachel speichern (neu oder geändert); eine schon vergebene Taste wandert zu ihr. */
export function putSoundTile(tiles: readonly SoundTile[], tile: SoundTile): SoundTile[] {
  const rest = tiles.map((x) =>
    x.id !== tile.id && tile.key !== null && x.key === tile.key ? { ...x, key: null } : x,
  );
  return rest.some((x) => x.id === tile.id)
    ? rest.map((x) => (x.id === tile.id ? tile : x))
    : [...rest, tile];
}
