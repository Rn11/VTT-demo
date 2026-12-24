import {
  EMPTY_COMBAT,
  MAX_COMBATANTS,
  MAX_COMPANIONS,
  MAX_SUMMONS,
  SUMMONS,
  formationOffsets,
  rollDice,
  canSummon,
  companionForms,
  summonCount,
  summonDef,
  summonEndsWithCombat,
  withoutCombatant,
  type ClientMessage,
  type Combat,
  type Combatant,
  type Rng,
  type SummonKey,
  type Token,
  type TokenSummon,
  nameUnknown,
  INITIATIVE_LABEL,
} from '@vtt/shared';
import { newTokenKnowledge } from './knowledge';
import { newId } from './db';
import { editionOf, getOne, parseJson, toCharacter, toScene, toToken } from './repo';
import { linkedTokens } from './hplink';
import { releasePortrait } from './portrait';
import { ActionError } from './actions';
import { casterKeyOf } from './buffs';
import { createMonsterSheet, findEntry, spawnMonster, type CompendiumCtx } from './compendium';
import { saveCombat, sortCombatants } from './combat';
import { stampTurn } from './combatGroups';
import type { ConditionCtx } from './conditions';
import type { Viewer } from './visibility';
import { owns } from './standIn';

/**
 * Beschwörungen und Begleiter (shared/summons.ts) auf dem Server: Figuren neben den Wirker
 * setzen, dem Spieler übergeben, in den Kampf einreihen und wieder entfernen (Dauer, Konzentration,
 * 0 TP, Entlassen). Spieler sehen nie, wer eine Figur beschworen hat (visibility.ts).
 */

export type SummonMessage = Extract<
  ClientMessage,
  { type: `summon.${string}` | `companion.${string}` }
>;
type CastMessage = Extract<ClientMessage, { type: 'summon.cast' }>;

export interface SummonCtx extends ConditionCtx {
  viewer: Viewer;
  activeSceneId: string | null;
  compendium: CompendiumCtx;
  /** Sprecher prüfen (Spieler nur eigene Bögen), Name zurück. */
  speaker: (as: string) => string | null;
  /** Aktion/Bonusaktion und Zauberplatz verbuchen (nach allen Prüfungen). */
  spend: () => void;
  /** Konzentration beginnen (beendet die alte samt ihrer Beschwörungen). */
  concentrate: (as: string, spell: string, messageId: string, hidden: boolean) => void;
  /** Wirk-Nachricht ins Protokoll, gibt ihre ID zurück. */
  announce: (label: string, characterName: string | null, hidden: boolean) => string;
  rng: Rng;
}

const isGm = (ctx: SummonCtx) => ctx.viewer.role === 'gm';

function loadCombat(ctx: ConditionCtx): Combat {
  const row = ctx.db.prepare('SELECT combat FROM adventures WHERE id = ?').get(ctx.advId) as
    { combat: string } | undefined;
  return { ...EMPTY_COMBAT, ...parseJson<Partial<Combat>>(row?.combat, {}) };
}

/** Figur des Wirkers auf der aktiven Szene (Sprecher = Bogen oder – SL – Figur). */
function casterToken(ctx: SummonCtx, as: string): Token {
  const tok = getOne(ctx.db, 'tokens', toToken, as, ctx.advId);
  const found =
    tok && tok.sceneId === ctx.activeSceneId
      ? tok
      : linkedTokens(ctx.db, ctx.advId, as).find((t) => t.sceneId === ctx.activeSceneId);
  if (!found) throw new ActionError('summonNoToken');
  return found;
}

/** Gestalt prüfen: Spieler nur die Liste des Zaubers, SL jedes Monster. */
function checkForm(ctx: SummonCtx, key: SummonKey, entryId: string | undefined): string | null {
  const { forms } = summonDef(editionOf(ctx), key);
  if (forms.length === 0) return null;
  if (!entryId || (!isGm(ctx) && !forms.includes(entryId))) throw new ActionError('summonForm');
  return entryId;
}

/** Positionen rund um den Wirker (Feld des Wirkers bleibt frei). */
function positionsAround(ctx: SummonCtx, caster: Token, count: number) {
  const scene = getOne(ctx.db, 'scenes', toScene, caster.sceneId, ctx.advId);
  const step = (scene?.gridSize ?? 50) * Math.max(1, caster.size);
  const maxX = scene?.mapWidth ?? Infinity;
  const maxY = scene?.mapHeight ?? Infinity;
  return formationOffsets(count + 1, 'cluster')
    .slice(1)
    .map((o) => ({
      x: Math.min(Math.max(Math.round(caster.x + o.dx * step), 0), maxX),
      y: Math.min(Math.max(Math.round(caster.y + o.dy * step), 0), maxY),
    }));
}

function writeSummon(ctx: ConditionCtx, tokenId: string, summon: TokenSummon): void {
  ctx.db.prepare('UPDATE tokens SET summon = ? WHERE id = ?').run(JSON.stringify(summon), tokenId);
  const tok = getOne(ctx.db, 'tokens', toToken, tokenId, ctx.advId);
  if (tok) ctx.rooms.broadcastEntity(ctx.advId, 'token', tok);
}

/** Erzeugte Figur ohne Bogen (Spirituelle Waffe). */
function spawnWeapon(
  ctx: SummonCtx,
  caster: Token,
  at: { x: number; y: number },
  look: { owner: string | null; hidden: boolean; lang?: string },
) {
  const lang = look.lang;
  const id = newId();
  const name = lang === 'en' ? 'Spiritual Weapon' : 'Spirituelle Waffe';
  ctx.db
    .prepare(
      'INSERT INTO tokens (id, adventure_id, scene_id, name, asset_id, color, x, y, size, hidden, owner_player_id, knowledge) VALUES (?, ?, ?, ?, NULL, ?, ?, ?, 1, ?, ?, ?)',
    )
    .run(
      id,
      ctx.advId,
      caster.sceneId,
      name,
      caster.color,
      at.x,
      at.y,
      look.hidden ? 1 : 0,
      look.owner,
      newTokenKnowledge(ctx.db, ctx.advId, { ownerPlayerId: look.owner }),
    );
  return { tokenId: id, characterId: null as string | null, name };
}

/** Gruppen-Initiative: W20 + GE-Modifikator der Gestalt. */
function groupInitiative(
  ctx: SummonCtx,
  entryId: string | null,
  first: { tokenId: string; name: string },
  hidden: boolean,
) {
  const dex = (entryId && findEntry(ctx.db, ctx.advId, entryId)?.monster?.abilities[1]) || 10;
  const mod = Math.floor((dex - 10) / 2);
  const roll = rollDice(`1d20${mod < 0 ? mod : `+${mod}`}`, ctx.rng);
  ctx.post({
    kind: 'roll',
    text: INITIATIVE_LABEL,
    roll,
    hidden,
    sceneId: ctx.activeSceneId,
    characterName: first.name,
    who: { speaker: first.tokenId },
    target: null,
  });
  return roll.total;
}

/** Läuft ein Kampf, stoßen die Beschworenen dazu: eigene Gruppen-Initiative oder hinter dem Wirker. */
function joinCombat(
  ctx: SummonCtx,
  spawned: { tokenId: string; characterId: string | null; name: string }[],
  opts: { key: SummonKey; casterKey: string; entryId: string | null; hidden: boolean },
): void {
  const combat = loadCombat(ctx);
  if (!combat.active || spawned.length === 0) return;
  const follow = SUMMONS[opts.key].initiative === 'caster';
  const init = follow ? null : groupInitiative(ctx, opts.entryId, spawned[0]!, opts.hidden);
  const added: Combatant[] = spawned.map((s) => ({
    id: newId(),
    name: s.name.slice(0, 60),
    tokenId: s.tokenId,
    characterId: s.characterId,
    hidden: opts.hidden,
    initiative: init,
    effects: [],
    ...(follow ? { follows: opts.casterKey } : {}),
  }));
  const combatants = sortCombatants([...combat.combatants, ...added]);
  saveCombat(ctx.db, ctx.rooms, ctx.advId, { ...combat, combatants });
}

export function castSummon(ctx: SummonCtx, msg: CastMessage): void {
  const name = ctx.speaker(msg.as);
  const edition = editionOf(ctx);
  if (!canSummon(edition, msg.summon)) throw new ActionError('summonForm');
  const def = summonDef(edition, msg.summon);
  const entryId = checkForm(ctx, msg.summon, msg.entryId);
  const entry = entryId ? findEntry(ctx.db, ctx.advId, entryId) : null;
  if (entryId && entry?.kind !== 'monster') throw new ActionError('notAMonster');
  const count = summonCount(msg.summon, entry?.monster?.cr ?? '0', msg.use?.slot);
  if (count === 0) throw new ActionError('summonForm');
  const caster = casterToken(ctx, msg.as);
  const combat = loadCombat(ctx);
  if (combat.active && combat.combatants.length + count > MAX_COMBATANTS)
    throw new ActionError('tooManyCombatants');
  // Obergrenze je Abenteuer, auch außerhalb des Kampfs (sonst unbegrenzt Figuren und Bögen).
  if (summonTokens(ctx).length + count > MAX_SUMMONS) throw new ActionError('tooManySummons');
  const casterKey = casterKeyOf(ctx, msg.as);
  const hidden = isGm(ctx) && Boolean(msg.hidden);
  ctx.spend();
  const messageId = ctx.announce(msg.label, name, hidden);
  // Konzentration: alte endet (samt deren Beschwörungen). Sonst ersetzt neu Gewirktes das alte.
  if (def.concentration) ctx.concentrate(msg.as, msg.label, messageId, hidden);
  else clearSummons(ctx, casterKey, (s) => s.key === msg.summon);
  const summon: TokenSummon = { key: msg.summon, caster: casterKey, rounds: def.rounds };
  const tokenHidden = hidden || caster.hidden;
  // Verdeckt: Figur und Bogen bleiben bei der SL (Spieler sähen sonst den Bogen des Monsters).
  const owner = tokenHidden ? null : caster.ownerPlayerId;
  const spawned = positionsAround(ctx, caster, count).map((at) => {
    const s = entryId
      ? spawnMonster(ctx.compendium, {
          entryId,
          sceneId: caster.sceneId,
          ...at,
          hidden: tokenHidden,
          assetId: null,
          lang: msg.lang,
          ownerPlayerId: owner,
          color: caster.color,
        })
      : spawnWeapon(ctx, caster, at, { owner, hidden: tokenHidden, lang: msg.lang });
    writeSummon(ctx, s.tokenId, summon);
    return s;
  });
  joinCombat(ctx, spawned, { key: msg.summon, casterKey, entryId, hidden: tokenHidden });
}

function summonTokens(ctx: ConditionCtx): Token[] {
  return (
    ctx.db
      .prepare('SELECT * FROM tokens WHERE adventure_id = ? AND summon IS NOT NULL')
      .all(ctx.advId) as Record<string, unknown>[]
  ).map(toToken);
}

/** Kampfeinträge einer Figur entfernen (Zug geht an den Nächsten). */
function dropCombatant(ctx: ConditionCtx, tokenId: string): void {
  const combat = loadCombat(ctx);
  const gone = combat.combatants.filter((c) => c.tokenId === tokenId);
  if (!gone.length) return;
  const rest = gone.reduce((state, c) => withoutCombatant(state, c.id), combat);
  saveCombat(ctx.db, ctx.rooms, ctx.advId, stampTurn(combat, rest));
}

/** Beschworene Figur entfernen: Figur, ihr erzeugter Bogen und Kampfeintrag fallen weg. */
export function removeSummon(ctx: ConditionCtx, tok: Token): void {
  // Erst aus dem Kampf: Ohne Figur wüsste die Leiste nicht mehr, ob ihr Name bekannt ist.
  dropCombatant(ctx, tok.id);
  ctx.db.prepare('DELETE FROM tokens WHERE id = ?').run(tok.id);
  ctx.rooms.broadcastRemove(ctx.advId, 'token', tok.id);
  if (tok.characterId) {
    const sheet = getOne(ctx.db, 'characters', toCharacter, tok.characterId, ctx.advId);
    ctx.db.prepare('DELETE FROM characters WHERE id = ?').run(tok.characterId);
    ctx.rooms.broadcastRemove(ctx.advId, 'character', tok.characterId);
    releasePortrait(ctx, sheet?.portrait);
  }
  ctx.post({
    kind: 'system',
    text: `${tok.name} verschwindet.`,
    i18n: { key: 'logSummonGone', params: { name: tok.name } },
    roll: null,
    hidden: tok.hidden,
    // Figur ist schon gelöscht.
    sceneId: tok.sceneId,
    who: { name: nameUnknown(tok) },
    characterName: null,
    target: null,
  });
}

/** Beschwörungen eines Wirkers entfernen, die `which` erfüllen. */
export function clearSummons(
  ctx: ConditionCtx,
  caster: string,
  which: (s: TokenSummon) => boolean = () => true,
): void {
  for (const tok of summonTokens(ctx))
    if (tok.summon?.caster === caster && which(tok.summon)) removeSummon(ctx, tok);
}

/** Konzentration endet: deren Beschwörungen verschwinden. */
export function clearConcentrationSummons(ctx: ConditionCtx, caster: string): void {
  const edition = editionOf(ctx);
  clearSummons(ctx, caster, (s) => summonDef(edition, s.key).concentration);
}

/**
 * Zugbeginn des Wirkers: Runden herunterzählen, Abgelaufenes verschwindet.
 * true = eine Konzentrations-Beschwörung lief ab (Konzentration endet).
 */
export function tickSummons(ctx: ConditionCtx, caster: string): boolean {
  let concentrationExpired = false;
  for (const tok of summonTokens(ctx)) {
    const s = tok.summon!;
    if (s.caster !== caster || s.rounds === null) continue;
    if (s.rounds > 1) {
      writeSummon(ctx, tok.id, { ...s, rounds: s.rounds - 1 });
      continue;
    }
    concentrationExpired ||= summonDef(editionOf(ctx), s.key).concentration;
    removeSummon(ctx, tok);
  }
  return concentrationExpired;
}

/**
 * Spielzeit vergeht (gametime.ts): Beschwörungen mit Dauer altern um `rounds` Runden.
 * Liefert Wirker, deren Konzentrations-Beschwörung dabei abgelaufen ist.
 */
export function elapseSummons(ctx: ConditionCtx, rounds: number): string[] {
  const expired: string[] = [];
  for (const tok of summonTokens(ctx)) {
    const s = tok.summon!;
    if (s.rounds === null) continue;
    if (s.rounds > rounds) {
      writeSummon(ctx, tok.id, { ...s, rounds: s.rounds - rounds });
      continue;
    }
    if (summonDef(editionOf(ctx), s.key).concentration && s.caster) expired.push(s.caster);
    removeSummon(ctx, tok);
  }
  return expired;
}

/** Kampfende: Beschwörungen von höchstens 1 Minute (Spirituelle Waffe) laufen ab. */
export function endCombatSummons(ctx: ConditionCtx): void {
  for (const tok of summonTokens(ctx))
    if (summonEndsWithCombat(tok.summon!)) removeSummon(ctx, tok);
}

/** Beschworene Kreaturen verschwinden bei 0 TP (Begleiter bleiben liegen). */
export function dropFallenSummons(ctx: ConditionCtx): void {
  for (const tok of summonTokens(ctx)) if (tok.hp !== null && tok.hp <= 0) removeSummon(ctx, tok);
}

/** Spieler: nur eigene Figur bzw. eigener Bogen. */
function requireOwn(ctx: SummonCtx, owner: string | null): void {
  if (!isGm(ctx) && !owns(ctx.viewer, owner)) throw new ActionError('forbidden');
}

function addCompanion(ctx: SummonCtx, msg: Extract<SummonMessage, { type: 'companion.add' }>) {
  const { db, advId } = ctx;
  const parent = getOne(db, 'characters', toCharacter, msg.characterId, advId);
  if (!parent || (!isGm(ctx) && !owns(ctx.viewer, parent.ownerPlayerId)))
    throw new ActionError('notFound', { what: 'character' });
  if (parent.companionOf) throw new ActionError('summonForm');
  if (!isGm(ctx) && !companionForms(editionOf(ctx)).includes(msg.entryId))
    throw new ActionError('summonForm');
  const n = db
    .prepare('SELECT COUNT(*) AS n FROM characters WHERE adventure_id = ? AND companion_of = ?')
    .get(advId, parent.id) as { n: number };
  if (Number(n.n) >= MAX_COMPANIONS) throw new ActionError('tooManyCompanions');
  const sheet = createMonsterSheet(ctx.compendium, {
    entryId: msg.entryId,
    lang: msg.lang,
    ownerPlayerId: parent.ownerPlayerId,
    companionOf: parent.id,
  });
  // Steht der Charakter auf der aktiven Szene, kommt der Begleiter gleich daneben.
  const home = linkedTokens(db, advId, parent.id).find((t) => t.sceneId === ctx.activeSceneId);
  if (!home) return;
  const [at] = positionsAround(ctx, home, 1);
  const id = newId();
  db.prepare(
    'INSERT INTO tokens (id, adventure_id, scene_id, name, asset_id, color, x, y, size, hidden, owner_player_id, character_id, knowledge) VALUES (?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?)',
  ).run(
    id,
    advId,
    home.sceneId,
    sheet.name,
    home.color,
    at!.x,
    at!.y,
    sheet.size,
    home.hidden ? 1 : 0,
    parent.ownerPlayerId,
    sheet.characterId,
    newTokenKnowledge(db, advId, parent),
  );
  ctx.compendium.syncTokens(sheet.characterId, id);
}

function removeCompanion(ctx: SummonCtx, id: string): void {
  const { db, advId } = ctx;
  const c = getOne(db, 'characters', toCharacter, id, advId);
  if (!c?.companionOf) throw new ActionError('notFound', { what: 'character' });
  requireOwn(ctx, c.ownerPlayerId);
  for (const t of linkedTokens(db, advId, c.id)) {
    dropCombatant(ctx, t.id);
    db.prepare('DELETE FROM tokens WHERE id = ?').run(t.id);
    ctx.rooms.broadcastRemove(advId, 'token', t.id);
  }
  db.prepare('DELETE FROM characters WHERE id = ?').run(c.id);
  ctx.rooms.broadcastRemove(advId, 'character', c.id);
  releasePortrait(ctx, c.portrait);
}

export function handleSummon(ctx: SummonCtx, msg: SummonMessage): void {
  switch (msg.type) {
    case 'summon.cast':
      castSummon(ctx, msg);
      return;
    case 'summon.dismiss': {
      const tok = getOne(ctx.db, 'tokens', toToken, msg.tokenId, ctx.advId);
      if (!tok || (!isGm(ctx) && !owns(ctx.viewer, tok.ownerPlayerId)))
        throw new ActionError('notFound', { what: 'token' });
      if (!tok.summon) throw new ActionError('notASummon');
      removeSummon(ctx, tok);
      return;
    }
    case 'companion.add':
      addCompanion(ctx, msg);
      return;
    case 'companion.remove':
      removeCompanion(ctx, msg.id);
      return;
  }
}
