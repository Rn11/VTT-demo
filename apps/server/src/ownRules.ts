import {
  OWN_RULES_KEY,
  acAfterUpdate,
  applyOwnRules,
  renamedEntry,
  renamedValues,
  type Character,
  type ClientMessage,
  type CompendiumEntry,
  type Rulebook,
} from '@vtt/shared';
import { SHEET_MAX_CHARS } from './actions';
import { bookOf, customEntries } from './compendium';
import { tx, type Db } from './db';
import { toCharacter } from './repo';

/**
 * Eigenes Material und Bögen (#253): Der Server hält die Marke der eigenen Regeln (`ownRules`, siehe
 * shared/own-rules-of.ts) aktuell und trägt neue Namen nach, wenn die SL Material umbenennt.
 */

type Row = Parameters<typeof toCharacter>[0];

/** Danach kann ein Bogen andere eigene Merkmale haben als seine Marke sagt. */
const SETTLING: ReadonlySet<ClientMessage['type']> = new Set<ClientMessage['type']>([
  'character.update',
  'sheet.undo',
  'compendium.create',
  'compendium.update',
  'compendium.delete',
]);
const CLASS_FIELDS = ['class', 'species', 'background'] as const;

/** Die Marke setzt nur der Server, auch gegen eine Eingabe der SL. */
export function withoutMarker<T extends Character['values']>(values: T): T {
  if (!Object.hasOwn(values, OWN_RULES_KEY)) return values;
  const { [OWN_RULES_KEY]: _own, ...rest } = values;
  return rest as T;
}

const sheetsOf = (db: Db, advId: string): Character[] =>
  (
    db
      .prepare("SELECT * FROM characters WHERE adventure_id = ? AND template_id = 'dnd5e'")
      .all(advId) as Row[]
  ).map(toCharacter);

/** Bogen mit frischer Marke und passender RK; null = nichts zu tun. */
function refreshed(c: Character, book: Rulebook): Character | null {
  const { values, items } = applyOwnRules(c, book);
  if (values === c.values && items === c.items) return null;
  const next = { ...c, values, items };
  return { ...next, values: { ...values, ...acAfterUpdate(c, next) } };
}

/**
 * Zu große Spalten bleiben, wie sie sind: Material darf keinen Bogen unlesbar machen. Jede für sich,
 * sonst hielte ein voller Bogen eine entzogene Regel fest.
 */
function writeSheet(db: Db, c: Character): boolean {
  const fits = (json: string) => (json.length > SHEET_MAX_CHARS ? null : json);
  const [data, items] = [fits(JSON.stringify(c.values)), fits(JSON.stringify(c.items))];
  db.prepare(
    'UPDATE characters SET data = COALESCE(?, data), items = COALESCE(?, items) WHERE id = ?',
  ).run(data, items, c.id);
  return data !== null || items !== null;
}

/** Marken eines Abenteuers (oder nur eines Bogens) angleichen; liefert die geänderten Bögen. */
export function syncOwnRules(db: Db, advId: string, only?: string): string[] {
  const book = bookOf(db, advId);
  return sheetsOf(db, advId)
    .filter((c) => only === undefined || c.id === only)
    .flatMap((c) => {
      const next = refreshed(c, book);
      return next && writeSheet(db, next) ? [c.id] : [];
    });
}

/** Beim Start: Datenbanken aus der Zeit vor den Marken nachrüsten. */
export function syncAllOwnRules(db: Db): void {
  const rows = db
    .prepare(
      `SELECT DISTINCT adventure_id AS id FROM compendium
       WHERE kind IN ('class', 'subclass', 'species', 'background')
       UNION SELECT DISTINCT adventure_id FROM characters WHERE data LIKE '%"${OWN_RULES_KEY}"%'`,
    )
    .all() as { id: string }[];
  if (rows.length) tx(db, () => rows.forEach((r) => syncOwnRules(db, String(r.id))));
}

export interface Renamed {
  sheets: string[];
  entries: string[];
}

/** Neuen Namen auf Bögen, an Unterklassen und Zaubern nachtragen; `book` kennt noch den alten. */
export function followBuildName(
  db: Db,
  advId: string,
  book: Rulebook,
  was: CompendiumEntry,
  now: Pick<CompendiumEntry, 'kind' | 'name' | 'nameEn'>,
): Renamed {
  if (was.kind !== now.kind || (was.name === now.name && was.nameEn === now.nameEn))
    return { sheets: [], entries: [] };
  const sheets = sheetsOf(db, advId).flatMap((c) => {
    const values = renamedValues(c.values, book, was, now);
    return values && writeSheet(db, { ...c, values }) ? [c.id] : [];
  });
  const write = db.prepare('UPDATE compendium SET data = ?, updated_at = ? WHERE id = ?');
  const entries = customEntries(db, advId).flatMap((e) => {
    const patch = e.id === was.id ? null : renamedEntry(e, was, now);
    if (!patch) return [];
    const { id, source: _source, ...data } = { ...e, ...patch };
    write.run(JSON.stringify(data), Date.now(), id);
    return [id];
  });
  return { sheets, entries };
}

/** Nach einer Aktion: Marken angleichen, soweit sie Klasse, Volk, Hintergrund oder Material ändert. */
export function settleOwnRules(
  db: Db,
  advId: string,
  msg: ClientMessage,
  broadcast: (characterId: string) => void,
): void {
  if (!SETTLING.has(msg.type)) return;
  if (msg.type === 'character.update' && !CLASS_FIELDS.some((k) => k in (msg.values ?? {}))) return;
  const only = msg.type === 'character.update' ? msg.id : undefined;
  syncOwnRules(db, advId, only).forEach(broadcast);
}
