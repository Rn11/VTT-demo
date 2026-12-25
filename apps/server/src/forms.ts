import {
  SENSES,
  inEdition,
  FORM_TEMPLATE,
  POLYMORPH_SECONDS,
  endForm,
  endsWithTempHp,
  fieldNumber,
  keepsOwnHp,
  rulesOf,
  entryPortrait,
  isPolymorph,
  localizeEntry,
  mayTakeForm,
  polymorphSpell,
  raging,
  takeForm,
  wildShapeItem,
  wildShapeSeconds,
  type Character,
  type CharacterForm,
  type ClientMessage,
  type CompendiumEntry,
  type SavedSheet,
  type Sense,
  type SheetItem,
  type Token,
  type Edition,
} from '@vtt/shared';
import { ActionError, SHEET_MAX_CHARS } from './actions';
import { publicAsset } from './assets';
import { findEntry, validImageOf } from './compendium';
import type { ConditionCtx } from './conditions';
import { dataDirOf, tx, type Db } from './db';
import { concentrationKeyOf, endConcentration, holdConcentration } from './concentration';
import { hpFromSheet, linkedTokens, syncTokensFromSheet } from './hplink';
import { getOne, parseJson, toCharacter, toToken, editionOf } from './repo';
import { ensurePortrait } from './samples';
import type { Viewer } from './visibility';
import { owns } from './standIn';

/**
 * Gestalt wechseln (shared/forms.ts) auf dem Server. `characters.form` hält die Gestalt samt
 * gemerktem eigenem Bogen (nie an Clients), `tokens.own_look` je Figur Bild, Größe und Sinne.
 */

export type FormMessage = Extract<ClientMessage, { type: `form.${string}` }>;

export interface FormCtx extends ConditionCtx {
  viewer: Viewer;
  /** Tiergestalt: Aktion und Nutzung verbuchen (nach allen Prüfungen). */
  spend: (characterId: string, item: string | null) => void;
}

interface StoredForm extends Omit<CharacterForm, 'hp' | 'hpMax' | 'ownHp' | 'foreign'> {
  size: number;
  /** Bild der Gestalt; null = noch keins. */
  assetId: string | null;
  saved: SavedSheet;
  /** Verwandlung: Bogen- bzw. Figuren-ID, deren Konzentration sie hält. */
  caster?: string;
  /** Endet, sobald keine temporären TP mehr da sind. */
  untilBare?: boolean;
}

/** Aussehen einer Figur vor dem Verwandeln. */
interface OwnLook extends Pick<Token, Sense | 'size' | 'hp' | 'hpMax'> {
  /** Getragene Gestalt: Rückgängig (history.ts) erkennt daran einen Wechsel. */
  entryId: string;
  assetId: string | null;
  /** Trug das Porträt ihres Charakters (zurück kommt dann das heutige). */
  portrait: boolean;
}

const storedForm = (db: Db, charId: string): StoredForm | null => {
  const r = db.prepare('SELECT form FROM characters WHERE id = ?').get(charId) as
    { form: string | null } | undefined;
  return parseJson<StoredForm | null>(r?.form, null);
};

const ownLook = (db: Db, tokenId: string): OwnLook | null => {
  const r = db.prepare('SELECT own_look FROM tokens WHERE id = ?').get(tokenId) as
    { own_look: string | null } | undefined;
  return parseJson<OwnLook | null>(r?.own_look, null);
};

const imageExists = (db: Db, id: string): boolean =>
  db.prepare('SELECT 1 FROM assets WHERE id = ?').get(id) !== undefined;

/** Eigenes Bild einer Figur: heutiges Porträt, sonst das alte Bild, sofern es noch da ist. */
function ownImage(db: Db, look: OwnLook, portrait: string | null): string | null {
  if (look.portrait) return portrait;
  return look.assetId && imageExists(db, look.assetId) ? look.assetId : portrait;
}

/** Figur zeigt die laufende Gestalt ihres Bogens (auch frisch gesetzte oder neu verknüpfte). */
export function dressToken(db: Db, t: Token): void {
  if (!t.characterId || ownLook(db, t.id)) return;
  const form = storedForm(db, t.characterId);
  if (!form) return;
  const { portrait } = db
    .prepare('SELECT portrait FROM characters WHERE id = ?')
    .get(t.characterId) as { portrait: string | null };
  const worn = t.assetId !== null && t.assetId === portrait;
  const look: OwnLook = {
    entryId: form.entryId,
    assetId: worn ? null : t.assetId,
    portrait: worn,
    size: t.size,
    hp: t.hp,
    hpMax: t.hpMax,
    ...(Object.fromEntries(SENSES.map((s) => [s, t[s]])) as Record<Sense, number>),
  };
  db.prepare('UPDATE tokens SET own_look = ?, asset_id = ?, size = ? WHERE id = ?').run(
    JSON.stringify(look),
    form.assetId,
    form.size,
    t.id,
  );
}

/** Figur bekommt ihr eigenes Aussehen zurück (TP und Sinne überschreibt danach der Bogen). */
export function undressToken(db: Db, tokenId: string, portrait: string | null): void {
  const look = ownLook(db, tokenId);
  if (!look) return;
  const senses = SENSES.map((s) => `${s} = ?`).join(', ');
  db.prepare(
    `UPDATE tokens SET own_look = NULL, asset_id = ?, size = ?, hp = ?, hp_max = ?, ${senses} WHERE id = ?`,
  ).run(
    ownImage(db, look, portrait),
    look.size,
    look.hp,
    look.hpMax,
    ...SENSES.map((s) => look[s]),
    tokenId,
  );
}

/**
 * Figur aus dem Verlauf zurückgeholt (history.ts): Die Gestalt kann seither begonnen, geendet oder
 * ihr Bild erst bekommen haben. Aussehen und TP an den heutigen Bogen angleichen.
 */
export function matchForm(db: Db, advId: string, t: Token): void {
  const c = t.characterId ? getOne(db, 'characters', toCharacter, t.characterId, advId) : null;
  const form = c?.form ? storedForm(db, c.id) : null;
  const look = ownLook(db, t.id);
  if (!form && !look) return;
  if (look?.entryId !== form?.entryId) {
    undressToken(db, t.id, c?.portrait ?? null);
    const own = getOne(db, 'tokens', toToken, t.id, advId);
    if (own) dressToken(db, own);
  } else if (form && t.assetId === null)
    db.prepare('UPDATE tokens SET asset_id = ? WHERE id = ?').run(form.assetId, t.id);
  const now = getOne(db, 'tokens', toToken, t.id, advId);
  if (!c || !now) return;
  const { hp, hpMax, hpTemp } = hpFromSheet(editionOf({ db, advId }), c, now);
  db.prepare('UPDATE tokens SET hp = ?, hp_max = ?, hp_temp = ? WHERE id = ?').run(
    hp,
    hpMax,
    hpTemp,
    t.id,
  );
}

function writeSheet(
  db: Db,
  charId: string,
  s: Pick<Character, 'values' | 'quickRolls' | 'items'>,
  form: StoredForm | null,
): void {
  const data = JSON.stringify(s.values);
  if (data.length > SHEET_MAX_CHARS) throw new ActionError('sheetTooLarge');
  db.prepare(
    'UPDATE characters SET data = ?, quick_rolls = ?, items = ?, form = ? WHERE id = ?',
  ).run(
    data,
    JSON.stringify(s.quickRolls),
    JSON.stringify(s.items),
    form && JSON.stringify(form),
    charId,
  );
}

function announce(
  ctx: ConditionCtx,
  c: Character,
  key: 'logFormTaken' | 'logFormEnded',
  form: string,
) {
  ctx.rooms.broadcastEntity(
    ctx.advId,
    'character',
    getOne(ctx.db, 'characters', toCharacter, c.id, ctx.advId)!,
  );
  // Ohne TP und Sinne im Bogen gleicht der Abgleich nichts ab: jede Figur sicher verteilen.
  syncTokensFromSheet(ctx, c.id);
  for (const t of linkedTokens(ctx.db, ctx.advId, c.id))
    ctx.rooms.broadcastEntity(ctx.advId, 'token', t);
  ctx.post({
    kind: 'system',
    text:
      key === 'logFormTaken'
        ? `${c.name} nimmt eine andere Gestalt an: ${form}.`
        : `${c.name} hat wieder die eigene Gestalt.`,
    i18n: { key, params: { name: c.name, form } },
    roll: null,
    // NSC-Bögen kennen Spieler nicht.
    hidden: c.ownerPlayerId === null,
    about: c.id,
    who: { name: c.id },
    characterName: null,
    target: null,
  });
}

/** Gemaltes Bild der Monsterart nachreichen (wird beim ersten Mal erst erzeugt). */
async function paintForm(ctx: FormCtx, charId: string, entry: CompendiumEntry): Promise<void> {
  const { db, rooms, advId } = ctx;
  const kind = entryPortrait(entry);
  if (!kind) return;
  const { row, created } = await ensurePortrait(db, dataDirOf(db), advId, kind);
  if (created) rooms.broadcastCreated(advId, 'asset', publicAsset(row));
  const form = storedForm(db, charId);
  // Inzwischen zurückverwandelt oder andere Gestalt.
  if (form?.entryId !== entry.id || form.assetId) return;
  db.prepare('UPDATE characters SET form = ? WHERE id = ?').run(
    JSON.stringify({ ...form, assetId: row.id }),
    charId,
  );
  db.prepare(
    'UPDATE tokens SET asset_id = ? WHERE character_id = ? AND own_look IS NOT NULL AND asset_id IS NULL',
  ).run(row.id, charId);
  for (const t of linkedTokens(db, advId, charId)) rooms.broadcastEntity(advId, 'token', t);
}

const SPELL_NAME = { de: 'Verwandlung', en: 'Polymorph' } as const;

/** Wer hält die Verwandlung? Spieler wirken selbst, die SL wählt (null = niemand, ohne Dauer). */
function formCaster(
  ctx: FormCtx,
  c: Character,
  picked: string | undefined,
): { id: string; spell: string | undefined } | null {
  const id = ctx.viewer.role === 'gm' ? picked : c.id;
  if (!id) return null;
  const sheet = getOne(ctx.db, 'characters', toCharacter, id, ctx.advId);
  if (!sheet && !getOne(ctx.db, 'tokens', toToken, id, ctx.advId))
    throw new ActionError('notFound', { what: 'character' });
  if (raging(sheet)) throw new ActionError('rageSpell', { name: sheet!.name });
  return { id, spell: sheet ? polymorphSpell(sheet.items) : undefined };
}

function take(ctx: FormCtx, c: Character, msg: Extract<FormMessage, { type: 'form.take' }>): void {
  const { db, advId } = ctx;
  const found = findEntry(db, advId, msg.entryId);
  const allowed =
    found && inEdition(found, editionOf(ctx)) && mayTakeForm(editionOf(ctx), c, found, msg.mode);
  // Gleiche Antwort für fremde und unerlaubte Monster: Spieler erfahren nichts über SL-Einträge.
  if (ctx.viewer.role !== 'gm' && !allowed) throw new ActionError('formNotAllowed');
  if (!found) throw new ActionError('notFound', { what: 'compendium' });
  if (!found.monster) throw new ActionError('notAMonster');
  if (c.templateId !== FORM_TEMPLATE) throw new ActionError('formUnsupported');
  if (c.form) throw new ActionError('formActive');
  const hp = Number(c.values['hp'] ?? '');
  if (c.values['hp'] !== undefined && c.values['hp'] !== '' && hp <= 0)
    throw new ActionError('formDown');
  const lang = msg.lang ?? 'de';
  const entry = localizeEntry(found, lang);
  // Vor dem Verbuchen prüfen: sonst wäre die Nutzung weg, ohne dass die Gestalt gelingt.
  if (
    JSON.stringify(takeForm(editionOf(ctx), c, entry.monster!, msg.mode, lang).values).length >
    SHEET_MAX_CHARS
  )
    throw new ActionError('sheetTooLarge');
  const caster = msg.mode === 'polymorph' ? formCaster(ctx, c, msg.caster) : null;
  if (msg.mode === 'wild') ctx.spend(c.id, wildShapeItem(c.items)?.name ?? null);
  const casterKey =
    caster && holdConcentration(ctx, caster.id, caster.spell ?? SPELL_NAME[lang], isPolymorph);
  const left = msg.mode === 'wild' ? wildShapeSeconds(c.values) : casterKey && POLYMORPH_SECONDS;
  const untilBare =
    msg.mode === 'polymorph' &&
    rulesOf(editionOf(ctx)).forms.ownHp &&
    endsWithTempHp(caster?.spell ?? SPELL_NAME[lang]);
  // Verbrauchte Nutzung steht schon im Bogen.
  const fresh = getOne(db, 'characters', toCharacter, c.id, advId)!;
  const { saved, size, ...sheet } = takeForm(editionOf(ctx), fresh, entry.monster!, msg.mode, lang);
  const form: StoredForm = {
    mode: msg.mode,
    entryId: found.id,
    name: lang === 'en' && entry.nameEn ? entry.nameEn : entry.name,
    size,
    assetId: validImageOf(db, advId, entry.assetId),
    saved,
    ...(left ? { left } : {}),
    ...(casterKey ? { caster: casterKey } : {}),
    ...(untilBare ? { untilBare } : {}),
  };
  tx(db, () => {
    writeSheet(db, c.id, sheet, form);
    for (const t of linkedTokens(db, advId, c.id)) dressToken(db, t);
  });
  announce(ctx, c, 'logFormTaken', form.name);
  if (!form.assetId)
    paintForm(ctx, c.id, entry).catch((err: unknown) =>
      console.error('Bild der Gestalt fehlt:', err),
    );
}

/**
 * Zurückverwandeln; `excess` = Schaden über die TP der Gestalt hinaus. Liefert die eigenen TP davor
 * (null = Bogen ohne TP) oder undefined, wenn keine Gestalt lief.
 */
export function revertForm(
  ctx: ConditionCtx,
  characterId: string,
  excess = 0,
): number | null | undefined {
  const { db, advId } = ctx;
  const form = storedForm(db, characterId);
  const c = getOne(db, 'characters', toCharacter, characterId, advId);
  if (!form || !c) return undefined;
  tx(db, () => {
    writeSheet(db, c.id, endForm(editionOf(ctx), c, form.saved, form.mode, excess), null);
    for (const t of linkedTokens(db, advId, c.id)) {
      undressToken(db, t.id, c.portrait ?? null);
      // Eigene TP liefen weiter: nicht auf den Stand vor dem Verwandeln zurück.
      if (keepsOwnHp(form.saved))
        db.prepare('UPDATE tokens SET hp = ?, hp_max = ? WHERE id = ?').run(t.hp, t.hpMax, t.id);
    }
  });
  announce(ctx, c, 'logFormEnded', form.name);
  // Der Zauber ist vorbei: Der Wirker konzentriert sich nicht mehr.
  if (form.caster && concentrationKeyOf(ctx, form.caster))
    endConcentration(ctx, form.caster, 'released');
  return c.form?.hp ?? null;
}

/** Verwandlung ohne temporäre TP endet (Regelstand 2024); true = sie ist jetzt vorbei. */
export function dropBareForm(ctx: ConditionCtx, characterId: string): boolean {
  if (!storedForm(ctx.db, characterId)?.untilBare) return false;
  const c = getOne(ctx.db, 'characters', toCharacter, characterId, ctx.advId);
  if (!c || (fieldNumber(c.values['hpTemp']) ?? 0) > 0) return false;
  revertForm(ctx, characterId);
  return true;
}

/** Bögen in Gestalt samt gespeichertem Stand. */
function shaped(ctx: ConditionCtx): { id: string; form: StoredForm }[] {
  const rows = ctx.db
    .prepare('SELECT id, form FROM characters WHERE adventure_id = ? AND form IS NOT NULL')
    .all(ctx.advId) as { id: string; form: string }[];
  return rows.flatMap(({ id, form }) => {
    const parsed = parseJson<StoredForm | null>(form, null);
    return parsed ? [{ id, form: parsed }] : [];
  });
}

/** Hält dieser Wirker gerade jemanden in einer anderen Gestalt? */
export const holdsForm = (ctx: ConditionCtx, caster: string): boolean =>
  shaped(ctx).some(({ form }) => form.caster === caster);

/** Konzentration endet: Verwandlungen dieses Wirkers enden mit. */
export function clearForms(ctx: ConditionCtx, caster: string): void {
  for (const { id, form } of shaped(ctx)) if (form.caster === caster) revertForm(ctx, id);
}

/** Spielzeit vergeht: Gestalten laufen ab, der Betroffene bekommt seine Werte zurück. */
export function elapseForms(ctx: ConditionCtx, seconds: number): void {
  if (seconds <= 0) return;
  for (const { id, form } of shaped(ctx)) {
    if (form.left === undefined) continue;
    const left = form.left - seconds;
    if (left > 0) {
      ctx.db
        .prepare('UPDATE characters SET form = ? WHERE id = ?')
        .run(JSON.stringify({ ...form, left }), id);
      const c = getOne(ctx.db, 'characters', toCharacter, id, ctx.advId);
      if (c) ctx.rooms.broadcastEntity(ctx.advId, 'character', c);
      continue;
    }
    // Beendet über clearForms auch die Gestalt; ohne laufende Konzentration unten direkt.
    if (form.caster && concentrationKeyOf(ctx, form.caster))
      endConcentration(ctx, form.caster, 'expired');
    revertForm(ctx, id);
  }
}

/** Abgelegte Einträge (Zauber, Ausrüstung) mitführen: Kurzrast, Morgendämmerung. */
export function updateSavedItems(
  db: Db,
  characterId: string,
  change: (items: SheetItem[]) => readonly SheetItem[],
): void {
  const form = storedForm(db, characterId);
  if (!form) return;
  const saved = { ...form.saved, items: change(form.saved.items) };
  db.prepare('UPDATE characters SET form = ? WHERE id = ?').run(
    JSON.stringify({ ...form, saved }),
    characterId,
  );
}

/** Export: Bögen und Figuren in eigener Gestalt (die Verwandlung selbst geht nicht mit). */
export function ownShapes(
  db: Db,
  edition: Edition,
  data: { characters: Character[]; tokens: Token[] },
): { characters: Character[]; tokens: Token[] } {
  const characters = data.characters.map((c): Character => {
    const form = c.form && storedForm(db, c.id);
    if (!form) return c;
    const { form: _form, ...own } = c;
    return { ...own, ...endForm(edition, c, form.saved, form.mode) };
  });
  const sheets = new Map(characters.map((c) => [c.id, c]));
  const tokens = data.tokens.map((t): Token => {
    const look = ownLook(db, t.id);
    if (!look) return t;
    const { assetId: _asset, portrait: _portrait, ...rest } = look;
    const c = t.characterId ? sheets.get(t.characterId) : undefined;
    const form = t.characterId ? storedForm(db, t.characterId) : null;
    const hp =
      form && keepsOwnHp(form.saved)
        ? { hp: t.hp, hpMax: t.hpMax, hpTemp: fieldNumber(c?.values['hpTemp']) }
        : {};
    return { ...t, ...rest, ...hp, assetId: ownImage(db, look, c?.portrait ?? null) };
  });
  return { characters, tokens };
}

export function handleForm(ctx: FormCtx, msg: FormMessage): void {
  const c = getOne(ctx.db, 'characters', toCharacter, msg.characterId, ctx.advId);
  if (!c || (ctx.viewer.role !== 'gm' && !owns(ctx.viewer, c.ownerPlayerId)))
    throw new ActionError('notFound', { what: 'character' });
  if (msg.type === 'form.take') return take(ctx, c, msg);
  if (c.form?.foreign && ctx.viewer.role !== 'gm') throw new ActionError('formForeign');
  if (revertForm(ctx, c.id) === undefined) throw new ActionError('formNone');
}
