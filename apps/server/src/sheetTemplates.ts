import {
  SHEET_TEMPLATES,
  SHEET_TEMPLATES_MAX,
  isTemplateId,
  layoutOfDraft,
  migrateValues,
  normalizeTemplates,
  registerTemplates,
  templatesOf,
  type Character,
  type ClientMessage,
  type SheetTemplate,
  type TemplateDraft,
  type TemplateLayout,
} from '@vtt/shared';
import { ActionError } from './actions';
import { newId, tx, type Db } from './db';
import { syncTokensFromSheet } from './hplink';
import type { PrefabData } from './prefabData';
import { getOne, parseJson, toCharacter } from './repo';
import type { Rooms } from './rooms';
import type { Viewer } from './visibility';

/*
 * Eigene Bogen-Vorlagen (shared/sheet-templates.ts). Gespeichert in `adventures.sheet_templates`;
 * gelesen wird aus der Anmeldung in shared/sheets.ts, die Start, Speichern und Einlesen füllen.
 */

export type SheetTemplateMessage = Extract<ClientMessage, { type: `sheetTemplate.${string}` }>;

interface TemplateCtx {
  db: Db;
  rooms: Rooms;
  advId: string;
  viewer: Viewer;
}

/** Beim Start: Vorlagen aller Abenteuer anmelden. */
export function registerStoredTemplates(db: Db): void {
  const rows = db
    .prepare("SELECT id, sheet_templates FROM adventures WHERE sheet_templates != '[]'")
    .all() as { id: string; sheet_templates: string }[];
  for (const r of rows)
    registerTemplates(r.id, normalizeTemplates(parseJson<unknown>(r.sheet_templates, [])));
}

/** Mitgelieferte Vorlage oder eine dieses Abenteuers? */
export const knownTemplate = (advId: string, id: string): boolean =>
  isTemplateId(id) || templatesOf(advId).some((t) => t.id === id);

function store(db: Db, advId: string, list: readonly SheetTemplate[]): void {
  db.prepare('UPDATE adventures SET sheet_templates = ? WHERE id = ?').run(
    JSON.stringify(list),
    advId,
  );
}

/** Nach dem Speichern: anmelden und an alle verteilen. */
export function publishTemplates(rooms: Rooms, advId: string, list: readonly SheetTemplate[]) {
  registerTemplates(advId, list);
  rooms.broadcastSheetTemplates(advId, list);
}

const sameLayout = (a: TemplateLayout, b: TemplateLayout): boolean =>
  JSON.stringify([a.name, a.sections]) === JSON.stringify([b.name, b.sections]);

/**
 * Vorlage aus einer Charakterdatei: gleiche Vorlage wiederverwenden, sonst anlegen (nur in der
 * Datenbank; der Aufrufer meldet `list` nach der Transaktion an).
 */
export function adoptTemplate(
  db: Db,
  advId: string,
  layout: TemplateLayout,
): { id: string; list: readonly SheetTemplate[]; added: boolean } {
  const list = templatesOf(advId);
  const same = list.find((t) => sameLayout(t, layout));
  if (same) return { id: same.id, list, added: false };
  if (list.length >= SHEET_TEMPLATES_MAX) throw new ActionError('tooManyTemplates');
  const next = [...list, { id: newId(), ...layout }];
  store(db, advId, next);
  return { id: next.at(-1)!.id, list: next, added: true };
}

/** Vorlagen eines Exports mit neuen IDs; unbekannte Verweise fallen auf „Frei“ zurück. */
export function importTemplates(list: readonly SheetTemplate[]): {
  templates: SheetTemplate[];
  templateOf: (old: string) => string;
} {
  const ids = new Map<string, string>();
  const templates = list
    // Eine Vorlage darf keine mitgelieferte verdrängen, eine ID nur einmal vorkommen.
    .filter((t, i) => !isTemplateId(t.id) && list.findIndex((x) => x.id === t.id) === i)
    .map((t) => {
      const id = newId();
      ids.set(t.id, id);
      return { ...t, id };
    });
  const templateOf = (old: string) =>
    isTemplateId(old) ? old : (ids.get(old) ?? SHEET_TEMPLATES[0]!.id);
  return { templates, templateOf };
}

interface PrefabRow {
  id: string;
  data: PrefabData;
}

/** Bausteine, in denen Bögen dieser Vorlage stecken. */
function prefabsUsing({ db, advId }: TemplateCtx, templateId: string): PrefabRow[] {
  const rows = db.prepare('SELECT id, data FROM prefabs WHERE adventure_id = ?').all(advId) as {
    id: string;
    data: string;
  }[];
  return rows.flatMap((r) => {
    const data = parseJson<PrefabData | null>(r.data, null);
    return data?.sheets?.some((c) => c.templateId === templateId) ? [{ id: r.id, data }] : [];
  });
}

function sheetsUsing({ db, advId }: TemplateCtx, templateId: string): Character[] {
  const rows = db
    .prepare('SELECT * FROM characters WHERE adventure_id = ? AND template_id = ?')
    .all(advId, templateId) as Record<string, unknown>[];
  return rows.map(toCharacter);
}

/** Werte in Bögen und Bausteinen an die geänderte Vorlage anpassen; liefert die Bögen davor. */
function migrateSheets(ctx: TemplateCtx, before: SheetTemplate, draft: TemplateDraft): Character[] {
  const { db } = ctx;
  const sheets = sheetsUsing(ctx, before.id);
  // Immer schreiben: Gespeichert ist bei berechneten Feldern oft ein älterer Stand. Ohne Formel bliebe der stehen.
  const stmt = db.prepare('UPDATE characters SET data = ? WHERE id = ?');
  for (const c of sheets) stmt.run(JSON.stringify(migrateValues(before, draft, c.values)), c.id);
  for (const { id, data } of prefabsUsing(ctx, before.id)) {
    const next = data.sheets.map((c) =>
      c.templateId === before.id ? { ...c, values: migrateValues(before, draft, c.values) } : c,
    );
    db.prepare('UPDATE prefabs SET data = ? WHERE id = ?').run(
      JSON.stringify({ ...data, sheets: next }),
      id,
    );
  }
  return sheets;
}

function save(ctx: TemplateCtx, id: string | null, draft: TemplateDraft): void {
  const { db, rooms, advId } = ctx;
  const list = templatesOf(advId);
  const layout = layoutOfDraft(draft);
  if (id === null) {
    if (list.length >= SHEET_TEMPLATES_MAX) throw new ActionError('tooManyTemplates');
    const next = [...list, { id: newId(), ...layout }];
    store(db, advId, next);
    return publishTemplates(rooms, advId, next);
  }
  const before = list.find((t) => t.id === id);
  if (!before) throw new ActionError('notFound', { what: 'sheetTemplate' });
  const next = list.map((t) => (t.id === id ? { id, ...layout } : t));
  let sheets: Character[] = [];
  tx(db, () => {
    store(db, advId, next);
    sheets = migrateSheets(ctx, before, draft);
  });
  publishTemplates(rooms, advId, next);
  for (const old of sheets) {
    // Erst jetzt gelten die neuen Formeln: Auch ohne umgezogene Werte kann sich etwas ändern.
    const c = getOne(db, 'characters', toCharacter, old.id, advId);
    if (!c || JSON.stringify(c.values) === JSON.stringify(old.values)) continue;
    rooms.broadcastEntity(advId, 'character', c);
    // Neu verknüpfte Lebenspunkte gelten sofort auch für die Figur.
    syncTokensFromSheet(ctx, old.id);
  }
}

function remove(ctx: TemplateCtx, id: string): void {
  const { db, rooms, advId } = ctx;
  const list = templatesOf(advId);
  if (!list.some((t) => t.id === id)) throw new ActionError('notFound', { what: 'sheetTemplate' });
  if (sheetsUsing(ctx, id).length > 0 || prefabsUsing(ctx, id).length > 0)
    throw new ActionError('templateInUse');
  const next = list.filter((t) => t.id !== id);
  store(db, advId, next);
  publishTemplates(rooms, advId, next);
}

export function handleSheetTemplate(ctx: TemplateCtx, msg: SheetTemplateMessage): void {
  if (ctx.viewer.role !== 'gm') throw new ActionError('forbidden');
  if (msg.type === 'sheetTemplate.save') return save(ctx, msg.id, msg.draft);
  remove(ctx, msg.id);
}
