import { damageDefense, type DamageType, type Defense, type Token } from '@vtt/shared';
import type { Db } from './db';
import { getOne, toCharacter } from './repo';

/** Teilt ein herbeigerufener Drachengeist diese Resistenz mit dem Bogen? */
const sharedResistance = (db: Db, advId: string, sheetId: string, type: DamageType): boolean =>
  db
    .prepare(
      `SELECT 1 FROM tokens WHERE adventure_id = ? AND summon IS NOT NULL
       AND json_extract(summon, '$.caster') = ? AND json_extract(summon, '$.shares') = ? LIMIT 1`,
    )
    .get(advId, sheetId, type) !== undefined;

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
  if (!c) return null;
  const own = damageDefense(c.values, type);
  if (own === 'immune' || own === 'resist' || !sharedResistance(db, advId, c.id, type)) return own;
  // Resistenz und Verwundbarkeit heben sich auf.
  return own === 'vulnerable' ? null : 'resist';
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
