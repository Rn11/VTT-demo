import {
  LIGHT_MAX,
  TOKEN_HP_MAX,
  TOKEN_HP_MIN,
  getTemplate,
  metersToCells,
  type Character,
  type Scene,
  type Token,
} from '@vtt/shared';
import type { Db } from './db';
import { toToken } from './repo';

/** Bogenwert als ganze Zahl im erlaubten LP-Bereich (Text „12“ zählt), sonst null. */
export function sheetNumber(v: unknown, min = TOKEN_HP_MIN, max = TOKEN_HP_MAX): number | null {
  let n: number | null = null;
  if (typeof v === 'number' && Number.isFinite(v)) n = Math.trunc(v);
  else if (typeof v === 'string' && /^\s*-?\d{1,6}\s*$/.test(v)) n = Number(v);
  return n !== null && n >= min && n <= max ? n : null;
}

/** Hat die Bogenvorlage (oder der Bogen selbst) ein Feld `key`? */
export function sheetHasField(c: Character, key: string): boolean {
  if (Object.hasOwn(c.values, key)) return true;
  return getTemplate(c.templateId).sections.some((s) => s.fields.some((f) => f.key === key));
}

/** Temporäre LP: 0 und leer heißen „keine“ (null). */
export const tempOrNull = (n: number | null | undefined): number | null => (n ? n : null);

/**
 * Lebenspunkte aus dem Bogen (Felder `hp`, `hpMax`, `hpTemp`); fehlende Werte bleiben wie
 * in der Figur. Ein leeres Feld `hpTemp` (Vorlage kennt es) heißt: keine temporären LP.
 */
export function hpFromSheet(
  c: Character,
  t: Pick<Token, 'hp' | 'hpMax' | 'hpTemp'>,
): { hp: number | null; hpMax: number | null; hpTemp: number | null } {
  const hp = sheetNumber(c.values['hp']);
  const max = sheetNumber(c.values['hpMax'], 1);
  const temp = sheetHasField(c, 'hpTemp') ? sheetNumber(c.values['hpTemp'], 0) : t.hpTemp;
  return { hp: hp ?? t.hp, hpMax: max ?? t.hpMax, hpTemp: tempOrNull(temp) };
}

/** Höchste Dunkelsicht im Bogen (Meter). */
const SHEET_DARKVISION_MAX = 1000;

/**
 * Dunkelsicht der Figur (Felder) aus dem Bogenfeld `darkvision` (Meter, Szenenraster).
 * Leeres Feld oder keine Szene: Wert der Figur bleibt (zurücknehmen mit 0).
 */
export function darkvisionFromSheet(
  c: Character,
  scene: Pick<Scene, 'gridDistance' | 'gridUnit'> | undefined,
  current: number,
): number {
  const m = sheetNumber(c.values['darkvision'], 0, SHEET_DARKVISION_MAX);
  if (m === null || !scene) return current;
  return Math.min(LIGHT_MAX, metersToCells(scene, m));
}

/** Alle Figuren, die mit diesem Bogen verknüpft sind. */
export function linkedTokens(db: Db, adventureId: string, characterId: string): Token[] {
  return (
    db
      .prepare('SELECT * FROM tokens WHERE adventure_id = ? AND character_id = ?')
      .all(adventureId, characterId) as Record<string, unknown>[]
  ).map(toToken);
}
