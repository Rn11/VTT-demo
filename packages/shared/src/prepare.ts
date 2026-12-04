import { z } from 'zod';
import type { Character, SheetItem } from './types';
import { abilityModifier, fieldNumber } from './sheets';
import { maxSlotLevel, parseClasses } from './levelup';
import { PREPARES } from './levelup-spells';
import {
  isAlwaysPrepared,
  isPreparable,
  preparationActive,
  PREP_ACTIVE_KEY,
  PREP_KEYS,
  PREP_OPEN_KEY,
} from './prep-flags';

/**
 * Zauber vorbereiten (D&D 5e, SRD 5.1): Kleriker, Druide, Paladin, Magier wählen nach einer langen
 * Rast aus ihren Zaubern (Grad ≥ 1) bis zu Modifikator + Stufe (Paladin: halbe Stufe, mindestens 1).
 * Nur vorbereitete Zauber erscheinen als Schnellwurf und lassen sich wirken (prep-flags.ts).
 */

type Sheet = Pick<Character, 'templateId' | 'values' | 'items'>;
type Values = Character['values'];

/** Höchstzahl Namen in einer Vorbereitung. */
export const PREPARE_MAX = 200;

export const prepareMessages = [
  /** Eigener Bogen (SL: alle): vorbereitete Zauber setzen (Namen aus dem Bogen). */
  z.object({
    type: z.literal('character.prepare'),
    id: z.string().min(1).max(64),
    spells: z.array(z.string().trim().min(1).max(80)).max(PREPARE_MAX),
  }),
] as const;

export class PrepareError extends Error {
  constructor(readonly code: 'prepareTooMany' | 'prepareUnknown' | 'prepareLocked') {
    super(code);
  }
}

/** Wie viele Zauber der Bogen vorbereiten darf; null = keine vorbereitende Klasse. */
export function preparedLimit(c: Pick<Character, 'templateId' | 'values'>): number | null {
  if (c.templateId !== 'dnd5e') return null;
  const mod = (a: string) => abilityModifier(fieldNumber(c.values[a]) ?? 10);
  let total: number | null = null;
  for (const part of parseClasses(String(c.values['class'] ?? ''))) {
    const p = part.key ? PREPARES[part.key] : undefined;
    // Paladin zaubert erst ab Stufe 2.
    if (!p || !part.key || maxSlotLevel(part.key, part.level) === 0) continue;
    const level = p.half ? Math.floor(part.level / 2) : part.level;
    total = (total ?? 0) + Math.max(1, mod(p.ability) + level);
  }
  return total;
}

/** Darf ein Spieler gerade vorbereiten? (erste Vorbereitung oder nach langer Rast) */
export const canPrepare = (c: Sheet): boolean =>
  Boolean(c.values[PREP_OPEN_KEY]) || !preparationActive(c);

/**
 * Neue Vorbereitung: markiert genau die genannten Zauber und schließt das Fenster.
 * Domänen-/Eidzauber bleiben bereit und zählen nicht mit.
 */
export function prepareSpells(
  c: Sheet,
  names: readonly string[],
): { items: SheetItem[]; values: Values } {
  const limit = preparedLimit(c);
  if (limit === null) throw new PrepareError('prepareUnknown');
  const spells = c.items.filter(isPreparable);
  if (names.some((n) => !spells.some((it) => it.name === n)))
    throw new PrepareError('prepareUnknown');
  const always = new Set(spells.filter(isAlwaysPrepared).map((it) => it.name));
  const wanted = new Set(names.filter((n) => !always.has(n)));
  if (wanted.size > limit) throw new PrepareError('prepareTooMany');
  const items = c.items.map((it) =>
    isPreparable(it) ? { ...it, prepared: isAlwaysPrepared(it) || wanted.has(it.name) } : it,
  );
  const values = {
    ...Object.fromEntries(Object.entries(c.values).filter(([k]) => k !== PREP_OPEN_KEY)),
    [PREP_ACTIVE_KEY]: true,
  };
  return { items, values };
}

/** Lange Rast bzw. Aufstieg: vorbereitende Bögen dürfen neu wählen. */
export function openPreparation(
  c: Pick<Character, 'templateId' | 'values'>,
  values: Values,
): Values {
  return preparedLimit(c) === null ? values : { ...values, [PREP_OPEN_KEY]: true };
}

/** Spieler dürfen die Vorbereitungs-Merker nicht selbst setzen. */
export function withoutPrepKeys<T extends Record<string, unknown>>(values: T): T {
  return Object.fromEntries(Object.entries(values).filter(([k]) => !PREP_KEYS.includes(k))) as T;
}

/**
 * Bogen-Bearbeitung durch Spieler: Vorbereitung bleibt, wie sie war (nur `character.prepare`
 * ändert sie). Ein markierter Zauber behält Art, Grad und Markierung (kein Umgehen per
 * Grad 0); neue oder umbenannte Zauber sind unvorbereitet. „Immer vorbereitet“ setzt nur der
 * Server (Aufstieg) bzw. die SL.
 */
export function keepPrepared(old: readonly SheetItem[], next: readonly SheetItem[]): SheetItem[] {
  const used = new Set<number>();
  return next.map((it) => {
    const { prepared: _sent, alwaysPrepared: _always, ...rest } = it;
    const i = old.findIndex((o, k) => !used.has(k) && o.name === it.name && isPreparable(o));
    if (i < 0) return rest;
    used.add(i);
    const before = old[i]!;
    if (before.prepared === undefined && !isAlwaysPrepared(before)) return rest;
    const marks = isAlwaysPrepared(before)
      ? { prepared: true, alwaysPrepared: true }
      : { prepared: before.prepared };
    return { ...rest, kind: before.kind, level: before.level, ...marks };
  });
}
