import {
  checkOutcome,
  damagedTargets,
  fieldNumber,
  holdsLuck,
  luckOf,
  rerollD20,
  type AttackRider,
  type Character,
  type CheckOutcome,
  type CheckTarget,
  type LuckKind,
  type Message,
  type RollResult,
  type Rng,
  type SaveTarget,
} from '@vtt/shared';
import { ActionError } from './actions';
import { reevaluateAttack, type AttackNote } from './attack';
import type { ConditionCtx } from './conditions';
import type { Db } from './db';
import type { AttemptNote } from './attempt';
import { resettleDoor } from './doors';
import type { CastNote, recast } from './sdMagic';
import type { PowerNote, retryPower } from './mbPower';
import type { HpUndo } from './hpUndo';
import { shieldOffers, type ReactionCtx } from './reactions';
import { getOne, parseJson, toCharacter, toMessage, toToken } from './repo';
import type { Rooms } from './rooms';
import type { RolledSaves } from './save';
import { visibleMessage, type Viewer } from './visibility';

/**
 * Inspiration (D&D 5e) und Glücksmarke (Shadowdark) am Wurf im Protokoll: Wer beim Würfeln eine
 * Marke hat, kann seinen letzten W20-Wurf (Angriff, Probe, Rettung, freier Wurf) neu würfeln
 * lassen. Was der Server dafür braucht, steht in `messages.reroll` je Bogen und verlässt ihn nie.
 */

type Row = Record<string, unknown>;

export interface RerollNote extends Partial<AttackNote> {
  /** Zusatzwirkung des Angriffs, falls er erst jetzt trifft. */
  onHit?: AttackRider;
  /** Rettungswurf: Figur und Folgen des Ergebnisses. */
  tokenId?: string;
  undo?: HpUndo;
  /** Versuch an Tür oder Truhe bzw. Suche: Erfolg öffnet oder deckt auf. */
  door?: AttemptNote;
  /** Zauberprobe (Shadowdark). */
  cast?: CastNote;
  /** Kraft aus einer Schriftrolle (Mörk Borg). */
  power?: PowerNote;
  /** Stabilisieren (Shadowdark): Bogen des Sterbenden. */
  aid?: string;
}
export type RerollNotes = Record<string, RerollNote>;

/** Spielerbogen mit Marke hinter Bogen- oder Figur-ID, sonst null. */
export function luckHolder(
  { db, advId }: { db: Db; advId: string },
  id: string | null | undefined,
): Character | null {
  if (!id) return null;
  const sheetId = getOne(db, 'tokens', toToken, id, advId)?.characterId ?? id;
  const c = getOne(db, 'characters', toCharacter, sheetId, advId);
  return c?.ownerPlayerId && holdsLuck(c) ? c : null;
}

/**
 * Sieht der Besitzer des Bogens diesen Wurf? Verdeckte Würfe der SL bekommen keinen Wiederwurf:
 * sonst verschwände das Angebot am älteren Wurf und verriete sie.
 */
export const ownerSees = (c: Character, m: Message): boolean =>
  !!c.ownerPlayerId &&
  visibleMessage({ role: 'player', playerId: c.ownerPlayerId, name: '' }, m) !== null;

export const notesOf = (raw: unknown): RerollNotes =>
  parseJson<RerollNotes | null>(raw, null) ?? {};

export function saveNotes(db: Db, messageId: string, notes: RerollNotes): string[] {
  const ids = Object.keys(notes);
  db.prepare('UPDATE messages SET reroll = ? WHERE id = ?').run(
    ids.length ? JSON.stringify(notes) : null,
    messageId,
  );
  return ids;
}

export const without = (notes: RerollNotes, characterId: string): RerollNotes =>
  Object.fromEntries(Object.entries(notes).filter(([id]) => id !== characterId));

/** Offene Angebote dieses Bogens an anderen Nachrichten verfallen lassen. */
export function expireOffers(
  { db, rooms }: { db: Db; rooms: Rooms },
  advId: string,
  characterId: string,
  messageId: string,
): void {
  const rows = db
    .prepare('SELECT * FROM messages WHERE adventure_id = ? AND reroll IS NOT NULL')
    .all(advId) as Row[];
  for (const row of rows) {
    const notes = notesOf(row['reroll']);
    if (row['id'] === messageId || !Object.hasOwn(notes, characterId)) continue;
    const reroll = saveNotes(db, String(row['id']), without(notes, characterId));
    rooms.broadcastMessage(advId, withReroll(toMessage(row), reroll));
  }
}

/**
 * Wurf für den Wiederwurf merken; frühere Würfe des Bogens verfallen. Liefert alle Bögen, die an
 * dieser Nachricht neu würfeln können (der Aufrufer verteilt sie).
 */
export function noteReroll(
  { db, rooms }: { db: Db; rooms: Rooms },
  advId: string,
  messageId: string,
  characterId: string,
  note: RerollNote,
): string[] {
  expireOffers({ db, rooms }, advId, characterId, messageId);
  const own = db.prepare('SELECT reroll FROM messages WHERE id = ?').get(messageId) as
    Row | undefined;
  return saveNotes(db, messageId, { ...notesOf(own?.['reroll']), [characterId]: note });
}

export function withReroll({ reroll: _old, ...m }: Message, reroll: string[]): Message {
  return reroll.length ? { ...m, reroll } : m;
}

/** Werte eines Spielers ohne den Versuch, sich selbst eine Marke zu geben. */
export function withoutNewLuck(c: Character, sent: Character['values']): Character['values'] {
  const kind = luckOf(c.templateId);
  // Omen führt der Spieler selbst (Rast würfelt sie neu).
  if (!kind || kind === 'omens' || !sent[kind]) return sent;
  return Object.fromEntries(Object.entries(sent).filter(([k]) => k !== kind));
}

/** Neue Marke im Protokoll melden. */
export function announceLuck(ctx: ConditionCtx, before: Character, after: Character): void {
  const kind = luckOf(after.templateId);
  if (!kind || kind === 'omens' || !after.ownerPlayerId || holdsLuck(before) || !holdsLuck(after))
    return;
  const { name } = after;
  const inspired = kind === 'inspiration';
  ctx.post({
    kind: 'system',
    text: inspired ? `${name} erhält Inspiration.` : `${name} erhält eine Glücksmarke.`,
    i18n: { key: inspired ? 'logInspirationGiven' : 'logLuckGiven', params: { name } },
    roll: null,
    hidden: false,
    about: after.id,
    characterName: null,
    target: null,
  });
}

export interface LuckCtx {
  db: Db;
  rooms: Rooms;
  advId: string;
  viewer: Viewer;
  reactions: () => ReactionCtx;
  /** Protokollierten Schaden zurücknehmen. */
  undoDamage: (messageId: string) => void;
  canRevert: (undo: HpUndo, tokenId: string) => boolean;
  revert: (undo: HpUndo, tokenId: string) => void;
  /** Rettung abrechnen: verteilen, Zustand, Schaden der Zauberfläche. */
  settleSave: (updated: RolledSaves) => void;
  rider: (message: Message, onHit: AttackRider) => void;
  /** Zauberprobe neu bewerten. */
  recast: (characterId: string, note: CastNote, roll: RollResult) => ReturnType<typeof recast>;
  /** Misslungene Kraft neu bewerten. */
  retryPower: (
    characterId: string,
    note: PowerNote,
    roll: RollResult,
  ) => ReturnType<typeof retryPower>;
  /** Stabilisieren neu bewerten. */
  aid: (targetSheetId: string, total: number) => CheckOutcome;
}

const gone = (): never => {
  throw new ActionError('rerollGone');
};

interface RollRequest {
  messageId: string;
  characterId: string;
}

/** Wurf mit Angebot für diesen Bogen laden: sichtbar, eigener Bogen, noch offen. */
export function openOffer(
  { db, advId, viewer }: { db: Db; advId: string; viewer: Viewer },
  req: RollRequest,
): { msg: Message; sheet: Character; notes: RerollNotes; note: RerollNote | null } {
  const row = db
    .prepare('SELECT * FROM messages WHERE id = ? AND adventure_id = ?')
    .get(req.messageId, advId) as Row | undefined;
  const msg = row ? toMessage(row) : null;
  if (!row || !msg || !visibleMessage(viewer, msg))
    throw new ActionError('notFound', { what: 'message' });
  const sheet = getOne(db, 'characters', toCharacter, req.characterId, advId);
  if (!sheet) throw new ActionError('notFound', { what: 'character' });
  if (viewer.role !== 'gm' && sheet.ownerPlayerId !== viewer.playerId)
    throw new ActionError('forbidden');
  const notes = notesOf(row['reroll']);
  return { msg, sheet, notes, note: Object.hasOwn(notes, sheet.id) ? notes[sheet.id]! : null };
}

/** Marke einsetzen: W20 neu würfeln und Angriff, Probe oder Rettung neu bewerten. */
export function spendLuck(ctx: LuckCtx, req: RollRequest, rng: Rng): void {
  const { db } = ctx;
  const offer = openOffer(ctx, req);
  const { msg, sheet, notes } = offer;
  const note = offer.note ?? gone();
  // Per Gegenzauber unterbrochen: da gibt es nichts mehr zu treffen.
  if (msg.reactions?.countered?.ok) gone();
  const kind = luckOf(sheet.templateId);
  if (!kind || !holdsLuck(sheet)) throw new ActionError('luckNone');
  const again = (roll: RollResult | null | undefined): RollResult =>
    (roll && rerollD20(roll, kind, rng)) ?? gone();
  const open = withReroll(msg, Object.keys(without(notes, sheet.id)));
  const done = () => {
    saveNotes(db, msg.id, without(notes, sheet.id));
    payLuck(ctx, sheet.id, kind);
  };
  if (msg.check) rerollCheck(ctx, open, sheet.id, note, again, done);
  else if (note.tokenId) rerollSave(ctx, open, note.tokenId, note.undo, again, done);
  else rerollRoll(ctx, open, note, again, done, rng);
}

/** Marke abbuchen (Bogen frisch gelesen: Zurückgenommenes kann ihn geändert haben). */
function payLuck({ db, rooms, advId }: LuckCtx, id: string, kind: LuckKind): void {
  const c = getOne(db, 'characters', toCharacter, id, advId);
  if (!c) return;
  const left = kind === 'omens' ? (fieldNumber(c.values[kind]) ?? 1) - 1 : false;
  const values = { ...c.values, [kind]: left };
  db.prepare('UPDATE characters SET data = ? WHERE id = ?').run(JSON.stringify(values), id);
  rooms.broadcastEntity(advId, 'character', { ...c, values });
}

type Again = (roll: RollResult | null | undefined) => RollResult;

function rerollCheck(
  ctx: LuckCtx,
  msg: Message,
  characterId: string,
  { door, cast, aid, power }: RerollNote,
  again: Again,
  done: () => void,
): void {
  const { db, rooms, advId } = ctx;
  const check = msg.check!;
  const old = check.targets.find((x) => x.characterId === characterId);
  const roll = again(old?.roll);
  const spell = cast && ctx.recast(characterId, cast, roll);
  const force = power && ctx.retryPower(characterId, power, roll);
  const outcome =
    spell?.outcome ??
    force?.outcome ??
    (door
      ? resettleDoor(ctx, door, roll.total, check.dc)
      : aid
        ? ctx.aid(aid, roll.total)
        : checkOutcome(roll.total, check.dc, null));
  const targets = check.targets.map((x): CheckTarget => (x === old ? { ...x, roll, outcome } : x));
  const next = {
    ...check,
    targets,
    ...(spell ? { spell: spell.spell } : {}),
    ...(force ? { power: force.power } : {}),
  };
  db.prepare('UPDATE messages SET check_req = ? WHERE id = ?').run(JSON.stringify(next), msg.id);
  done();
  rooms.broadcastMessage(advId, { ...msg, check: next });
  spell?.apply(msg.id);
  force?.apply();
}

/** Offene (nicht zurückgenommene) Schadenseinträge dieses Wurfs (an der Figur bzw. an allen). */
export function appliedDamage(
  { db, advId }: { db: Db; advId: string },
  messageId: string,
  tokenId?: string,
): string[] {
  return (
    db
      .prepare('SELECT * FROM messages WHERE adventure_id = ? AND hp IS NOT NULL')
      .all(advId) as Row[]
  )
    .map(toMessage)
    .filter(
      ({ hp }) =>
        hp?.source === messageId &&
        !hp.undone &&
        (!tokenId || hp.targets.some((x) => x.tokenId === tokenId)),
    )
    .map((m) => m.id);
}

function rerollSave(
  ctx: LuckCtx,
  msg: Message,
  tokenId: string,
  undo: HpUndo | undefined,
  again: Again,
  done: () => void,
): void {
  const save = msg.save ?? gone();
  const old = save.targets.find((x) => x.tokenId === tokenId) ?? gone();
  const damage = appliedDamage(ctx, msg.id, tokenId);
  // Von Hand angewendeter Schaden kann mehrere Ziele auf einmal treffen: den nimmt die SL zurück.
  if (damage.length && !save.auto) throw new ActionError('rerollDamage');
  // Vor der ersten Änderung klären: danach darf nichts mehr scheitern.
  if (undo && !ctx.canRevert(undo, tokenId)) gone();
  const roll = again(old.roll);
  const outcome = roll.total >= save.dc ? 'success' : 'fail';
  const target: SaveTarget = { ...old, roll, outcome };
  const next = { ...save, targets: save.targets.map((x) => (x === old ? target : x)) };
  const message = { ...msg, save: next };
  const changed = outcome !== old.outcome;
  if (changed) {
    damage.forEach(ctx.undoDamage);
    if (undo) ctx.revert(undo, tokenId);
  }
  ctx.db.prepare('UPDATE messages SET save = ? WHERE id = ?').run(JSON.stringify(next), msg.id);
  done();
  if (changed)
    ctx.settleSave({
      message,
      failed: outcome === 'fail' ? [tokenId] : [],
      resisted: [],
      rolled: [target],
    });
  else ctx.rooms.broadcastMessage(ctx.advId, message);
}

/** Angriff oder freier Wurf. */
function rerollRoll(
  ctx: LuckCtx,
  msg: Message,
  note: RerollNote,
  again: Again,
  done: () => void,
  rng: Rng,
): void {
  const { db, rooms, advId } = ctx;
  if (msg.attack && appliedDamage(ctx, msg.id).length) throw new ActionError('rerollDamage');
  const roll = again(msg.roll);
  const before = msg.attack;
  const attack =
    before && note.as
      ? reevaluateAttack({ db, advId }, before, roll, { ...note, as: note.as }, rng)
      : null;
  const reactions = attack ? newReactions(ctx, msg, attack, roll) : msg.reactions;
  db.prepare('UPDATE messages SET roll = ?, attack = ?, reactions = ? WHERE id = ?').run(
    JSON.stringify(roll),
    attack ? JSON.stringify(attack) : null,
    reactions ? JSON.stringify(reactions) : null,
    msg.id,
  );
  done();
  const message = { ...msg, roll, attack, reactions };
  rooms.broadcastMessage(advId, message);
  if (!note.onHit || !attack || !before) return;
  // Zusatzwirkung nur für Ziele, die erst der neue Wurf trifft.
  const hitBefore = new Set(damagedTargets(before).map((x) => x.tokenId));
  const targets = damagedTargets(attack).filter((x) => !hitBefore.has(x.tokenId));
  if (targets.length) ctx.rider({ ...message, attack: { ...attack, targets } }, note.onHit);
}

/** Schild-Angebote passend zum neuen Ergebnis. */
function newReactions(
  ctx: LuckCtx,
  msg: Message,
  attack: NonNullable<Message['attack']>,
  roll: RollResult,
): Message['reactions'] {
  const shields = shieldOffers(ctx.reactions(), attack, roll.total, msg.hidden);
  const others = (msg.reactions?.offers ?? []).filter((o) => o.spell !== 'shield');
  const offers = [...others, ...shields];
  return offers.length || msg.reactions ? { ...msg.reactions, offers } : null;
}
