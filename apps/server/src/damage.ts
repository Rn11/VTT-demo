import { damageDefense, type DamageType, type Defense, type Token } from '@vtt/shared';
import type { Db } from './db';
import { getOne, toCharacter } from './repo';

/**
 * Abwehr einer Figur gegen eine Schadensart laut verknüpftem Bogen
 * (Felder Resistenzen/Immunitäten/Verwundbarkeiten). Ohne Art oder Bogen: keine.
 */
export function tokenDefense(
  db: Db,
  advId: string,
  t: Pick<Token, 'characterId'>,
  type: DamageType | undefined,
): Defense | null {
  if (!type || !t.characterId) return null;
  const c = getOne(db, 'characters', toCharacter, t.characterId, advId);
  return c ? damageDefense(c.values, type) : null;
}

/** Abwehr als optionales Feld eines Protokoll-Ziels. */
export function defenseField(
  db: Db,
  advId: string,
  t: Pick<Token, 'characterId'>,
  type: DamageType | undefined,
): { defense?: Defense } {
  const d = tokenDefense(db, advId, t, type);
  return d ? { defense: d } : {};
}
