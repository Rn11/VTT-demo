import {
  partsTotal,
  targetParts,
  addBardic,
  attackD20,
  bardicDie,
  checkOutcome,
  clearedBardic,
  clearedRage,
  clearedSacred,
  damagedTargets,
  fieldNumber,
  holdsLuck,
  luckOf,
  mbEased,
  mbGiftsWith,
  mbMayEase,
  mbRescues,
  spendMbGift,
  rerollD20,
  type AttackRider,
  type OnHitEffect,
  type Character,
  type CheckOutcome,
  type CheckTarget,
  type Combat,
  type Message,
  type LuckUse,
  type RollResult,
  type Rng,
  type SaveTarget,
  type HandPart,
  byHand,
  rerollExpression,
  type Edition,
} from '@vtt/shared';
import { ActionError, type NewMessage } from './actions';
import { settleMarks } from './weaponMastery';
import { turnedMiss } from './hitEffect';
import { reevaluateAttack, type AttackNote } from './attack';
import { resettleInitiative, type InitiativeNote } from './combat';
import { announceRefocus, requireRefocus, type FocusNote } from './concentration';
import type { ConditionCtx } from './conditions';
import type { Db } from './db';
import { handSources, type Hand } from './handDice';
import { resettleDeath, type DeathNote } from './deathsave';
import type { AttemptNote, ChestTrapCtx } from './attempt';
import { resettleDoor } from './doors';
import type { CastNote, recast } from './sdMagic';
import { rescueScroll, type ScrollNote } from './scroll';
import type { PowerNote, retryPower } from './mbPower';
import type { HpUndo } from './hpUndo';
import type { ReactionCtx } from './reactionCore';
import { attackOffers } from './reactions';
import { getOne, parseJson, toCharacter, toMessage, toToken, editionOf } from './repo';
import type { Rooms } from './rooms';
import type { RolledSaves } from './save';
import { resettleClock } from './sdDying';
import type { TreatNote } from './treat';
import { visibleMessage, type Viewer } from './visibility';
import { owns, standIns } from './standIn';

/**
 * Inspiration (D&D 5e) und Glücksmarke (Shadowdark) am Wurf im Protokoll: Wer beim Würfeln eine
 * Marke hat, kann seinen letzten W20-Wurf (Angriff, Probe, Rettung, Todesrettung, Konzentration,
 * Initiative, freier Wurf) neu würfeln lassen. Wer Bardische Inspiration hält, addiert stattdessen
 * deren Würfel; je Wurf geht nur eines von beiden. Was der Server dafür braucht, steht in `messages.reroll` je Bogen und verlässt ihn nie.
 */

type Row = Record<string, unknown>;

export interface RerollNote extends Partial<AttackNote> {
  /** Was der Bogen beim Würfeln hielt; später Erhaltenes gilt nicht für diesen Wurf. */
  held?: { luck: boolean; bardic: boolean };
  /** Zusatzwirkung des Angriffs, falls er erst jetzt trifft. */
  onHit?: AttackRider;
  hitEffect?: OnHitEffect;
  /** Rettungswurf: Figur und Folgen des Ergebnisses. */
  tokenId?: string;
  undo?: HpUndo;
  /** Versuch an Tür oder Truhe bzw. Suche: Erfolg öffnet oder deckt auf. */
  door?: AttemptNote;
  /** Zauberprobe (Shadowdark). */
  cast?: CastNote;
  /** Schriftrolle zu hohen Grades (D&D 5e). */
  scroll?: ScrollNote;
  /** Kraft aus einer Schriftrolle (Mörk Borg). */
  power?: PowerNote;
  /** Stabilisieren (Shadowdark, D&D 5e): Bogen des Sterbenden. */
  aid?: string;
  /** Erste Hilfe oder Medizin nach Prozentwurf. */
  treat?: TreatNote;
  /** Misslungener Todesrettungswurf (D&D 5e). */
  death?: DeathNote;
  /** Sterbeuhr (Shadowdark): Runden nach dem Wurf, 0 = tot. */
  clock?: number;
  /** Misslungener Konzentrationswurf; `undo` holt den Zauber zurück. */
  focus?: FocusNote;
  /** Initiative vor Kampfbeginn. */
  initiative?: InitiativeNote;
}
export type RerollNotes = Record<string, RerollNote>;

/** Spielerbogen mit Marke oder Inspirationswürfel hinter Bogen- oder Figur-ID, sonst null. */
export function luckHolder(
  { db, advId }: { db: Db; advId: string },
  id: string | null | undefined,
): Character | null {
  if (!id) return null;
  const sheetId = getOne(db, 'tokens', toToken, id, advId)?.characterId ?? id;
  const c = getOne(db, 'characters', toCharacter, sheetId, advId);
  const holds = c && (holdsLuck(c) || bardicDie(c) || mbGiftsWith(c, 'succeed').length > 0);
  return c?.ownerPlayerId && holds ? c : null;
}

/**
 * Sieht der Besitzer des Bogens diesen Wurf? Verdeckte Würfe der SL bekommen keinen Wiederwurf:
 * sonst verschwände das Angebot am älteren Wurf und verriete sie.
 */
export function ownerSees(db: Db, advId: string, c: Character, m: Message): boolean {
  const owner = c.ownerPlayerId;
  if (!owner) return false;
  // Wer den Besitzer vertritt, würfelt an seiner Stelle.
  return [owner, standIns(db, advId).get(owner)].some(
    (id) => id && visibleMessage({ role: 'player', playerId: id, name: '' }, m) !== null,
  );
}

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
  dropNotes({ db, rooms }, advId, (id, sheetId) => id !== messageId && sheetId === characterId);
}

/** Gemerkte Würfe verfallen lassen, auf die `gone` zutrifft. */
function dropNotes(
  { db, rooms }: { db: Db; rooms: Rooms },
  advId: string,
  gone: (messageId: string, characterId: string, note: RerollNote) => boolean,
): void {
  const rows = db
    .prepare('SELECT * FROM messages WHERE adventure_id = ? AND reroll IS NOT NULL')
    .all(advId) as Row[];
  for (const row of rows) {
    const id = String(row['id']);
    const all = Object.entries(notesOf(row['reroll']));
    const kept = all.filter(([sheetId, note]) => !gone(id, sheetId, note));
    if (kept.length === all.length) continue;
    const reroll = saveNotes(db, id, Object.fromEntries(kept));
    rooms.broadcastMessage(advId, withReroll(toMessage(row), reroll));
  }
}

/** Folgen, deren Lage sich ändern kann: Angebot verfällt dann. */
type Lapsing = 'focus' | 'death' | 'clock';

/** Angebote dieser Art verfallen lassen; ohne `characterId` die aller Bögen. */
export const lapseOffers = (
  ctx: { db: Db; rooms: Rooms; advId: string },
  kinds: readonly Lapsing[],
  characterId?: string,
): void =>
  dropNotes(
    ctx,
    ctx.advId,
    (_id, sheetId, note) =>
      (characterId === undefined || sheetId === characterId) &&
      kinds.some((k) => note[k] !== undefined),
  );

/** Neue Wunde oder neuer Versuch: Alte Würfe der Hilfe an diesem Bogen zählen nicht mehr. */
export const lapseTreatment = (
  ctx: { db: Db; rooms: Rooms; advId: string },
  targetSheetId: string,
): void =>
  dropNotes(ctx, ctx.advId, (_id, _sheetId, note) => note.treat?.targetId === targetSheetId);

/** Kampf beginnt: Die Reihenfolge steht, Initiative lässt sich nicht mehr ändern. */
/** `sheets`: nur Würfe dieser Bögen. */
export const expireInitiative = (
  ctx: { db: Db; rooms: Rooms },
  advId: string,
  sheets?: readonly (string | null)[],
): void =>
  dropNotes(
    ctx,
    advId,
    (_id, sheetId, note) => !!note.initiative && (!sheets || sheets.includes(sheetId)),
  );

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
  const c = getOne(db, 'characters', toCharacter, characterId, advId);
  const held = { luck: !!c && holdsLuck(c), bardic: !!c && bardicDie(c) !== null };
  return saveNotes(db, messageId, {
    ...notesOf(own?.['reroll']),
    [characterId]: { ...note, held },
  });
}

/** Eigener W20-Wurf mit sofortiger Wirkung: merken und das Angebot verteilen. */
export function offerReroll(
  ctx: { db: Db; rooms: Rooms; advId: string },
  m: Message | undefined,
  /** Bogen- oder Figur-ID. */
  as: string,
  roll: RollResult | null | undefined,
  note: RerollNote,
): void {
  const holder = luckHolder(ctx, as);
  if (
    !m ||
    !roll ||
    attackD20(roll) === null ||
    !holder ||
    !ownerSees(ctx.db, ctx.advId, holder, m)
  )
    return;
  const reroll = noteReroll(ctx, ctx.advId, m.id, holder.id, note);
  ctx.rooms.broadcastMessage(ctx.advId, { ...m, reroll });
}

export function withReroll({ reroll: _old, ...m }: Message, reroll: string[]): Message {
  return reroll.length ? { ...m, reroll } : m;
}

/** Werte eines Spielers ohne den Versuch, sich selbst Marke oder Inspirationswürfel zu geben. */
export function withoutNewLuck(c: Character, sent: Character['values']): Character['values'] {
  const kind = luckOf(c.templateId);
  // Omen führt der Spieler selbst (Rast würfelt sie neu).
  const own = [
    kind === 'omens' ? null : kind,
    ...Object.keys(clearedBardic),
    // Kampfrausch beginnt nur über `feature.use` (Bonusaktion, Nutzung).
    ...Object.keys(clearedRage),
    ...Object.keys(clearedSacred),
  ];
  return Object.fromEntries(Object.entries(sent).filter(([k, v]) => !v || !own.includes(k)));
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

export interface LuckCtx extends ConditionCtx {
  /** Echte Würfel für den neuen Wurf. */
  hand?: Hand | undefined;
  viewer: Viewer;
  combat: Combat;
  /** TP des Bogens an seine Figuren weitergeben. */
  sync: (charId: string) => void;
  reactions: () => ReactionCtx;
  /** Protokollierten Schaden zurücknehmen. */
  undoDamage: (messageId: string) => void;
  canRevert: (undo: HpUndo, tokenId: string) => boolean;
  revert: (undo: HpUndo, tokenId: string) => void;
  /** Rettung abrechnen: verteilen, Zustand, Schaden der Zauberfläche. */
  settleSave: (updated: RolledSaves) => void;
  rider: (message: Message, note: RerollNote) => void;
  /** Folgen eines Treffers zurücknehmen, der jetzt danebengeht. */
  unstrike: (messageId: string, tokenIds: readonly string[]) => void;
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
  /** Eingebaute Falle der Truhe, die der neue Wurf öffnet. */
  springChest: ChestTrapCtx['springChest'];
}

const gone = (): never => {
  throw new ActionError('rerollGone');
};

interface RollRequest {
  messageId: string;
  characterId: string;
  /** Bardische Inspiration addieren statt neu würfeln. */
  bardic?: boolean | undefined;
  /** Omen: DR −4 statt eines neuen Wurfs. */
  ease?: boolean | undefined;
  /** Gabe (Mörk Borg), mit der die Probe von selbst gelingt. */
  gift?: string | undefined;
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
  if (viewer.role !== 'gm' && !owns(viewer, sheet.ownerPlayerId))
    throw new ActionError('forbidden');
  const notes = notesOf(row['reroll']);
  return { msg, sheet, notes, note: Object.hasOwn(notes, sheet.id) ? notes[sheet.id]! : null };
}

/** Marke bzw. Inspirationswürfel einsetzen und den Wurf neu bewerten. */
export function spendLuck(ctx: LuckCtx, req: RollRequest, rng: Rng): void {
  const { db } = ctx;
  const offer = openOffer(ctx, req);
  const { msg, sheet, notes } = offer;
  const note = offer.note ?? gone();
  // Per Gegenzauber unterbrochen: da gibt es nichts mehr zu treffen.
  if (msg.reactions?.countered?.ok || msg.reactions?.saving) gone();
  const change = changeWith(editionOf(ctx), sheet, msg, req);
  if (!change) throw new ActionError('luckNone');
  if (!req.gift && note.held && !note.held[req.bardic ? 'bardic' : 'luck'])
    throw new ActionError('rerollLate');
  const again: Again = (old, damage) => {
    if (!old) return gone();
    const dice = change.dice(old);
    const parts: HandPart[] = dice
      ? [
          { part: damage && !req.bardic ? 'attack' : 'roll', expression: dice },
          ...(damage ? [{ part: 'damage' as const, expression: damage }] : []),
        ]
      : [];
    const thrown = handSources(ctx.hand, parts, rng, sheet.name);
    const roll = change.apply(old, thrown.first, thrown.own) ?? gone();
    return { roll, damage: thrown.damage };
  };
  const open = withReroll(msg, Object.keys(without(notes, sheet.id)));
  const done = () => {
    saveNotes(db, msg.id, without(notes, sheet.id));
    payLuck(ctx, sheet.id, change.use, req.gift);
  };
  if (msg.check) rerollCheck(ctx, open, sheet.id, note, again, done);
  else if (note.focus) rerollFocus(ctx, open, sheet, note.focus, note.undo, again, done);
  else if (note.death || note.clock !== undefined || note.initiative)
    rerollLine(ctx, open, sheet.id, note, again, done);
  else if (note.tokenId) rerollSave(ctx, open, note.tokenId, note.undo, again, done);
  else rerollRoll(ctx, open, note, again, done, rng);
}

interface LuckChange {
  use: LuckUse;
  /** Würfel, die dafür fallen; null = keine. */
  dice: (roll: RollResult) => string | null;
  apply: (roll: RollResult, rng: Rng, own: boolean) => RollResult | null;
}

/** Womit der Bogen den Wurf ändert; null = hält nichts Passendes. */
function changeWith(
  edition: Edition,
  c: Character,
  m: Message,
  { bardic, ease, gift }: RollRequest,
): LuckChange | null {
  if (gift !== undefined) {
    if (!mbRescues(c, m).some((it) => it.name === gift)) throw new ActionError('mbGiftGone');
    // Die Würfel bleiben liegen, das Ergebnis gilt als Erfolg (rerollCheck).
    return { use: 'gift', dice: () => null, apply: (roll) => ({ ...roll, luck: 'gift' }) };
  }
  if (bardic) {
    const die = bardicDie(c);
    return (
      die && {
        use: 'bardic',
        dice: (roll) => (attackD20(roll) === null ? null : `1d${die}`),
        apply: (roll, rng, own) => {
          const next = addBardic(roll, die, rng);
          return next && own ? byHand(next) : next;
        },
      }
    );
  }
  const kind = holdsLuck(c) ? luckOf(c.templateId) : null;
  if (kind === 'omens' && ease) {
    if (!mbMayEase(c, m)) throw new ActionError('mbOmenGone');
    return { use: kind, dice: () => null, apply: mbEased };
  }
  return (
    kind && {
      use: kind,
      dice: (roll) => rerollExpression(edition, roll, kind),
      apply: (roll, rng, own) => rerollD20(edition, roll, kind, rng, own),
    }
  );
}

/** Bogenwerte nach dem Einsatz: Omen zählen herunter, alles andere ist weg. */
function paid(c: Character, use: Exclude<LuckUse, 'gift'>): Character['values'] {
  if (use === 'bardic') return clearedBardic;
  return { [use]: use === 'omens' ? (fieldNumber(c.values.omens) ?? 1) - 1 : false };
}

/** Marke abbuchen (Bogen frisch gelesen: Zurückgenommenes kann ihn geändert haben). */
function payLuck({ db, rooms, advId }: LuckCtx, id: string, use: LuckUse, gift = ''): void {
  const c = getOne(db, 'characters', toCharacter, id, advId);
  if (!c) return;
  const next =
    use === 'gift'
      ? { ...c, items: spendMbGift(c.items, gift) }
      : { ...c, values: { ...c.values, ...paid(c, use) } };
  db.prepare('UPDATE characters SET data = ?, items = ? WHERE id = ?').run(
    JSON.stringify(next.values),
    JSON.stringify(next.items),
    id,
  );
  rooms.broadcastEntity(advId, 'character', next);
}

/**
 * Neuer Wurf. `damage`: Schaden, der jetzt erst fällig werden könnte; er wird gleich mitgefragt,
 * sonst verriete die zweite Frage den Treffer. Liefert dazu die Würfelquelle für diesen Schaden.
 */
type Again = (
  roll: RollResult | null | undefined,
  damage?: string,
) => { roll: RollResult; damage: Rng };

function rerollCheck(
  ctx: LuckCtx,
  msg: Message,
  characterId: string,
  { door, cast, aid, power, scroll }: RerollNote,
  again: Again,
  done: () => void,
): void {
  const { db, rooms, advId } = ctx;
  const check = msg.check!;
  const old = check.targets.find((x) => x.characterId === characterId);
  const { roll } = again(old?.roll);
  const spell = cast && ctx.recast(characterId, cast, roll);
  const force = power && ctx.retryPower(characterId, power, roll);
  const outcome =
    spell?.outcome ??
    force?.outcome ??
    (roll.luck === 'gift' ? 'success' : null) ??
    (door
      ? resettleDoor(ctx, door, roll.total, check.dc)
      : aid
        ? ctx.aid(aid, roll.total)
        : checkOutcome(roll.total, check.dc, null));
  if (scroll && outcome === 'success') rescueScroll(ctx, characterId, scroll);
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

type Line = Pick<NewMessage, 'text' | 'i18n'>;

/** Neuen Wurf (und Text) am Eintrag speichern, Marke abbuchen, verteilen. */
function finishLine(
  { db, rooms, advId }: LuckCtx,
  msg: Message,
  roll: RollResult,
  line: Line | null,
  done: () => void,
): void {
  const next = { ...msg, roll, ...line };
  db.prepare('UPDATE messages SET roll = ?, text = ?, i18n = ? WHERE id = ?').run(
    JSON.stringify(roll),
    next.text,
    next.i18n ? JSON.stringify(next.i18n) : null,
    msg.id,
  );
  done();
  rooms.broadcastMessage(advId, next);
}

/** Todesrettung, Sterbeuhr oder Initiative: Wurf mit eigener Protokollzeile. */
function rerollLine(
  ctx: LuckCtx,
  msg: Message,
  characterId: string,
  { death, clock, initiative }: RerollNote,
  again: Again,
  done: () => void,
): void {
  const { roll } = again(msg.roll);
  let line: Line | null = null;
  if (death) line = resettleDeath(ctx, characterId, death, roll, ctx.sync);
  else if (clock !== undefined) line = resettleClock(ctx, characterId, clock, roll.total);
  else if (initiative) resettleInitiative(ctx, ctx.combat, initiative, roll.total);
  finishLine(ctx, msg, roll, line, done);
}

/** Konzentration: Gelingt der neue Wurf, kommt der Zauber samt Wirkungen zurück. */
function rerollFocus(
  ctx: LuckCtx,
  msg: Message,
  sheet: Character,
  focus: FocusNote,
  undo: HpUndo | undefined,
  again: Again,
  done: () => void,
): void {
  requireRefocus(ctx, sheet.id);
  if (!undo || !ctx.canRevert(undo, focus.tokenId)) return gone();
  const { roll } = again(msg.roll);
  const held = roll.total >= focus.dc;
  if (held) ctx.revert(undo, focus.tokenId);
  const key = focus.sd ? 'logFocusOk' : 'logConcSaveOk';
  const i18n = held && msg.i18n ? { ...msg.i18n, key } : msg.i18n;
  finishLine(ctx, msg, roll, { text: msg.text, i18n }, done);
  if (held) announceRefocus(ctx, sheet, focus);
}

/** Offene (nicht zurückgenommene) Schadenseinträge dieses Wurfs (an der Figur bzw. an allen). */
export function appliedDamage(
  { db, advId }: { db: Db; advId: string },
  messageId: string,
  tokenId?: string,
): string[] {
  return (
    db
      .prepare(
        `SELECT * FROM messages WHERE adventure_id = ? AND hp IS NOT NULL
         AND json_extract(hp, '$.source') = ?`,
      )
      .all(advId, messageId) as Row[]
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
  const { roll } = again(old.roll);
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
  const before = msg.attack;
  const fresh = again(msg.roll, before && note.as && !before.damage ? note.damage : undefined);
  const { roll } = fresh;
  const attack =
    before && note.as
      ? reevaluateAttack({ db, advId }, before, roll, { ...note, as: note.as }, rng, fresh.damage)
      : null;
  const reactions = attack ? newReactions(ctx, msg, attack, roll, note.as) : msg.reactions;
  db.prepare('UPDATE messages SET roll = ?, attack = ?, reactions = ? WHERE id = ?').run(
    JSON.stringify(roll),
    attack ? JSON.stringify(attack) : null,
    reactions ? JSON.stringify(reactions) : null,
    msg.id,
  );
  done();
  const message = { ...msg, roll, attack, reactions };
  rooms.broadcastMessage(advId, message);
  settleMarks({ db, rooms, advId }, message, before);
  if ((!note.onHit && !note.hitEffect) || !attack || !before) return;
  const missed = turnedMiss(before, attack);
  if (missed.length) ctx.unstrike(msg.id, missed);
  // Zusatzwirkung nur für Ziele, die erst der neue Wurf trifft.
  const hitBefore = new Set(damagedTargets(before).map((x) => x.tokenId));
  const targets = damagedTargets(attack).filter((x) => !hitBefore.has(x.tokenId));
  if (targets.length) ctx.rider({ ...message, attack: { ...attack, targets } }, note);
}

/**
 * Angebote passend zum neuen Ergebnis. Der Gegenzauber hängt nicht am Wurf, und wer den Angriff schon
 * auf 0 abgewehrt hat, darf ihn weiter umlenken, solange er trifft.
 */
export function newReactions(
  ctx: Pick<LuckCtx, 'reactions'>,
  msg: Message,
  attack: NonNullable<Message['attack']>,
  roll: RollResult,
  as: string | undefined,
): Message['reactions'] {
  const strike = { attack, roll, hidden: msg.hidden, label: msg.text };
  const fresh = attackOffers(ctx.reactions(), strike, as);
  const others = (msg.reactions?.offers ?? []).filter(
    (o) =>
      o.spell === 'counterspell' ||
      (o.spell === 'redirect' &&
        attack.targets.some(
          (x) =>
            x.tokenId === o.tokenId &&
            x.outcome !== 'miss' &&
            partsTotal(targetParts(attack, x)) === 0,
        )),
  );
  const offers = [...others, ...fresh];
  if (!offers.length && !msg.reactions) return null;
  return { ...(as && offers.length ? { caster: as } : {}), ...msg.reactions, offers };
}
