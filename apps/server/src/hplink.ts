import {
  LIGHT_MAX,
  SENSES,
  TOKEN_HP_MAX,
  TOKEN_HP_MIN,
  exhaustionHpMax,
  exhaustionLevel,
  fieldKeys,
  getTemplate,
  metersToCells,
  type Character,
  type Scene,
  type Sense,
  type Token,
  type Edition,
} from '@vtt/shared';
import type { Db } from './db';
import { getOne, toCharacter, toScene, toToken, editionOf } from './repo';
import type { Rooms } from './rooms';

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
  return getTemplate(c.templateId).sections.some((s) =>
    s.fields.some((f) => fieldKeys(f).includes(key)),
  );
}

/** Temporäre LP: 0 und leer heißen „keine“ (null). */
export const tempOrNull = (n: number | null | undefined): number | null => (n ? n : null);

/**
 * Lebenspunkte aus dem Bogen (Felder `hp`, `hpMax`, `hpTemp`); fehlende Werte bleiben wie
 * in der Figur. Ein leeres Feld `hpTemp` (Vorlage kennt es) heißt: keine temporären LP.
 */
export function hpFromSheet(
  edition: Edition,
  c: Character,
  t: Pick<Token, 'hp' | 'hpMax' | 'hpTemp'>,
): { hp: number | null; hpMax: number | null; hpTemp: number | null } {
  const hp = sheetNumber(c.values['hp']);
  const raw = sheetNumber(c.values['hpMax'], 1);
  // Erschöpfung ab Stufe 4 halbiert das Maximum.
  const max = raw === null ? null : exhaustionHpMax(edition, raw, exhaustionLevel(c.values));
  const temp = sheetHasField(c, 'hpTemp') ? sheetNumber(c.values['hpTemp'], 0) : t.hpTemp;
  return { hp: hp ?? t.hp, hpMax: max ?? t.hpMax, hpTemp: tempOrNull(temp) };
}

/** Höchste Sinnesreichweite im Bogen (Meter). */
const SHEET_SENSE_MAX = 1000;

/**
 * Sinn der Figur (Felder) aus dem gleichnamigen Bogenfeld (Meter, Szenenraster), z. B. `darkvision`.
 * Leeres Feld oder keine Szene: Wert der Figur bleibt (zurücknehmen mit 0).
 */
export function senseFromSheet(
  c: Character,
  scene: Pick<Scene, 'gridDistance' | 'gridUnit'> | undefined,
  sense: Sense,
  current: number,
): number {
  const m = sheetNumber(c.values[sense], 0, SHEET_SENSE_MAX);
  if (m === null || !scene) return current;
  return Math.min(LIGHT_MAX, metersToCells(scene, m));
}

/** Alle Sinne der Figur aus dem Bogen. */
export function sensesFromSheet(
  c: Character,
  scene: Pick<Scene, 'gridDistance' | 'gridUnit'> | undefined,
  t: Pick<Token, Sense>,
): Pick<Token, Sense> {
  return Object.fromEntries(SENSES.map((s) => [s, senseFromSheet(c, scene, s, t[s])])) as Pick<
    Token,
    Sense
  >;
}

/** Alle Figuren, die mit diesem Bogen verknüpft sind. */
export function linkedTokens(db: Db, adventureId: string, characterId: string): Token[] {
  return (
    db
      .prepare('SELECT * FROM tokens WHERE adventure_id = ? AND character_id = ?')
      .all(adventureId, characterId) as Record<string, unknown>[]
  ).map(toToken);
}

/** Verknüpfte Figuren auf den Stand des Bogens bringen; `touchedId` wird immer verteilt. */
export function syncTokensFromSheet(
  ctx: { db: Db; rooms: Rooms; advId: string },
  charId: string,
  touchedId?: string,
): void {
  const { db, rooms, advId } = ctx;
  const c = getOne(db, 'characters', toCharacter, charId, advId);
  if (!c) return;
  const edition = editionOf(ctx);
  for (const t of linkedTokens(db, advId, charId)) {
    const { hp, hpMax, hpTemp } = hpFromSheet(edition, c, t);
    const conds = JSON.stringify(c.conditions);
    const scene = getOne(db, 'scenes', toScene, t.sceneId, advId);
    const senses = sensesFromSheet(c, scene ?? undefined, t);
    const same =
      hp === t.hp &&
      hpMax === t.hpMax &&
      hpTemp === t.hpTemp &&
      SENSES.every((k) => senses[k] === t[k]) &&
      conds === JSON.stringify(t.conditions);
    if (same && t.id !== touchedId) continue;
    if (!same)
      db.prepare(
        `UPDATE tokens SET hp = ?, hp_max = ?, hp_temp = ?, conditions = ?,
         ${SENSES.map((s) => `${s} = ?`).join(', ')} WHERE id = ?`,
      ).run(hp, hpMax, hpTemp, conds, ...SENSES.map((s) => senses[s]), t.id);
    rooms.broadcastEntity(advId, 'token', getOne(db, 'tokens', toToken, t.id, advId)!);
  }
}
