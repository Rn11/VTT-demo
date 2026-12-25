import {
  ABSENT,
  findScroll,
  scrollCheck,
  PrepareError,
  canPrepare,
  isReady,
  isSpellItem,
  prepareSpells,
  LentSpellError,
  SHEET_ITEMS_MAX,
  chooseLand,
  landOpen,
  tomeOpen,
  writeTome,
  type Edition,
  type Rulebook,
  RestError,
  restSheet,
  spendHitDie,
  spendUse,
  studyAfterRest,
  UseError,
  type Character,
  type ItemUse,
  type RestKind,
  type Rng,
} from '@vtt/shared';
import type { Db } from './db';
import { throwDice, type Hand } from './handDice';
import { getOne, toCharacter, toToken, editionOf } from './repo';
import type { Viewer } from './visibility';
import { loadParty } from './party';
import { bookOf } from './compendium';
import { updateSavedItems } from './forms';
import { ActionError, SHEET_MAX_CHARS } from './actions';
import { markSlotTurn } from './slotTurn';
import { owns } from './standIn';

export interface UsesCtx {
  db: Db;
  advId: string;
  viewer: Viewer;
  broadcastCharacter: (id: string) => void;
}

/**
 * Bogen des Sprechers: Charakter (Spieler nur eigene – prüft `speakerName` vorher) oder,
 * für die Spielleitung, der mit einer Figur verknüpfte Bogen. Ohne Bogen null.
 */
function speakerSheet(ctx: UsesCtx, as: string): Character | null {
  const c = getOne(ctx.db, 'characters', toCharacter, as, ctx.advId);
  if (c) return ctx.viewer.role === 'gm' || owns(ctx.viewer, c.ownerPlayerId) ? c : null;
  if (ctx.viewer.role !== 'gm') return null;
  const tok = getOne(ctx.db, 'tokens', toToken, as, ctx.advId);
  return tok?.characterId
    ? getOne(ctx.db, 'characters', toCharacter, tok.characterId, ctx.advId)
    : null;
}

function save(ctx: UsesCtx, c: Character, items: Character['items'], values: Character['values']) {
  const itemsJson = JSON.stringify(items);
  const data = JSON.stringify(values);
  if (itemsJson.length > SHEET_MAX_CHARS || data.length > SHEET_MAX_CHARS)
    throw new ActionError('sheetTooLarge');
  ctx.db
    .prepare('UPDATE characters SET items = ?, data = ? WHERE id = ?')
    .run(itemsJson, data, c.id);
  ctx.broadcastCharacter(c.id);
}

/**
 * Verbrauch eines Wurfs abbuchen (Munition, Ladung, Anzahl, Zauberplatz). Ohne Bogen oder
 * ohne `use` passiert nichts. Fehlt der Vorrat, scheitert die Aktion (kein Wurf).
 * Gibt den Grad des gewirkten Zaubers (Platz oder Gegenstand) zurück, sonst null.
 */
export function spendForRoll(
  ctx: UsesCtx,
  as: string | null | undefined,
  use: ItemUse | undefined,
): number | null {
  return planUse(ctx, as, use)?.() ?? null;
}

/** Verbrauch nur prüfen (wirft ohne Vorrat); das Ergebnis bucht ab. */
export function planUse(
  ctx: UsesCtx,
  as: string | null | undefined,
  use: ItemUse | undefined,
): (() => number | null) | null {
  if (!as || !use) return null;
  const c = speakerSheet(ctx, as);
  if (!c) return null;
  // Nicht vorbereitete Zauber lassen sich nicht wirken (aus dem Gegenstand schon).
  const named = c.items.filter((it) => it.name === use.item);
  if (named.length > 0 && !named.some((it) => isReady(c, it)))
    throw new ActionError('spellNotPrepared');
  // Zu hoher Grad: erst die Probe (scroll.ts), dann wirkt die Rolle.
  const scroll = use.spell === undefined ? null : findScroll(c, use.item, use.spell);
  if (scroll && scrollCheck(editionOf(ctx), c, scroll)) throw new ActionError('scrollCheck');
  try {
    const spent = spendUse(c, use);
    // Werte ändern sich nur, wenn ein Zauberplatz bezahlt.
    const values = spent.values === c.values ? c.values : markSlotTurn(ctx, c, spent.values);
    return () => {
      if (spent.items !== c.items || values !== c.values) save(ctx, c, spent.items, values);
      return spent.slot ?? null;
    };
  } catch (err) {
    if (err instanceof UseError) throw new ActionError(err.code);
    throw err;
  }
}

/** Steht der Eintrag als Zauber im Bogen des Sprechers (D&D 5e)? */
export function isSheetSpell(ctx: UsesCtx, as: string, use: ItemUse): boolean {
  const c = speakerSheet(ctx, as);
  return c?.templateId === 'dnd5e' && c.items.some((it) => it.name === use.item && isSpellItem(it));
}

/** Eigener Bogen (SL alle, Spieler eigene), sonst „nicht gefunden“. */
function ownSheet(ctx: UsesCtx, id: string): Character {
  const c = getOne(ctx.db, 'characters', toCharacter, id, ctx.advId);
  if (!c || (ctx.viewer.role !== 'gm' && !owns(ctx.viewer, c.ownerPlayerId)))
    throw new ActionError('notFound', { what: 'character' });
  return c;
}

/** Rast eines Bogens (SL alle, Spieler eigene); gibt den Bogen vor der Rast zurück. */
export function restCharacter(ctx: UsesCtx, id: string, kind: RestKind): Character {
  const c = ownSheet(ctx, id);
  const edition = editionOf(ctx);
  const book = bookOf(ctx.db, ctx.advId);
  const { items, values: rested } = restSheet(edition, c, kind, book);
  // Unerkanntes im eigenen Bogen oder bei der Gruppe lässt sich bei der kurzen Rast untersuchen.
  const unknown = () =>
    c.items.some((it) => it.secret) ||
    loadParty(ctx.db, ctx.advId).items.some((it) => it.stats?.secret);
  const values = studyAfterRest(c, rested, kind === 'short' && unknown());
  save(ctx, c, items, values);
  updateSavedItems(
    ctx.db,
    c.id,
    (list) => restSheet(edition, { ...c, items: list }, kind, book).items,
  );
  return c;
}

/** Alle Spielercharaktere des Abenteuers (für die Gruppenrast), ohne die heute Abwesender. */
export function partyCharacterIds(ctx: Pick<UsesCtx, 'db' | 'advId'>): string[] {
  const rows = ctx.db
    .prepare(
      `SELECT characters.id FROM characters JOIN players ON players.id = characters.owner_player_id
       WHERE characters.adventure_id = ? AND players.absence IS NOT ? ORDER BY characters.name`,
    )
    .all(ctx.advId, ABSENT) as { id: string }[];
  return rows.map((r) => r.id);
}

export interface HitDieSpent {
  c: Character;
  roll: number;
  conMod: number;
  healed: number;
  /** Augen vom Tisch (echte Würfel). */
  own: boolean;
}

/** Trefferwürfel ausgeben: Server würfelt, heilt, bucht ab. */
export function hitDieCharacter(
  ctx: UsesCtx,
  id: string,
  die: number,
  rng: Rng,
  hand?: Hand,
): HitDieSpent {
  const c = ownSheet(ctx, id);
  let own = false;
  // Geworfen wird erst, wenn feststeht, dass der Würfel ausgegeben werden darf.
  const thrown: Rng = (sides) => {
    const roll = throwDice(hand, `1d${sides}`, rng, c.name);
    own = !!roll.hand;
    return roll.total;
  };
  try {
    const r = spendHitDie(editionOf(ctx), c, die, thrown);
    save(ctx, c, c.items, r.values);
    return { c, roll: r.roll, conMod: r.conMod, healed: r.healed, own };
  } catch (err) {
    if (err instanceof RestError) throw new ActionError(err.code);
    throw err;
  }
}

/**
 * Zauber vorbereiten (SL alle, Spieler eigene). Spieler nur beim ersten Mal oder nach langer Rast;
 * die Spielleitung darf jederzeit korrigieren. Gibt den neuen Bogen-Stand zurück.
 */
export function prepareCharacter(
  ctx: UsesCtx,
  id: string,
  spells: readonly string[],
): { c: Character; count: number } {
  const c = ownSheet(ctx, id);
  if (c.form) throw new ActionError('formActive');
  try {
    if (ctx.viewer.role !== 'gm' && !canPrepare(c)) throw new PrepareError('prepareLocked');
    const next = prepareSpells(editionOf(ctx), c, spells, bookOf(ctx.db, ctx.advId));
    save(ctx, c, next.items, next.values);
    return { c, count: next.items.filter((it) => it.prepared === true).length };
  } catch (err) {
    if (err instanceof PrepareError) throw new ActionError(err.code);
    throw err;
  }
}

/** Zirkel des Landes (SL alle, Spieler eigene): Land wählen; Spieler neu erst nach der Rast. */
export function landCharacter(ctx: UsesCtx, id: string, land: string, lang: 'de' | 'en'): void {
  changeLent(ctx, id, landOpen, (edition, c, book) => chooseLand(edition, c, land, lang, book));
}

/** Pakt des Buches: Zaubertricks und Rituale ins Buch schreiben; Spieler neu erst nach der Rast. */
export function tomeCharacter(
  ctx: UsesCtx,
  id: string,
  pick: { cantrips: readonly string[]; rituals: readonly string[] },
  lang: 'de' | 'en',
): void {
  const open = (_edition: Edition, values: Character['values']) => tomeOpen(values);
  changeLent(ctx, id, open, (edition, c, book) => writeTome(edition, c, pick, lang, book));
}

function changeLent(
  ctx: UsesCtx,
  id: string,
  open: (edition: Edition, values: Character['values']) => boolean,
  change: (edition: Edition, c: Character, book: Rulebook) => Pick<Character, 'items' | 'values'>,
): void {
  const c = ownSheet(ctx, id);
  if (c.form) throw new ActionError('formActive');
  const edition = editionOf(ctx);
  try {
    if (ctx.viewer.role !== 'gm' && !open(edition, c.values))
      throw new LentSpellError('lentLocked');
    const next = change(edition, c, bookOf(ctx.db, ctx.advId));
    if (next.items.length > SHEET_ITEMS_MAX) throw new ActionError('sheetTooLarge');
    save(ctx, c, next.items, next.values);
  } catch (err) {
    if (err instanceof LentSpellError) throw new ActionError(err.code);
    throw err;
  }
}
