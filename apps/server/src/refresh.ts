import {
  BUILTIN_ENTRIES,
  SHEET_ITEMS_MAX,
  fold,
  guessBase,
  localizeEntry,
  refreshSheet,
  sheetLikeness,
  type Character,
  type CompendiumEntry,
  monsterXp,
  type RefreshPreview,
  type RefreshResult,
  type SheetOrigin,
  type SheetParts,
  isSpiritForm,
} from '@vtt/shared';
import { tx, type Db } from './db';
import type { Rooms } from './rooms';
import { ActionError, SHEET_MAX_CHARS } from './actions';
import { customEntries, findEntry, spawnSheet, spellCatalog } from './compendium';
import { syncTokensFromSheet } from './hplink';
import { getOne, parseJson, toCharacter } from './repo';

/**
 * Gesetzte Monster auffrischen: Der Bogen merkt sich in `characters.origin` Eintrag und Stand beim
 * Setzen; daraus ergibt sich, was seither von Hand geändert wurde (Regeln: shared/refresh.ts).
 * Ältere Bögen ohne Vermerk finden ihren Eintrag über Name und Werte. Nur für die Spielleitung.
 */

export interface RefreshCtx {
  db: Db;
  rooms: Rooms;
  advId: string;
}

export type RefreshScope = { sceneId?: string; characterId?: string };

type Lang = 'de' | 'en';
type Sheet = SheetParts & { template: string };

/** So viele Bögen auf einmal; der Rest folgt im nächsten Durchgang. */
export const REFRESH_MAX = 1000;

/** So viel eines Eintrags muss ein alter Bogen noch tragen, damit er als dessen Monster gilt. */
const LIKENESS_MIN = 0.5;

/** Namen der eingebauten Monster (de, en, frühere) → Einträge; beim ersten Gebrauch gebaut. */
let builtinNames: ReadonlyMap<string, readonly CompendiumEntry[]> | undefined;
const namesOf = (e: CompendiumEntry): string[] => [
  ...new Set([e.name, e.nameEn, ...(e.aliases ?? [])].filter(Boolean).map(fold)),
];
function builtinByName(): ReadonlyMap<string, readonly CompendiumEntry[]> {
  if (builtinNames) return builtinNames;
  const map = new Map<string, CompendiumEntry[]>();
  for (const e of BUILTIN_ENTRIES)
    if (e.kind === 'monster') for (const n of namesOf(e)) map.set(n, [...(map.get(n) ?? []), e]);
  builtinNames = map;
  return map;
}

/** „Goblin 3“ → „goblin 3“ und „goblin“. */
const nameKeys = (name: string): string[] => [
  ...new Set([fold(name), fold(name.replace(/\s+\d+$/, ''))]),
];

/** Einträge des Abenteuers als fertige Bögen; je Eintrag und Sprache nur einmal gerechnet. */
function catalogOf(db: Db, advId: string) {
  const own = customEntries(db, advId).filter((e) => e.kind === 'monster');
  const spells = spellCatalog(db, advId);
  const sheets = new Map<string, Sheet | null>();
  const render = (e: CompendiumEntry, lang: Lang): Sheet | null => {
    const key = `${lang}|${e.id}`;
    const known = sheets.get(key);
    if (known !== undefined) return known;
    const made = spawnSheet(localizeEntry(e, lang), lang, spells);
    sheets.set(key, made);
    return made;
  };
  /** Eintrag eines Bogens ohne Vermerk: gleicher Name und überwiegend gleiche Werte. */
  const guess = (c: Character): SheetOrigin | null => {
    const keys = nameKeys(c.name);
    const found = [
      ...own.filter((e) => namesOf(e).some((n) => keys.includes(n))),
      ...keys.flatMap((k) => builtinByName().get(k) ?? []),
    ].flatMap((e) =>
      (['de', 'en'] as const).flatMap((lang) => {
        const fresh = render(e, lang);
        return fresh?.template === c.templateId
          ? [{ entryId: e.id, lang, fresh, like: sheetLikeness(c, fresh) }]
          : [];
      }),
    );
    // Bei Gleichstand gilt der erste: eigene Einträge vor eingebauten.
    const best = found.reduce<(typeof found)[number] | null>(
      (a, b) => (a && a.like >= b.like ? a : b),
      null,
    );
    if (!best || best.like < LIKENESS_MIN) return null;
    return {
      entryId: best.entryId,
      lang: best.lang,
      base: guessBase(c, best.fresh),
      guessed: true,
    };
  };
  return { render, guess };
}

type Row = Record<string, unknown>;

/** Bögen der SL im gewählten Bereich, ohne fremde Gestalt (deren Werte sind geliehen). */
function sheetRows({ db, advId }: RefreshCtx, scope: RefreshScope): Row[] {
  const where = `adventure_id = ? AND owner_player_id IS NULL AND form IS NULL`;
  if (scope.characterId)
    return db
      .prepare(`SELECT * FROM characters WHERE ${where} AND id = ?`)
      .all(advId, scope.characterId) as Row[];
  if (scope.sceneId)
    return db
      .prepare(
        `SELECT * FROM characters WHERE ${where}
         AND id IN (SELECT character_id FROM tokens WHERE adventure_id = ? AND scene_id = ?)
         ORDER BY name`,
      )
      .all(advId, advId, scope.sceneId) as Row[];
  return db.prepare(`SELECT * FROM characters WHERE ${where} ORDER BY name`).all(advId) as Row[];
}

interface Planned {
  sheet: Character;
  entry: string;
  origin: SheetOrigin;
  guessed: boolean;
  result: RefreshResult;
}

/** `unknown` sammelt Monsterbögen ohne Eintrag, damit die SL erfährt, dass sie außen vor bleiben. */
function plan(ctx: RefreshCtx, rows: readonly Row[], unknown: string[] = []): Planned[] {
  const { render, guess } = catalogOf(ctx.db, ctx.advId);
  return rows.flatMap((row) => {
    const c = toCharacter(row);
    const noted = parseJson<SheetOrigin | null>(row.origin, null);
    // Wesen je Zaubergrad: Werte vom Wirken, ein gleichnamiges Tier im Kompendium ist etwas anderes.
    if (noted && isSpiritForm(noted.entryId)) return [];
    const notedEntry = noted && findEntry(ctx.db, ctx.advId, noted.entryId);
    // Eintrag gelöscht oder in einem anderen Abenteuer geblieben: am Namen suchen, Stand behalten.
    const from = notedEntry ? noted : guess(c);
    const entry = from && (notedEntry ?? findEntry(ctx.db, ctx.advId, from.entryId));
    const fresh = entry && render(entry, from.lang);
    if (!from || !fresh || fresh.template !== c.templateId) {
      if (monsterXp(c) !== null) unknown.push(c.name);
      return [];
    }
    const { base, guessed = false } = noted ?? from;
    const parts: SheetParts = {
      values: fresh.values,
      items: fresh.items,
      quickRolls: fresh.quickRolls,
    };
    const result = refreshSheet(c, base, parts, guessed);
    if (!result.changes.length) return [];
    return [
      {
        sheet: c,
        entry: from.lang === 'en' && entry.nameEn ? entry.nameEn : entry.name,
        origin: { entryId: entry.id, lang: from.lang, base: parts },
        guessed,
        result,
      },
    ];
  });
}

/** Was sich an welchem Bogen ändern würde; ändert nichts. */
export function previewRefresh(ctx: RefreshCtx, scope: RefreshScope): RefreshPreview {
  const unknown: string[] = [];
  const sheets = plan(ctx, sheetRows(ctx, scope), unknown).map(
    ({ sheet, entry, guessed, result }) => ({
      id: sheet.id,
      name: sheet.name,
      entry,
      ...(guessed ? { guessed } : {}),
      changes: result.changes,
      kept: result.kept,
    }),
  );
  return { sheets, unknown };
}

/** Gewählte Bögen auffrischen; liefert, wie viele sich geändert haben. */
export function applyRefresh(ctx: RefreshCtx, ids: readonly string[]): number {
  const wanted = new Set(ids);
  const rows = sheetRows(ctx, {}).filter((r) => wanted.has(String(r.id)));
  const updates = plan(ctx, rows).map(({ sheet, origin, result: { next } }) => {
    if (next.items.length > SHEET_ITEMS_MAX) throw new ActionError('tooManyItems');
    const json = [next.values, next.items, next.quickRolls].map((x) => JSON.stringify(x));
    if (json.some((x) => x.length > SHEET_MAX_CHARS)) throw new ActionError('sheetTooLarge');
    return { id: sheet.id, json, origin: JSON.stringify(origin) };
  });
  const write = ctx.db.prepare(
    'UPDATE characters SET data = ?, items = ?, quick_rolls = ?, origin = ? WHERE id = ?',
  );
  tx(ctx.db, () => {
    for (const u of updates) write.run(u.json[0]!, u.json[1]!, u.json[2]!, u.origin, u.id);
  });
  for (const { id } of updates) {
    ctx.rooms.broadcastEntity(
      ctx.advId,
      'character',
      getOne(ctx.db, 'characters', toCharacter, id, ctx.advId)!,
    );
    syncTokensFromSheet(ctx, id);
  }
  return updates.length;
}

/**
 * Vor dem Bearbeiten oder Ersetzen eigener Einträge: Ältere Bögen ohne Vermerk merken sich noch den alten
 * Stand. Danach wäre nicht mehr zu erkennen, was von Hand und was am Eintrag geändert wurde.
 */
export function noteOrigins(db: Db, advId: string, entryIds: readonly string[]): void {
  const rows = db
    .prepare(
      'SELECT * FROM characters WHERE adventure_id = ? AND owner_player_id IS NULL AND form IS NULL AND origin IS NULL',
    )
    .all(advId) as Row[];
  if (!rows.length) return;
  const { guess } = catalogOf(db, advId);
  const write = db.prepare('UPDATE characters SET origin = ? WHERE id = ?');
  for (const c of rows.map(toCharacter)) {
    const origin = guess(c);
    if (origin && entryIds.includes(origin.entryId)) write.run(JSON.stringify(origin), c.id);
  }
}
