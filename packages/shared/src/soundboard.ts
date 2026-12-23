import { z } from 'zod';

/**
 * Klangbrett (Owlbear DJinni): Kacheln der Spielleitung, die ein Geräusch sofort einmal oder in
 * Schleife abspielen.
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
  /** Läuft in Schleife, bis die SL sie beendet (fehlt in älteren Klangbrettern). */
  loop: z.boolean().default(false),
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
  /** Schleife einer Kachel starten oder beenden; mit `sceneId` für diese Teilgruppe (nur SL). */
  z.object({
    type: z.literal('sfx.loop'),
    tileId: id,
    on: z.boolean(),
    sceneId: id.optional(),
  }),
  /** Laufendes Geräusch abbrechen; null = alle samt Schleifen (nur SL). */
  z.object({ type: z.literal('sfx.stop'), id: id.nullable() }),
] as const;

/** Laufende Schleife (nur im Speicher des Servers); `sceneId` null = Gruppe. */
export interface SoundLoop {
  id: string;
  tileId: string;
  sceneId: string | null;
}

/** Schleife, wie sie die Geräte bekommen; Kachel und Szene erfährt nur die SL. */
export interface PlayingLoop {
  id: string;
  assetId: string;
  volume: number;
  tileId?: string;
  sceneId?: string | null;
}

/** Schleifen mit ihren Kacheln verbinden; ohne (Schleifen-)Kachel endet die Schleife. */
export const resolveLoops = (
  loops: readonly SoundLoop[],
  tiles: readonly SoundTile[],
): Required<PlayingLoop>[] =>
  loops.flatMap((l) => {
    const tile = tiles.find((x) => x.id === l.tileId);
    return tile?.loop ? [{ ...l, assetId: tile.assetId, volume: tile.volume }] : [];
  });

/** Schleife ein- oder ausschalten; unverändert = dasselbe Objekt. */
export function switchLoop(
  loops: readonly SoundLoop[],
  loop: SoundLoop,
  on: boolean,
): readonly SoundLoop[] {
  const same = (x: SoundLoop) => x.tileId === loop.tileId && x.sceneId === loop.sceneId;
  if (loops.some(same) === on) return loops;
  return on ? [...loops, loop] : loops.filter((x) => !same(x));
}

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
