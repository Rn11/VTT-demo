import {
  CALENDAR_EVENT_TEXT_MAX,
  HOUSE_RULE_BODY_MAX,
  JOURNAL_BODY_MAX,
  LORE_GM_AUTHOR,
  LORE_GM_TEXT_MAX,
  LORE_LINE_MAX,
  LORE_REMARK_MAX,
  PLAYER_NOTE_BODY_MAX,
  PIN_TEXT_MAX,
  QUEST_TEXT_MAX,
  isRefName,
  refKey,
  renameRefs,
  type ClientMessage,
  type LoreEntry,
  type Pin,
} from '@vtt/shared';
import type { Db } from './db';
import {
  getAdventure,
  getOne,
  toHandout,
  toHouseRule,
  toJournal,
  toLore,
  toNote,
  toPlayerNote,
  toScene,
} from './repo';
import { rewriteHistoryPins } from './history';
import { isPublicKey, loadRefSource, type RefSource } from './refs';
import type { Rooms } from './rooms';
import type { Viewer } from './visibility';

/**
 * Umbenennen zieht `[[Name]]` nach: in Handouts, Notizen, Kartennotizen, Kalender, Aufgaben,
 * Personen und Orten, Hausregeln und Tagebuch. Der Chat bleibt, wie er gesprochen wurde.
 *
 * Neue Namen verborgener Ziele dürfen dabei nicht zu Spielern gelangen: In Texten, die sie lesen
 * können, bleibt der alte Name als Beschriftung stehen (den neuen dahinter entfernt refs.ts); das
 * wörtlich geteilte Tagebuch folgt nur Zielen, die alle sehen.
 */

interface RenameCtx {
  db: Db;
  rooms: Rooms;
  advId: string;
  viewer: Viewer;
}

/** `longText` im Protokoll (Handout, Notiz). */
const LONG_TEXT_MAX = 20_000;

/** Kann diese Aktion ein Ziel umbenennen? */
function mayRename(msg: ClientMessage): boolean {
  switch (msg.type) {
    case 'scene.update':
    case 'character.update':
    case 'table.update':
    case 'lore.update':
      return msg.name !== undefined;
    case 'handout.update':
    case 'note.update':
    case 'journal.update':
    case 'quest.set':
    case 'houseRule.update':
      return msg.title !== undefined;
    case 'pin.save':
      return Boolean(msg.pin.id);
    // Rückgängig nimmt auch den Namen einer Szene oder Kartennotiz zurück.
    case 'compendium.update':
    case 'history.undo':
    case 'history.redo':
    case 'sheet.undo':
      return true;
    default:
      return false;
  }
}

interface Target {
  /** Ein Kompendium-Eintrag hat zwei Namen (de/en), also zwei Ziele mit gleichem `owner`. */
  owner: string;
  id: string;
  name: string;
  /** Sehen es alle Spieler, egal wo sie sind? */
  open: boolean;
}

function targetsOf(s: RefSource): Target[] {
  const target = (kind: string, id: string, name: string, open: boolean): Target => ({
    owner: id,
    id: `${kind}:${id}`,
    name,
    open,
  });
  return [
    ...s.scenes.map((x) => target('scene', x.id, x.name, false)),
    ...s.scenes.flatMap((x) => x.pins.map((p) => target('pin', p.id, p.title, false))),
    ...s.characters.map((x) => target('character', x.id, x.name, x.ownerPlayerId !== null)),
    ...s.handouts.map((x) => target('handout', x.id, x.title, x.visibility === 'all')),
    ...s.notes.map((x) => target('note', x.id, x.title, false)),
    ...s.journal.map((x) => target('journal', x.id, x.title, true)),
    ...s.rollTables.map((x) => target('table', x.id, x.name, false)),
    ...s.lore.map((x) => target('lore', x.id, x.name, x.shown)),
    ...s.houseRules.map((x) => target('houseRule', x.id, x.title, x.shown)),
    ...s.quests.map((x) => target('quest', x.id, x.title, x.shown)),
    ...s.compendium.flatMap((x) => [
      target('compendium-de', x.id, x.name, x.kind !== 'monster'),
      target('compendium-en', x.id, x.nameEn, x.kind !== 'monster'),
    ]),
  ].filter((x) => x.name.trim() !== '');
}

interface Rename {
  from: string;
  to: string;
  open: boolean;
  /** In Texten der SL bzw. im Tagebuch nachziehen? */
  texts: boolean;
  journal: boolean;
}

function renamesBetween(before: readonly Target[], after: readonly Target[]): Rename[] {
  const old = new Map(before.map((x) => [x.id, x]));
  return after.flatMap((now): Rename[] => {
    const was = old.get(now.id);
    if (!was || refKey(was.name) === refKey(now.name) || !isRefName(now.name)) return [];
    const open = was.open && now.open;
    // Trägt noch etwas den alten Namen oder schon etwas den neuen, wäre das Ziel nicht eindeutig.
    // Beim Tagebuch zählt nur Offenes: Sein Ausbleiben verriete sonst verborgene Namen.
    const [from, to] = [refKey(was.name), refKey(now.name)];
    const rivals = after.filter((x) => {
      const key = refKey(x.name);
      return x.id !== now.id && (key === from || (key === to && x.owner !== now.owner));
    });
    // Spieler lasen hier einen Zauber oder eine Regel: Verschwände der Verweis, verriete das den
    // verborgenen Namensvetter.
    const texts = rivals.length === 0 && (open || !isPublicKey(from));
    const journal = open && !rivals.some((x) => x.open);
    return texts || journal ? [{ from: was.name, to: now.name.trim(), open, texts, journal }] : [];
  });
}

/** Neuer Text; würde er zu lang, bleibt der alte (sonst ließe er sich nicht mehr speichern). */
function replaced(text: string, r: Rename, keepShown: boolean, max: number): string {
  const next = renameRefs(text, r.from, r.to, keepShown);
  return next.length > max ? text : next;
}

function idsWithRefs(
  ctx: RenameCtx,
  table: 'handouts' | 'notes' | 'journal' | 'player_notes' | 'house_rules',
): string[] {
  const sql = `SELECT id FROM ${table} WHERE adventure_id = ? AND body LIKE '%[[%'`;
  return (ctx.db.prepare(sql).all(ctx.advId) as { id: string }[]).map((r) => String(r.id));
}

function renameInJournal(ctx: RenameCtx, r: Rename): void {
  for (const id of idsWithRefs(ctx, 'journal')) {
    const entry = getOne(ctx.db, 'journal', toJournal, id, ctx.advId)!;
    const body = replaced(entry.body, r, false, JOURNAL_BODY_MAX);
    if (body === entry.body) continue;
    ctx.db.prepare('UPDATE journal SET body = ? WHERE id = ?').run(body, id);
    ctx.rooms.broadcastEntity(ctx.advId, 'journal', { ...entry, body });
  }
}

/** Eigene Notizen der Spieler folgen wie das Tagebuch nur Zielen, die alle sehen. */
function renameInPlayerNotes(ctx: RenameCtx, r: Rename): void {
  for (const id of idsWithRefs(ctx, 'player_notes')) {
    const note = getOne(ctx.db, 'player_notes', toPlayerNote, id, ctx.advId)!;
    const body = replaced(note.body, r, false, PLAYER_NOTE_BODY_MAX);
    if (body === note.body) continue;
    ctx.db.prepare('UPDATE player_notes SET body = ? WHERE id = ?').run(body, id);
    ctx.rooms.broadcastEntity(ctx.advId, 'playerNote', { ...note, body });
  }
}

function renameInNotes(ctx: RenameCtx, r: Rename): void {
  for (const id of idsWithRefs(ctx, 'notes')) {
    const note = getOne(ctx.db, 'notes', toNote, id, ctx.advId)!;
    const body = replaced(note.body, r, false, LONG_TEXT_MAX);
    if (body === note.body) continue;
    ctx.db.prepare('UPDATE notes SET body = ? WHERE id = ?').run(body, id);
    ctx.rooms.sendGm(ctx.advId, { type: 'upsert', kind: 'note', item: { ...note, body } });
  }
}

function renameInHandouts(ctx: RenameCtx, r: Rename): void {
  for (const id of idsWithRefs(ctx, 'handouts')) {
    const handout = getOne(ctx.db, 'handouts', toHandout, id, ctx.advId)!;
    const body = replaced(handout.body, r, !r.open, LONG_TEXT_MAX);
    if (body === handout.body) continue;
    ctx.db.prepare('UPDATE handouts SET body = ? WHERE id = ?').run(body, id);
    ctx.rooms.sendGm(ctx.advId, { type: 'upsert', kind: 'handout', item: { ...handout, body } });
  }
}

function renameInHouseRules(ctx: RenameCtx, r: Rename): void {
  for (const id of idsWithRefs(ctx, 'house_rules')) {
    const rule = getOne(ctx.db, 'house_rules', toHouseRule, id, ctx.advId)!;
    const body = replaced(rule.body, r, !r.open, HOUSE_RULE_BODY_MAX);
    if (body === rule.body) continue;
    ctx.db.prepare('UPDATE house_rules SET body = ? WHERE id = ?').run(body, id);
    ctx.rooms.sendGm(ctx.advId, { type: 'upsert', kind: 'houseRule', item: { ...rule, body } });
  }
}

function renameInPins(ctx: RenameCtx, r: Rename): void {
  const change = (list: readonly Pin[]): Pin[] =>
    list.map((p) => ({ ...p, text: replaced(p.text, r, !r.open, PIN_TEXT_MAX) }));
  // Auch gemerkte Stände, sonst brächte Rückgängig den alten Namen zurück.
  rewriteHistoryPins(ctx.advId, change);
  const rows = ctx.db
    .prepare("SELECT id FROM scenes WHERE adventure_id = ? AND pins LIKE '%[[%'")
    .all(ctx.advId) as { id: string }[];
  for (const row of rows) {
    const scene = getOne(ctx.db, 'scenes', toScene, String(row.id), ctx.advId)!;
    const pins = change(scene.pins);
    if (pins.every((p, i) => p.text === scene.pins[i]!.text)) continue;
    ctx.db.prepare('UPDATE scenes SET pins = ? WHERE id = ?').run(JSON.stringify(pins), scene.id);
    ctx.rooms.sendGm(ctx.advId, { type: 'upsert', kind: 'scene', item: { ...scene, pins } });
  }
}

/** Personen und Orte: `change` liefert die neue Fassung; Spieler zieht `refreshTexts` nach. */
function renameInLore(ctx: RenameCtx, change: (e: LoreEntry) => LoreEntry): void {
  const rows = ctx.db.prepare('SELECT * FROM lore WHERE adventure_id = ?').all(ctx.advId);
  for (const old of (rows as Record<string, unknown>[]).map(toLore)) {
    const item = change(old);
    if (JSON.stringify(item) === JSON.stringify(old)) continue;
    ctx.db
      .prepare('UPDATE lore SET line = ?, gm_text = ?, remarks = ? WHERE id = ?')
      .run(item.line, item.gmText, JSON.stringify(item.remarks), item.id);
    ctx.rooms.sendGm(ctx.advId, { type: 'upsert', kind: 'lore', item });
  }
}

const loreRemarks = (e: LoreEntry, r: Rename, byGm: boolean): LoreEntry['remarks'] =>
  e.remarks.map((x) =>
    (x.authorId === LORE_GM_AUTHOR) === byGm
      ? { ...x, text: replaced(x.text, r, byGm && !r.open, LORE_REMARK_MAX) }
      : x,
  );

/** Texte, die am Abenteuer selbst hängen: Aufgaben und Kalender. */
function renameInAdventure(ctx: RenameCtx, r: Rename): void {
  const adv = getAdventure(ctx.db, ctx.advId);
  if (!adv) return;
  const quests = adv.quests.map((q) => ({
    ...q,
    text: replaced(q.text, r, !r.open, QUEST_TEXT_MAX),
  }));
  if (quests.some((q, i) => q.text !== adv.quests[i]!.text)) {
    ctx.db
      .prepare('UPDATE adventures SET quests = ? WHERE id = ?')
      .run(JSON.stringify(quests), ctx.advId);
    ctx.rooms.sendGm(ctx.advId, { type: 'quests', state: quests });
  }
  const events = adv.calendar.events.map((e) => ({
    ...e,
    text: replaced(e.text, r, !r.open, CALENDAR_EVENT_TEXT_MAX),
  }));
  if (events.some((e, i) => e.text !== adv.calendar.events[i]!.text)) {
    const calendar = { ...adv.calendar, events };
    ctx.db
      .prepare('UPDATE adventures SET calendar = ? WHERE id = ?')
      .run(JSON.stringify(calendar), ctx.advId);
    ctx.rooms.sendGm(ctx.advId, { type: 'calendar', state: calendar });
  }
}

/** Aktion ausführen und danach Verweise auf umbenannte Ziele nachziehen. */
export function followRenames(ctx: RenameCtx, msg: ClientMessage, run: () => void): void {
  if (!mayRename(msg)) return run();
  const before = targetsOf(loadRefSource(ctx.db, ctx.advId));
  run();
  const renames = renamesBetween(before, targetsOf(loadRefSource(ctx.db, ctx.advId)));
  if (renames.length === 0) return;
  // Spieler ändern Texte der SL nicht: Sonst träfen sie fremde Verweise und könnten am Ausbleiben
  // ablesen, ob etwas Verborgenes so heißt.
  const texts = ctx.viewer.role === 'gm';
  for (const r of renames) {
    if (r.journal) {
      renameInJournal(ctx, r);
      renameInPlayerNotes(ctx, r);
      renameInLore(ctx, (e) => ({ ...e, remarks: loreRemarks(e, r, false) }));
    }
    if (!r.texts || !texts) continue;
    renameInNotes(ctx, r);
    renameInHandouts(ctx, r);
    renameInHouseRules(ctx, r);
    renameInPins(ctx, r);
    renameInAdventure(ctx, r);
    renameInLore(ctx, (e) => ({
      ...e,
      line: replaced(e.line, r, !r.open, LORE_LINE_MAX),
      gmText: replaced(e.gmText, r, false, LORE_GM_TEXT_MAX),
      remarks: loreRemarks(e, r, true),
    }));
  }
  ctx.rooms.refreshTexts(ctx.advId);
}
