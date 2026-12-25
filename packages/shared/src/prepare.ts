import { z } from 'zod';
import type { Character, SheetItem } from './types';
import { castKey, castMod, maxSlotLevel, parseClasses } from './levelup';
import { srdBook, type Rulebook } from './rulebook';
import { PREPARED_2024, preparedCount } from './levelup-spells';
import { rulesOf, type Edition } from './edition';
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
 * 2024 gilt die Klassentabelle, und auch der Waldläufer bereitet vor.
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
export function preparedLimit(
  edition: Edition,
  c: Pick<Character, 'templateId' | 'values'>,
  book: Rulebook = srdBook(),
): number | null {
  if (c.templateId !== 'dnd5e') return null;
  // Paladin und Waldläufer zaubern 2014 erst ab Stufe 2.
  const casters = parseClasses(String(c.values['class'] ?? ''), book).flatMap((p) => {
    const key = castKey(p);
    return key && maxSlotLevel(edition, key, p.level) > 0
      ? [{ key, level: p.level, count: preparedCount(edition, key, p.level, castMod(p, c.values)) }]
      : [];
  });
  if (casters.every((x) => x.count === null)) return null;
  // Tabelle: Auch Barde und Co. haben „vorbereitete“ Zauber, die im Bogen mitzählen.
  const table = rulesOf(edition).prepared === 'table';
  return casters.reduce(
    (sum, x) => sum + (x.count ?? (table ? (PREPARED_2024[x.key]?.[x.level - 1] ?? 0) : 0)),
    0,
  );
}

/** Darf ein Spieler gerade vorbereiten? (erste Vorbereitung oder nach langer Rast) */
export const canPrepare = (c: Sheet): boolean =>
  Boolean(c.values[PREP_OPEN_KEY]) || !preparationActive(c);

/**
 * Neue Vorbereitung: markiert genau die genannten Zauber und schließt das Fenster.
 * Domänen-/Eidzauber bleiben bereit und zählen nicht mit.
 */
export function prepareSpells(
  edition: Edition,
  c: Sheet,
  names: readonly string[],
  book: Rulebook = srdBook(),
): { items: SheetItem[]; values: Values } {
  const limit = preparedLimit(edition, c, book);
  if (limit === null) throw new PrepareError('prepareUnknown');
  const spells = c.items.filter(isPreparable);
  if (names.some((n) => !spells.some((it) => it.name === n)))
    throw new PrepareError('prepareUnknown');
  const always = new Set(spells.filter(isAlwaysPrepared).map((it) => it.name));
  const wanted = new Set(names.filter((n) => !always.has(n)));
  if (wanted.size > limit) throw new PrepareError('prepareTooMany');
  const items = c.items.map((it) =>
    isPreparable(it)
      ? {
          ...it,
          prepared: isAlwaysPrepared(it) || wanted.has(it.name),
          // Nach dem Zurückgeben zählt die neue Vorbereitung, nicht die alte.
          ...(it.lent?.had ? { lent: { ...it.lent, had: false } } : {}),
        }
      : it,
  );
  const values = {
    ...Object.fromEntries(Object.entries(c.values).filter(([k]) => k !== PREP_OPEN_KEY)),
    [PREP_ACTIVE_KEY]: true,
  };
  return { items, values };
}

/** Lange Rast bzw. Aufstieg: vorbereitende Bögen dürfen neu wählen. */
export function openPreparation(
  edition: Edition,
  c: Pick<Character, 'templateId' | 'values'>,
  values: Values,
  book: Rulebook = srdBook(),
): Values {
  return preparedLimit(edition, c, book) === null ? values : { ...values, [PREP_OPEN_KEY]: true };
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
    const { prepared: _sent, alwaysPrepared: _always, lent: _lent, ...plain } = it;
    const find = (fits: (o: SheetItem) => boolean) =>
      old.findIndex((o, k) => !used.has(k) && o.name === it.name && fits(o));
    const same = find((o) => o.kind === it.kind && o.level === it.level);
    const i = same >= 0 ? same : find(isPreparable);
    if (i < 0) return plain;
    used.add(i);
    const before = old[i]!;
    // Geliehene Zauber (Zirkel, Buch) kennzeichnet nur der Server.
    const rest = before.lent ? { ...plain, lent: before.lent } : plain;
    if (before.prepared === undefined && !isAlwaysPrepared(before)) return rest;
    const marks = isAlwaysPrepared(before)
      ? { prepared: true, alwaysPrepared: true }
      : { prepared: before.prepared };
    return { ...rest, kind: before.kind, level: before.level, ...marks };
  });
}
