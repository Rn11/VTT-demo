import { z } from 'zod';
import type { Token } from './types';

/**
 * Figur mit mehreren Bildern (Wache schläft, Maske ab): neben dem Grundbild bis zu sieben weitere,
 * umschaltbar im Kartenmenü. Name und Größe wechseln nur mit, wo das Bild eigene hat; Werte nie (das
 * macht „Gestalt wechseln“, forms.ts). Mitspieler erfahren nur das gezeigte Bild.
 */

/** Bilder je Figur samt Grundbild. */
export const LOOKS_MAX = 8;
export const LOOK_LABEL_MAX = 40;

const id = z.string().min(1).max(64);
const lookName = z.string().trim().max(120);
const lookSize = z.number().min(0.25).max(20);

const lookShape = {
  label: z.string().trim().min(1).max(LOOK_LABEL_MAX),
  /** null = Bilddatei gelöscht. */
  assetId: id.nullable(),
  /** Fehlt = wie Grundbild. */
  name: lookName.optional(),
  size: lookSize.optional(),
};

const lookSchema = z.object({ id, ...lookShape });
export type TokenLook = z.infer<typeof lookSchema>;

export const tokenLooksSchema = z.object({
  list: z.array(lookSchema).max(LOOKS_MAX - 1),
  /** Gezeigtes Bild; null = Grundbild. */
  shown: id.nullable(),
  /** Grundbild, solange ein anderes gezeigt wird (sonst steht es in der Figur selbst). */
  base: z
    .object({
      /** null = keins, oder das Porträt des Charakters. */
      assetId: id.nullable(),
      /** Fehlen nur beim Besitzer (nicht SL). */
      name: lookName.optional(),
      size: lookSize.optional(),
    })
    .nullable(),
});
export type TokenLooks = z.infer<typeof tokenLooksSchema>;

export const lookMessages = [
  /** Weitere Bilder einer Figur festlegen (SL); neue Einträge ohne `id`. */
  z.object({
    type: z.literal('token.looks'),
    id,
    list: z.array(z.object({ id: id.optional(), ...lookShape })).max(LOOKS_MAX - 1),
  }),
  /**
   * Einzelne Änderungen (SL). Der Server rechnet sie in seinen Stand ein: Schnell aufeinander folgende
   * Eingaben überschreiben sich so nicht mit einer veralteten Liste.
   */
  z.object({ type: z.literal('token.look.add'), id, label: lookShape.label }),
  z.object({
    type: z.literal('token.look.edit'),
    id,
    look: id,
    /** `null` bei Name und Größe = wieder wie Grundbild. */
    patch: z.object({
      label: lookShape.label.optional(),
      assetId: lookShape.assetId.optional(),
      name: lookName.nullable().optional(),
      size: lookSize.nullable().optional(),
    }),
  }),
  z.object({ type: z.literal('token.look.remove'), id, look: id }),
  /** Bild umschalten (SL oder Besitzer); null = Grundbild. */
  z.object({ type: z.literal('token.look'), id, look: id.nullable() }),
] as const;

type Looking = Pick<Token, 'name' | 'size' | 'assetId' | 'looks'>;
type Outfit = Pick<Token, 'name' | 'size' | 'assetId'> & { looks: TokenLooks };

/**
 * Figur mit den Bildern aus `list`, gezeigt wird `shown` (unbekannt = Grundbild). `portrait` ist das
 * Porträt ihres Charakters: Es wird nicht als Grundbild gemerkt, zurück kommt immer das heutige.
 */
export function wearLook(
  t: Looking,
  list: readonly TokenLook[],
  shown: string | null,
  portrait: string | null,
): Outfit {
  const stored = t.looks?.base;
  const base = {
    assetId: stored ? stored.assetId : t.assetId === portrait ? null : t.assetId,
    name: stored?.name ?? t.name,
    size: stored?.size ?? t.size,
  };
  const look = list.find((l) => l.id === shown);
  if (!look)
    return {
      ...base,
      assetId: stored ? (stored.assetId ?? portrait) : t.assetId,
      looks: { list: [...list], shown: null, base: null },
    };
  return {
    name: look.name ?? base.name,
    size: look.size ?? base.size,
    assetId: look.assetId,
    looks: { list: [...list], shown: look.id, base },
  };
}

export type LookPatch = Extract<
  z.infer<(typeof lookMessages)[number]>,
  { type: 'token.look.edit' }
>['patch'];

/** Eintrag mit geänderten Feldern; `null` bei Name und Größe entfernt das Eigene. */
export function patchLook(look: TokenLook, patch: LookPatch): TokenLook {
  const name = patch.name === undefined ? look.name : (patch.name ?? undefined);
  const size = patch.size === undefined ? look.size : (patch.size ?? undefined);
  return {
    id: look.id,
    label: patch.label ?? look.label,
    assetId: patch.assetId === undefined ? look.assetId : patch.assetId,
    ...(name !== undefined ? { name } : {}),
    ...(size !== undefined ? { size } : {}),
  };
}

/**
 * Die SL ändert Name, Größe oder Bild der Figur, während ein anderes Bild gezeigt wird: Die Änderung
 * gilt dem gezeigten Bild, wo es Eigenes hat, sonst dem Grundbild.
 */
export function editLooks(
  looks: TokenLooks,
  patch: { name?: string; size?: number; assetId?: string | null },
): TokenLooks {
  const { base, shown } = looks;
  const look = looks.list.find((l) => l.id === shown);
  if (!base || !look) return looks;
  const { name, size, assetId } = patch;
  const own = {
    ...(name !== undefined && look.name !== undefined ? { name } : {}),
    ...(size !== undefined && look.size !== undefined ? { size } : {}),
    ...(assetId !== undefined ? { assetId } : {}),
  };
  const common = {
    ...(name !== undefined && look.name === undefined ? { name } : {}),
    ...(size !== undefined && look.size === undefined ? { size } : {}),
  };
  return {
    ...looks,
    list: looks.list.map((l) => (l === look ? { ...l, ...own } : l)),
    base: { ...base, ...common },
  };
}

/** Datei-IDs aller Bilder übersetzen (Import, Baustein, gelöschte Datei). */
export function mapLookImages(
  looks: TokenLooks,
  image: (id: string | null) => string | null,
): TokenLooks {
  return {
    ...looks,
    list: looks.list.map((l) => ({ ...l, assetId: image(l.assetId) })),
    base: looks.base && { ...looks.base, assetId: image(looks.base.assetId) },
  };
}

/** Bilder für den Besitzer: was er zum Umschalten braucht; andere Namen und Größen bleiben SL-Wissen. */
export const ownerLooks = ({ list, shown, base }: TokenLooks): TokenLooks => ({
  list: list.map(({ id, label, assetId }) => ({ id, label, assetId })),
  shown,
  base: base && { assetId: base.assetId },
});
