import {
  NO_REACTION,
  REACTION_LEVEL,
  bestView,
  canCut,
  canDeflect,
  canRedirect,
  cellsBetween,
  combatantOf,
  computeAc,
  freeSlots,
  hasStyle,
  hasUncannyDodge,
  isReady,
  isRealSpell,
  metersPerCell,
  parryBonus,
  ownSupply,
  raging,
  reactionSpellItem,
  slotKey,
  withGraze,
  type AttackResult,
  type Character,
  type Combat,
  type Message,
  type MessageReactions,
  type ReactionSpell,
  type RealSpell,
  type RollResult,
  type Scene,
  type SheetItem,
  type Token,
} from '@vtt/shared';
import { ActionError, type NewMessage } from './actions';
import type { CasterCtx } from './casterFeatures';
import type { ConditionCtx } from './conditions';
import type { Db } from './db';
import { speakerCombatant, spendFor, unsneaked, type EconomyCtx } from './economy';
import type { Hand } from './handDice';
import { turnedMiss, undoHitEffect } from './hitEffect';
import { getAdventure, getOne, toCharacter, toMessage, toToken } from './repo';
import { markSlotTurn } from './slotTurn';
import { spendForRoll, type UsesCtx } from './uses';
import { visibilityContext, visibleEntity, visibleMessage, type Viewer } from './visibility';
import { settleMarks } from './weaponMastery';

/**
 * Gemeinsames aller Reaktionen (reactions.ts): Wer darf, wer sieht wen, bezahlen, speichern, melden.
 */

export interface ReactionCtx {
  db: Db;
  advId: string;
  activeSceneId: string | null;
  combat: Combat;
}

/** Nur in derselben Kampfrunde und im D&D-Bogen. */
const TEMPLATE = 'dnd5e';

/** Wer welches Merkmal beherrscht; in fremder Gestalt nur, was ihr eigener Text hergibt. */
const FEATURE: Readonly<Record<Exclude<ReactionSpell, RealSpell>, (c: Character) => boolean>> = {
  protection: (c) => !c.form && hasStyle(c, 'protection') && computeAc(c).shield !== null,
  dodge: (c) => !c.form && hasUncannyDodge(c),
  parry: (c) => parryBonus(c) !== null,
  deflect: (c) => !c.form && canDeflect(c),
  redirect: (c) => !c.form && canRedirect(c),
  cutAttack: (c) => !c.form && canCut(c),
  cutDamage: (c) => !c.form && canCut(c),
};

/** Merkmal, bzw. Zauber samt Platz oder eigener Nutzung. */
function prepared(c: Character, spell: ReactionSpell): boolean {
  if (!isRealSpell(spell)) return FEATURE[spell](c);
  const it = reactionSpellItem(c.items, spell);
  if (!it) return false;
  if (spell === 'rebuke' && !isReady(c, it)) return false;
  if (ownUse(spell, it)) return true;
  return ownSupply(c, it)
    ? it.uses === null || it.uses > 0
    : freeSlots(c.values, REACTION_LEVEL[spell]).length > 0;
}

/** Höllischer Tadel aus dem Volk („1/Tag“): zahlt mit der eigenen Nutzung statt einem Platz. */
export const ownUse = (spell: RealSpell, it: SheetItem): boolean =>
  spell === 'rebuke' && it.uses !== null && it.uses > 0;

/** Darf die Figur jetzt so reagieren? Liefert ihren Bogen. */
export function reactor(ctx: ReactionCtx, t: Token, spell: ReactionSpell): Character | null {
  if (!t.characterId || t.hp === 0) return null;
  const sheet = getOne(ctx.db, 'characters', toCharacter, t.characterId, ctx.advId);
  if (!sheet || sheet.templateId !== TEMPLATE) return null;
  if (!prepared(sheet, spell)) return null;
  // Im Kampfrausch zaubert niemand.
  if (isRealSpell(spell) && raging(sheet)) return null;
  const c = combatantOf(ctx.combat, t);
  if (!c || c.surprised) return null;
  // Das Zurückwerfen gehört zur schon bezahlten Reaktion.
  if (c.reaction && spell !== 'redirect') return null;
  const conditions = [...t.conditions, ...sheet.conditions];
  return conditions.some((x) => NO_REACTION.includes(x)) ? null : sheet;
}

export const offer = (ctx: ReactionCtx, spell: ReactionSpell, t: Token, sheet: Character) => ({
  spell,
  tokenId: t.id,
  name: t.name,
  owner: sheet.ownerPlayerId,
  round: ctx.combat.round,
});

/** Sieht die Figur den Angreifer? Spieler zusätzlich nur, was ihnen die Karte zeigt. */
export function sees(
  ctx: ReactionCtx,
  scene: Scene,
  tokens: Token[],
  t: Token,
  sheet: Character,
  foes: readonly Token[],
): boolean {
  if (bestView(scene, tokens, [t], foes) === 'none') return false;
  if (!sheet.ownerPlayerId) return true;
  const viewer: Viewer = { role: 'player', playerId: sheet.ownerPlayerId, name: '' };
  const vis = visibilityContext(scene.id, scene, () => tokens);
  return foes.some((f) => visibleEntity(viewer, 'token', f, vis));
}

export const metersBetween =
  (scene: { gridSize: number } & Parameters<typeof metersPerCell>[0]) =>
  (a: Token, b: Token): number =>
    Math.round(cellsBetween(a, b, scene.gridSize) * metersPerCell(scene) * 10) / 10;

/** Bogen eines Sprechers (Bogen- oder Figuren-ID). */
export function sheetOf(ctx: Pick<ReactionCtx, 'db' | 'advId'>, as: string): Character | null {
  const id = getOne(ctx.db, 'tokens', toToken, as, ctx.advId)?.characterId ?? as;
  return getOne(ctx.db, 'characters', toCharacter, id, ctx.advId) ?? null;
}

export interface CastCtx extends ReactionCtx {
  /** Echte Würfel für den Wurf dieser Reaktion. */
  hand?: Hand | undefined;
  viewer: Viewer;
  econ: EconomyCtx;
  uses: UsesCtx;
  cond: ConditionCtx;
  commitCombat: (c: Combat) => void;
  /** `asGm`: Der Auslöser liest Verdecktes nicht mit. */
  post: (m: NewMessage, asGm?: boolean) => Message;
  broadcast: (m: Message) => void;
  /** Unterbrochener Zauber hat schon gewirkt (Schlaf): zurücknehmen. */
  uncast: (messageId: string) => void;
  /** Angriffe und Rettungswürfe, die eine Reaktion auslöst. */
  strikes: () => CasterCtx;
}

export interface CastRequest {
  messageId: string;
  tokenId: string;
  spell: ReactionSpell;
  slot?: number | undefined;
  /** Neues Ziel beim Zurückwerfen. */
  targetId?: string | undefined;
  lang?: 'de' | 'en' | undefined;
}

export const expired = (): never => {
  throw new ActionError('reactionExpired');
};

export function loadMessage(ctx: CastCtx, id: string): Message {
  const row = ctx.db
    .prepare('SELECT * FROM messages WHERE id = ? AND adventure_id = ?')
    .get(id, ctx.advId);
  const msg = row ? toMessage(row as Record<string, unknown>) : null;
  if (!msg || !visibleMessage(ctx.viewer, msg))
    throw new ActionError('notFound', { what: 'message' });
  return msg;
}

/** Womit dieser Reaktionszauber gleich bezahlt wird: Grad, und ob ein Zauberplatz weg ist. */
export function plannedSlot(
  sheet: Character,
  spell: RealSpell,
  wanted?: number,
): { level: number; paid: boolean } {
  const min = REACTION_LEVEL[spell];
  const it = reactionSpellItem(sheet.items, spell);
  if (it && usesOwn(sheet, spell, it, wanted)) return { level: min, paid: false };
  const free = freeSlots(sheet.values, min);
  const pick = free.find((x) => x.level === wanted) ?? free[0];
  if (!pick) throw new ActionError('noSpellSlot');
  return { level: pick.level, paid: true };
}

/** Eigener Vorrat statt Zauberplatz? Wer einen Grad wählt, will den Platz ausgeben. */
const usesOwn = (c: Character, spell: RealSpell, it: SheetItem, wanted?: number): boolean =>
  ownSupply(c, it) || (wanted === undefined && ownUse(spell, it));

/** Reaktionszauber bezahlen: Nutzung des Monsters („3/Tag“), sonst Zauberplatz. Gibt den Grad zurück. */
export function payReaction(
  ctx: CastCtx,
  sheet: Character,
  spell: RealSpell,
  wanted?: number,
): number {
  const min = REACTION_LEVEL[spell];
  const it = reactionSpellItem(sheet.items, spell);
  if (!it || !usesOwn(sheet, spell, it, wanted)) return spendSlot(ctx, sheet, min, wanted);
  return spendForRoll(ctx.uses, sheet.id, { item: it.name }) ?? min;
}

/**
 * Zauberplatz ab Mindestgrad abbuchen (gewünschter Grad, sonst niedrigster freier). Unabhängig von
 * Grad/Nutzungen des Bogeneintrags, die der Spieler selbst setzen kann.
 */
function spendSlot(ctx: CastCtx, sheet: Character, min: number, wanted?: number): number {
  const free = freeSlots(sheet.values, min);
  const pick = free.find((x) => x.level === wanted) ?? free[0];
  if (!pick) throw new ActionError('noSpellSlot');
  const values = markSlotTurn(ctx.uses, sheet, {
    ...sheet.values,
    [slotKey(pick.level)]: pick.left - 1,
  });
  ctx.db
    .prepare('UPDATE characters SET data = ? WHERE id = ? AND adventure_id = ?')
    .run(JSON.stringify(values), sheet.id, ctx.advId);
  ctx.uses.broadcastCharacter(sheet.id);
  return pick.level;
}

/** Name des Reagierenden; verdeckte Figur der SL bleibt für Spieler namenlos. */
export const reactorName = (t: Token): string => (t.hidden ? '?' : t.name);

export interface Applied {
  msg: Message;
  reactions: MessageReactions;
  tok: Token;
  sheet: Character;
  spent: Combat;
}

export function store(ctx: CastCtx, msg: Message): void {
  ctx.db
    .prepare('UPDATE messages SET attack = ?, reactions = ? WHERE id = ? AND adventure_id = ?')
    .run(
      msg.attack ? JSON.stringify(msg.attack) : null,
      msg.reactions ? JSON.stringify(msg.reactions) : null,
      msg.id,
      ctx.advId,
    );
  ctx.broadcast(msg);
}

/** Verfehlt der Angriff doch, ist der Hinterhältige Angriff in diesem Zug wieder frei. */
function freeSneak(ctx: CastCtx, { features, extras }: AttackResult): void {
  if (!features || !extras?.some((x) => x.feature === 'sneak')) return;
  const combat = getAdventure(ctx.db, ctx.advId)?.combat ?? ctx.combat;
  const rogue = speakerCombatant({ ...ctx.econ, combat }, features.as);
  if (!rogue?.sneaked) return;
  const combatants = combat.combatants.map((x) => (x.id === rogue.id ? unsneaked(x) : x));
  ctx.commitCombat({ ...combat, combatants });
}

/** Ergebnis eines Angriffs geändert: Streifen und Marken ziehen nach. */
export function storeAttack(ctx: CastCtx, msg: Message, before: AttackResult): void {
  const lost = msg.attack?.targets.every((x) => x.outcome === 'miss') ?? false;
  const { extras, ...attack } = msg.attack ?? before;
  const next = {
    ...msg,
    attack: msg.attack ? withGraze(lost || !extras ? attack : { ...attack, extras }) : null,
  };
  store(ctx, next);
  if (lost) freeSneak(ctx, before);
  const combat = settleMarks(ctx.cond, next, before);
  if (combat) ctx.commitCombat(combat);
  const missed = turnedMiss(before, next.attack);
  const current = missed.length ? getAdventure(ctx.db, ctx.advId)?.combat : undefined;
  if (!current) return;
  const undone = undoHitEffect(ctx.cond, current, next.id, missed);
  if (undone !== current) ctx.commitCombat(undone);
}

export const notice = (
  text: string,
  key: string,
  params: Record<string, string>,
  hidden: boolean,
  about: string,
) => ({
  kind: 'system' as const,
  text,
  i18n: { key, params },
  roll: null,
  hidden,
  about,
  who: { name: about },
  characterName: null,
  target: null,
});

/** Angebote ohne die dieser Figur: Ihre Reaktion ist verbraucht. */
export const withoutToken = (r: MessageReactions, tokenId: string): MessageReactions['offers'] =>
  r.offers.filter((o) => o.tokenId !== tokenId);

/** Wurf einer Reaktion ins Protokoll (Probe, Abzugswürfel). */
export function postRoll(
  ctx: CastCtx,
  a: Pick<Applied, 'msg' | 'tok' | 'sheet'>,
  text: string,
  i18n: NewMessage['i18n'],
  roll: RollResult,
): void {
  // Eine verborgene Figur der SL bleibt namenlos: Ihren Wurf liest nur die SL.
  const secret = a.tok.hidden && a.sheet.ownerPlayerId === null;
  const entry: NewMessage = {
    kind: 'roll',
    text,
    i18n: i18n ?? null,
    roll,
    hidden: a.msg.hidden || secret,
    about: a.tok.id,
    characterName: a.sheet.name,
    who: { speaker: a.tok.id },
    target: null,
  };
  ctx.post(entry, secret);
}

/** Reaktion im Kampfstand abbuchen (wirft, wenn sie verbraucht ist). */
export const spendReaction = (ctx: CastCtx, tok: Token, sheet: Character): Combat =>
  spendFor(ctx.econ, combatantOf(ctx.combat, tok)!, 'reaction', sheet) ?? ctx.combat;
