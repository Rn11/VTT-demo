import type { Character, Token } from '@vtt/shared';
import type { Db } from './db';
import { toToken } from './repo';

/** Bogenwert als ganze Zahl (Text „12“ zählt), sonst null. */
export function sheetNumber(v: unknown): number | null {
  if (typeof v === 'number' && Number.isFinite(v)) return Math.trunc(v);
  if (typeof v === 'string' && /^\s*-?\d+\s*$/.test(v)) return Number(v);
  return null;
}

/** Lebenspunkte aus dem Bogen (Felder `hp`, `hpMax`); fehlende Werte bleiben wie in der Figur. */
export function hpFromSheet(
  c: Character,
  t: Pick<Token, 'hp' | 'hpMax'>,
): { hp: number | null; hpMax: number | null } {
  const hp = sheetNumber(c.values['hp']);
  const max = sheetNumber(c.values['hpMax']);
  return { hp: hp ?? t.hp, hpMax: max !== null && max >= 1 ? max : t.hpMax };
}

/** Alle Figuren, die mit diesem Bogen verknüpft sind. */
export function linkedTokens(db: Db, adventureId: string, characterId: string): Token[] {
  return (
    db
      .prepare('SELECT * FROM tokens WHERE adventure_id = ? AND character_id = ?')
      .all(adventureId, characterId) as Record<string, unknown>[]
  ).map(toToken);
}
