import type { Token } from '@vtt/shared';

export interface LookChoice {
  /** null = Grundbild. */
  id: string | null;
  /** null = Grundbild (Beschriftung aus den UI-Texten). */
  label: string | null;
  assetId: string | null;
  active: boolean;
}

/** Bilder einer Figur zum Umschalten, Grundbild zuerst; leer = es gibt keine weiteren. */
export function lookChoices(token: Token | undefined, portrait: string | null): LookChoice[] {
  const looks = token?.looks;
  if (!token || !looks) return [];
  const base = looks.base ? (looks.base.assetId ?? portrait) : token.assetId;
  return [
    { id: null, label: null, assetId: base, active: looks.shown === null },
    ...looks.list.map(({ id, label, assetId }) => ({
      ...{ id, label, assetId },
      active: looks.shown === id,
    })),
  ];
}
