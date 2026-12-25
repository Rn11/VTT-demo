import { setEdition } from './edition';
import { HandAsk, handSteps, throwDice, type Hand } from './handDice';
import { withHistory } from './history';
import { settleDaylight } from './daylight';
import { handleCrawl, type CrawlMessage } from './crawl';
import { blowScene, sweepClouds } from './wind';
import { checkFogSize, handleTravel, type TravelMessage } from './travel';
import { resetExplored } from './explored';
import { randomInt } from 'node:crypto';
import {
  effectiveHpMax,
  exhaustedExpression,
  exhaustionHpClamp,
  ABILITY_ROLL_EXPRESSION,
  ASI_ABILITIES,
  ChargenError,
  buildCharacter2024,
  SdChargenError,
  InvChargenError,
  MB_ABILITY_KEYS,
  MB_ABILITY_ROLL_EXPRESSION,
  MB_CLASSES,
  MB_TEMPLATE,
  MbChargenError,
  COC_STATS,
  DG_STATS,
  buildInvestigator,
  eduRollExpression,
  foldLineTicks,
  enteredRegions,
  buildMorkBorg,
  rollInvLuck,
  rollMbName,
  rollMorkBorg,
  SD_ABILITY_ROLL_EXPRESSION,
  buildShadowdark,
  rollShadowdark,
  buildCharacter,
  scoresFromRoll,
  type RollResult,
  CodedError,
  isPdfAsset,
  type AssetKind,
  WHISPER_GM,
  type ErrorEntity,
  loseAim,
  type Combat,
  type Combatant,
  type DamageType,
  DiceError,
  PLAYER_ACTIONS,
  requiredRight,
  haltedByPause,
  hasRight,
  normalizeOwnRights,
  normalizeRights,
  SENSES,
  applyHpChange,
  applyDefense,
  attackD20,
  SHADOWDARK_TEMPLATE,
  isMb,
  saveAbilityOf,
  targetDamage,
  TOKEN_HP_MAX,
  parseDice,
  EMPTY_FOG,
  FOG_MAX_SHAPES,
  fullRect,
  regridTerrain,
  withFogCells,
  cellSpec,
  cellCenter,
  cellsOfPairs,
  type CellGrid,
  type Fog,
  type ClientMessage,
  type Message,
  type QuickRoll,
  type SheetItem,
  type Scene,
  type Wall,
  type Door,
  MAX_DOORS,
  MAX_WALLS,
  wallsFromPolyline,
  withTop,
  movementWalls,
  withDoorSettings,
  crossesWall,
  combatTurnKey,
  resumesTurn,
  dedupePath,
  pathCrossesWall,
  isRevealed,
  damagedTargets,
  type AttackRider,
  type OnHitEffect,
  type Rng,
  type HpLogTarget,
  type Token,
  type Character,
  consumeHelp,
  heightOf,
  isAirborne,
  isFlying,
  mountable,
  onCarrier,
  playerMoves,
  acAfterUpdate,
  ATTUNE_MAX,
  attunedCount,
  itemRollList,
  BUFFS,
  canAct,
  canShake,
  incapacitates,
  buffMaxTargets,
  buffRollTerm,
  REST_SECONDS,
  keepPrepared,
  hasStaleSecret,
  keepSecrets,
  withoutPrepKeys,
  ragedExpression,
  rageTerm,
  consumeStagger,
  discipleBonus,
  fistOf,
  isStaggered,
  sacredTerm,
  strengthAttack,
  addMark,
  isOnTurn,
  isSapped,
  MAGE_ARMOR_KEY,
  combineAdvantage,
  expressionAdvantage,
  withAdvantage,
  weaponByLabel,
  type SaveResult,
  type ItemUse,
  type ActionCost,
  editionMark,
  rulesOf,
  isPotion,
  slotKey,
  spellSlots,
  effectTerm,
  checkField,
  turnMembers,
  isMapless,
  layoutZones,
  needsMap,
} from '@vtt/shared';
import {
  effectsOf,
  endTurnEffects,
  handleEffect,
  turnEffects,
  withEffects,
  type EffectMessage,
} from './effects';
import {
  audioAssets,
  handleAudio,
  isAudioMessage,
  playGroupMood,
  playSceneMood,
  refreshSceneAudio,
} from './audio';
import type { Db } from './db';
import { sendSheetLog, undoSheetStep, withSheetLog } from './sheetLog';
import { newId, tx } from './db';
import {
  getAdventure,
  toAdventure,
  toEncounter,
  getAssetRow,
  getOne,
  toCharacter,
  toHandout,
  toNote,
  toPlayer,
  toScene,
  toToken,
  uniquePlayerName,
  type AdventureRow,
} from './repo';
import { adoptPortrait, releasePortrait } from './portrait';
import type { Conn, Rooms } from './rooms';
import type { Viewer } from './visibility';
import { messageAudience, sceneOfFigure, type MessageScope } from './audience';
import { endsTurn, handleCombat, saveCombat, type CombatMessage } from './combat';
import {
  cancelDrag,
  countMove,
  opportunityMessage,
  opportunityThreats,
  overLimit,
  planMove,
  planClimb,
  planMount,
} from './movement';
import { planSpend, speakerCombatant, type EconomyCtx } from './economy';
import { spokenLanguage } from './languages';
import { planRelease } from './standard';
import { applyHitEffect, dropGrips, knownEffects, sheetEffect, undoHitEffect } from './hitEffect';
import { heldBy, dragAlong, liftGrappled, type Push } from './maneuver';
import {
  carrierFor,
  announceCarriers,
  carryAlong,
  dismount,
  leaveCarrier,
  liftAlong,
  mount,
  planRide,
  resendRiders,
  ridersOn,
} from './carry';
import { followRenames } from './refRename';
import {
  arrive,
  enterPit,
  pitStop,
  takePassage,
  thrust,
  touchDown,
  type PassageCtx,
  type PitStop,
} from './passages';
import { lastMove, popMove, recordMove, refundMove } from './moveHistory';
import { handleTable, type TableMessage } from './tables';
import { handleClock, type ClockMessage } from './clocks';
import { advanceTime, handleTime, type TimeMessage } from './gametime';
import { handleFood } from './meals';
import { carryTorch, handleTorch, planLight, type TorchMessage } from './torches';
import { handleDeck, type DeckMessage } from './decks';
import { arriveDue, handleEncounter, type EncounterCtx, type EncounterMessage } from './encounters';
import { handlePrefab, type PrefabMessage } from './prefabs';
import { paidTurn, readScroll } from './scroll';
import { dropFallenSummons, handleSummon, removeSummon } from './summons';
import {
  dressToken,
  dropBareForm,
  handleForm,
  revertForm,
  undressToken,
  type FormCtx,
} from './forms';
import {
  changedLooks,
  editShownLook,
  setLooks,
  showBase,
  switchLook,
  syncCombatName,
} from './looks';
import { handleReward, type RewardMessage } from './rewards';
import { handOverTokens } from './tokenOwner';
import { placeEntry, renameFolder } from './folders';
import { dropLorePlayer, handleLore, type LoreMessage } from './lore';
import { handleHouseRule, type HouseRuleMessage } from './houseRules';
import { handlePlayerNote, type PlayerNoteMessage } from './playerNotes';
import { handleJournal, type JournalMessage } from './journal';
import {
  linkedTokens,
  sheetHasField,
  sheetNumber,
  tempOrNull,
  syncTokensFromSheet as syncSheetTokens,
} from './hplink';
import { handleDrawing, type DrawingMessage } from './drawings';
import { handleDarkZone, type DarkZoneMessage } from './darkzones';
import {
  auraSaveTerm,
  climbHits,
  moveHits,
  travelHits,
  planArea,
  removeArea,
  stillHits,
  turnHitsAt,
  turnTokens,
  areaSpot,
  moveArea,
  sweepHits,
  dropAreas,
  type AreaHit,
} from './areas';
import { handleLoot, type LootMessage } from './loot';
import { handleOffer, refreshOffers, type OfferMessage } from './offers';
import { handleShop, type ShopMessage } from './shops';
import { handleSafety, type SafetyMessage } from './safety';
import { handleSheetTemplate, knownTemplate, type SheetTemplateMessage } from './sheetTemplates';
import { handlePlan, handleQuest, runStep, type PlanMessage, type QuestMessage } from './plan';
import { handleProp, type PropMessage } from './props';
import { handleLight, type LightMessage } from './lights';
import { handleMapGroup, type MapGroupMessage } from './mapGroup';
import { handleCalendar, type CalendarMessage } from './calendar';
import { handlePin, type PinMessage } from './pins';
import { unlinkHandout } from './pinHandouts';
import { dropAnswer, handleSchedule, type ScheduleMessage } from './schedule';
import { moveMany, pasteTokens } from './tokenGroup';
import { saveZones, settleZones, zoneLanding } from './zones';
import { handleUnidentified } from './unidentified';
import { handleParty, type PartyMessage } from './party';
import {
  handleRegion,
  moveOrigin,
  springTrap,
  springTraps,
  triggerRegions,
  turnOnRegions,
  type RegionMessage,
  type TriggerCtx,
} from './regions';
import { handleSceneCopy } from './sceneCopy';
import { dissolveSingleFloor, handleFloor, type FloorMessage } from './floors';
import { deleteMacros, handleMacro, type MacroMessage } from './macros';
import { handlePointer, type PointerMessage } from './pointers';
import { buildStage, turnStagePage } from './stage';
import { handleScreen } from './tableScreen';
import { bookOf, handleCompendium, type CompendiumMessage } from './compendium';
import { combatantFor, planOffhand, settleMarks, spendMarks, useMastery } from './weaponMastery';
import { markSlotTurn } from './slotTurn';
import { attacker, recklessNow, resolveAttack } from './attack';
import { handleMob, type MobCtx } from './mob';
import { tokenDefense } from './damage';
import { handleKnowledge, keepUnknown, newTokenKnowledge, noteUnknown } from './knowledge';
import { deathAfterHp, exhaustionDeath, mayCountDeath, rollDeathSave } from './deathsave';
import {
  canRevert,
  changesSince,
  hasChanges,
  hpLogTarget,
  hpSnapshot,
  rememberHpUndo,
  revertChanges,
  undoHp,
} from './hpUndo';
import { sheetHpChange, tokenHpChange, trackTypedHp, type TypedHpCtx } from './typedHp';
import {
  announceLuck,
  luckHolder,
  noteReroll,
  lapseOffers,
  offerReroll,
  ownerSees,
  type RerollNote,
  spendLuck,
  withoutNewLuck,
} from './reroll';
import { changePercent, improveParty, percentRolled, planPercent } from './percent';
import { declareAttack, defendAttack, type DuelCtx } from './percentCombat';
import { declareManeuver } from './percentManeuver';
import { settleWoundCheck, woundAfterHp } from './wounds';
import { planRetreat, treat } from './treat';
import { afterSanityLoss, handleMadness } from './madness';
import { afterStress, handleBond } from './bonds';
import { passDyingRound, resettleAid, sdAfterHp, sdAfterTyped, stabilize } from './sdDying';
import { castSpellCheck, recast, type CastCtx } from './sdMagic';
import { bookSettled, setAutoHp } from './booking';
import { mbAttack, mbDefend, mbOmen, mbSacrifice, mbStrike } from './mbCombat';
import { mbImproveParty, mbUse } from './mbGifts';
import {
  checkMorale,
  mbAfterHp,
  mbMayDie,
  mbMoraleAfter,
  mbPassRound,
  mbTakeRest,
  type MbHit,
} from './mbBroken';
import { mbNoteApplied, mbWearArmor } from './mbDamage';
import { applyHeal, planHeal, shareHeal, type GiveHeal } from './heal';
import { castPower, retryPower, type PowerCtx } from './mbPower';
import { requestCheck, rollChecks } from './checks';
import { handleDoor } from './doors';
import { handleGadget } from './gadgets';
import { handleUse, pressPlates } from './levers';
import type { AttemptCtx, ChestTrapCtx } from './attempt';
import { buffTargets, castSpell, GM_SERVER, npcTargets, rollSaves, type RolledSaves } from './save';
import { applyBuff, buffsOf, casterKeyOf } from './buffs';
import { giveBardic } from './bardic';
import {
  feedRageByAttack,
  rageAfterHp,
  requireCalm,
  strike,
  useFeature,
  type FeatureCtx,
} from './classFeatures';
import { dimSacred, sacredAfterHp } from './sacredWeapon';
import { boost, breakTurning, destroyedTargets, useCaster, type CasterCtx } from './casterFeatures';
import { cureWithHeal, planCure } from './cure';
import { planSleep, putToSleep, wakeCountered } from './sleep';
import { shakeAwake } from './wake';
import { empowerOffer, planMeta, type CastExtras, type MetaMessage } from './metamagic';
import { catchFall, mayCatch } from './featherfall';
import { dropFallers, heightIsBorne, heldAloft, stepOff, type Fallen } from './airfall';
import { markRecharge, spendResist } from './legendary';
import { requireSettledId, rollCounterSave } from './counterspell';
import { castReaction, passReaction, costsSlot, reactionsFor } from './reactions';
import type { CastCtx as ReactCtx } from './reactionCore';
import { withRebukes } from './rebuke';
import {
  applyFailedSaves,
  setSheetCondition,
  setTokenCondition,
  type ConditionCtx,
  endFragile,
} from './conditions';
import {
  concentrationDamage,
  endReadied,
  holdsReadied,
  noteConcentrationEffects,
  concentrationKeyFor,
  dropFocus,
  endConcentrationFor,
  startConcentration,
  syncConcentration,
} from './concentration';
import {
  hitDieCharacter,
  partyCharacterIds,
  prepareCharacter,
  landCharacter,
  tomeCharacter,
  restCharacter,
  planUse,
  isSheetSpell,
  spendForRoll,
} from './uses';
import { handleLevelUp } from './levelup';
import { settleOwnRules, withoutMarker } from './ownRules';
import { raiseBuilt } from './startLevel';
import { actingEyes, actingIds, owns, releaseStandIn, setAbsence } from './standIn';
import { standsFast } from './lastStand';
import { regenerateTurn, stopRegeneration } from './regeneration';
import { isMagicSource, traitEdge, type TraitEdge } from './traits';

export class ActionError extends CodedError {}

/** Höchstzahl eigener Charaktere je Spieler (Schutz vor vollgemüllter Datenbank). */
export const CHARACTER_MAX_PER_PLAYER = 20;

interface Ctx {
  db: Db;
  rooms: Rooms;
  conn: Conn;
  adv: AdventureRow;
}

/** Höchstgröße eines Charakterbogens (Werte bzw. eigene Felder, als JSON). */
export const SHEET_MAX_CHARS = 64_000;
/** Höchstzahl gespeicherter Werte je Bogen. */
export const SHEET_MAX_FIELDS = 300;
/** Farbe für vom Bogen gesetzte NSC-Figuren (ohne Spielerfarbe). */
const PLACED_TOKEN_COLOR = '#8a8f98';

const deny = (): never => {
  throw new ActionError('forbidden');
};
const notFound = (what: ErrorEntity): never => {
  throw new ActionError('notFound', { what });
};

function requireAsset(ctx: Ctx, id: string, kind: AssetKind) {
  const a = getAssetRow(ctx.db, id);
  if (!a || a.adventureId !== ctx.adv.id || a.kind !== kind)
    notFound(kind === 'pdf' ? 'file' : kind);
  return a!;
}

/** Handouts zeigen ein Bild oder eine PDF. */
const requireHandoutAsset = (ctx: Ctx, id: string) =>
  requireAsset(ctx, id, isPdfAsset(id) ? 'pdf' : 'image');

function requirePlayer(ctx: Ctx, id: string | null): void {
  if (id === null) return;
  const r = ctx.db
    .prepare('SELECT 1 FROM players WHERE id = ? AND adventure_id = ?')
    .get(id, ctx.adv.id);
  if (!r) notFound('player');
}

/** Baut ein UPDATE nur für die übergebenen Felder. */
function update(db: Db, table: string, id: string, fields: Record<string, unknown>): void {
  const entries = Object.entries(fields).filter(([, v]) => v !== undefined);
  if (entries.length === 0) return;
  const sql = `UPDATE ${table} SET ${entries.map(([k]) => `${k} = ?`).join(', ')} WHERE id = ?`;
  db.prepare(sql).run(...(entries.map(([, v]) => v) as (string | number | null)[]), id);
}

export function sheetJson(value: unknown): string {
  const json = JSON.stringify(value);
  if (json.length > SHEET_MAX_CHARS) throw new ActionError('sheetTooLarge');
  return json;
}

const bool = (v: boolean | undefined) => (v === undefined ? undefined : v ? 1 : 0);

/**
 * Name, unter dem gesprochen bzw. gewürfelt wird: ein Charakter (Spieler nur eigene)
 * oder – nur für die Spielleitung – eine Figur, z. B. ein Monster.
 */
function speakerName(ctx: Ctx, speakerId: string | null | undefined): string | null {
  if (!speakerId) return null;
  const v = ctx.conn.viewer;
  const c = getOne(ctx.db, 'characters', toCharacter, speakerId, ctx.adv.id);
  if (c) {
    if (v.role === 'player' && !owns(v, c.ownerPlayerId)) deny();
    return c.name;
  }
  if (v.role === 'gm') {
    const tok = getOne(ctx.db, 'tokens', toToken, speakerId, ctx.adv.id);
    if (tok) return tok.name || null;
  }
  return notFound('character');
}

export type NewMessage = Omit<
  Message,
  'id' | 'createdAt' | 'authorId' | 'authorName' | 'audience'
> &
  MessageScope;

/** Flüster-Empfänger prüfen: nur Spieler dieses Abenteuers oder die Spielleitung. */
function whisperRecipients(ctx: Ctx, to: string[] | undefined): string[] | null {
  if (!to || to.length === 0) return null;
  const ids = [...new Set(to)];
  for (const id of ids) {
    if (id === WHISPER_GM) continue;
    const row = ctx.db
      .prepare('SELECT 1 FROM players WHERE id = ? AND adventure_id = ?')
      .get(id, ctx.adv.id);
    if (!row) notFound('player');
  }
  return ids;
}

/** Was eine Nachricht braucht: Absender statt ganzer Verbindung (auch der Server selbst schreibt). */
type MessageCtx = Omit<Ctx, 'conn'> & { conn: Pick<Conn, 'viewer'> };

/** Empfängerkreis (frisch gelesen: die Aktion kann Szenen oder Spieler geändert haben). */
function audienceOf(ctx: MessageCtx, scope: MessageScope): Message['audience'] {
  const { db, rooms, adv } = ctx;
  const active = getAdventure(db, adv.id)?.activeSceneId ?? null;
  return messageAudience(db, adv.id, scope, rooms.sceneResolver(adv.id), active);
}

/** `asGm`: Nachricht gilt als vom Spielleiter (verdeckte Systemmeldungen sieht dann nur er). */
function addMessage(ctx: MessageCtx, m: NewMessage, asGm = false): Message {
  const v = ctx.conn.viewer;
  const { sceneId, about, who, author, ...content } = m;
  const draft: Message = {
    ...content,
    // Geflüstertes ist schon gezielt adressiert.
    audience: m.whisperTo ? null : audienceOf(ctx, { sceneId, about }),
    id: newId(),
    createdAt: Date.now(),
    authorId: asGm || v.role === 'gm' ? 'gm' : v.playerId,
    authorName: v.role === 'gm' || !asGm ? v.name : 'Spielleitung',
    ...author,
  };
  const msg = noteUnknown(ctx.db, ctx.adv.id, draft, who);
  ctx.db
    .prepare(
      'INSERT INTO messages (id, adventure_id, kind, author_id, author_name, character_name, text, roll, target, hidden, created_at, i18n, whisper_to, attack, save, reactions, check_req, audience, image, hp, masked, language, heal) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    )
    .run(
      msg.id,
      ctx.adv.id,
      msg.kind,
      msg.authorId,
      msg.authorName,
      msg.characterName,
      msg.text,
      msg.roll ? JSON.stringify(msg.roll) : null,
      msg.target,
      msg.hidden ? 1 : 0,
      msg.createdAt,
      msg.i18n ? JSON.stringify(msg.i18n) : null,
      msg.whisperTo ? JSON.stringify(msg.whisperTo) : null,
      msg.attack ? JSON.stringify(msg.attack) : null,
      msg.save ? JSON.stringify(msg.save) : null,
      msg.reactions ? JSON.stringify(msg.reactions) : null,
      msg.check ? JSON.stringify(msg.check) : null,
      msg.audience ? JSON.stringify(msg.audience) : null,
      msg.image ?? null,
      msg.hp ? JSON.stringify(msg.hp) : null,
      msg.masked ? JSON.stringify(msg.masked) : null,
      msg.language ? JSON.stringify(msg.language) : null,
      msg.heal ? JSON.stringify(msg.heal) : null,
    );
  ctx.rooms.broadcastMessage(ctx.adv.id, msg);
  trimMessagesSometimes(ctx.db, ctx.adv.id);
  return msg;
}

/**
 * Gewürfelte Rettungen verteilen; Misserfolg setzt den Zustand, im Kampf mit Dauer und
 * Wiederholung am Zugende.
 */
function conditionCtxOf(ctx: Ctx): ConditionCtx {
  return { db: ctx.db, rooms: ctx.rooms, advId: ctx.adv.id, post: (m) => addMessage(ctx, m) };
}

/** Meldungen über Gegner kommen von der SL, auch wenn ein Spieler sie auslöst (Absender liest mit). */
function asGmCtx(ctx: Ctx): ConditionCtx {
  return { ...conditionCtxOf(ctx), post: (m) => addMessage(ctx, m, true) };
}

/** Bereitgehaltene Aktion auslösen; ein Zauber ist verloren, wenn die Konzentration brach. */
function planReleaseChecked(
  ctx: Ctx,
  econ: EconomyCtx,
  as: string | null | undefined,
  label: string | undefined,
) {
  const release = planRelease(econ, as);
  // Nur genau der bereitgehaltene Schnellwurf (sonst ginge ein anderer Zauber ohne Platz).
  if (label?.trim() !== release.readied.label) throw new ActionError('notReadied');
  if (release.readied.spell && !holdsReadied(conditionCtxOf(ctx), as))
    throw new ActionError('readyLost');
  return release;
}

/** Versteck endet: Zustand „versteckt“ vom Bogen bzw. der Figur nehmen. */
function revealAttacker(cctx: ConditionCtx, as: string): void {
  const ch = getOne(cctx.db, 'characters', toCharacter, as, cctx.advId);
  if (ch) setSheetCondition(cctx, ch.id, 'hidden', false);
  else setTokenCondition(cctx, as, 'hidden', false);
}

/** Würfelquelle des Servers (W1…Wn). */
const serverRng: Rng = (sides) => randomInt(1, sides + 1);

/** Figur bearbeitet: weniger TP = Schaden (Konzentrationswurf), Zustände abgleichen. */
function tokenConcentration(
  ctx: Ctx,
  before: Token,
  msg: { hp?: number | null; conditions?: unknown },
  /** Eigene TP, falls dabei die Gestalt endete. */
  own?: number | null,
): void {
  const cc = conditionCtxOf(ctx);
  if (msg.conditions) syncConcentration(cc, before.characterId ?? before.id);
  if (typeof msg.hp !== 'number' || before.hp === null || msg.hp >= before.hp) return;
  concentrationDamage(cc, before.id, before.hp - msg.hp, own ?? msg.hp, serverRng);
  endByDamage(ctx, before.id);
  endGrips(ctx, before.id, own ?? msg.hp);
}

/** Bogen bearbeitet: gesunkene TP = Schaden (Konzentrationswurf), Zustände abgleichen. */
function sheetConcentration(
  ctx: Ctx,
  before: Character,
  hp: unknown,
  conditions: boolean,
  /** Eigene TP, falls dabei die Gestalt endete. */
  own?: number | null,
): void {
  const cc = conditionCtxOf(ctx);
  if (conditions) syncConcentration(cc, before.id);
  const old = sheetNumber(before.values['hp']);
  const now = sheetNumber(hp);
  if (old === null || now === null || now >= old) return;
  concentrationDamage(cc, before.id, old - now, own ?? now, serverRng);
  endByDamage(ctx, before.id);
  endGrips(ctx, before.id, own ?? now);
}

function finishSaves(ctx: Ctx, updated: RolledSaves): void {
  settleSaves(ctx, updated);
  if (updated.message.save?.auto) applySaveDamage(ctx, updated);
}

/** Zauberfläche, Falle: Schaden nach dem Rettungswurf sofort abziehen (Abwehr rechnet hpDelta ein). */
function applySaveDamage(ctx: Ctx, { message, rolled }: RolledSaves): void {
  const { save, roll } = message;
  if (!save || !roll) return;
  const gm: Conn = { ...ctx.conn, viewer: SERVER_GM };
  for (const x of rolled) {
    const amount = targetDamage(roll.total, save, x) ?? 0;
    if (amount <= 0) continue;
    runAction(ctx.db, ctx.rooms, gm, {
      type: 'token.hpDelta',
      ids: [x.tokenId],
      delta: -Math.min(amount, TOKEN_HP_MAX),
      source: message.id,
      ...(save.damageType ? { damageType: save.damageType } : {}),
    });
  }
  // Konzentration kann dabei geendet haben: Kampfstand neu lesen.
  const fresh = getAdventure(ctx.db, ctx.adv.id);
  if (fresh) ctx.adv = { ...ctx.adv, combat: fresh.combat };
}

/** Zauberflächen treffen: je Figur ein Rettungswurf im Protokoll; NSC würfeln sofort. */
function applyAreaHits(ctx: Ctx, list: readonly AreaHit[]): void {
  const { db, rooms } = ctx;
  const advId = ctx.adv.id;
  for (const hit of list) {
    // Ein früherer Treffer kann Figur oder Fläche entfernt haben.
    if (!stillHits({ db, advId }, hit)) continue;
    const { area, effect, token } = hit;
    const saveCtx = {
      db,
      advId,
      activeSceneId: token.sceneId,
      viewer: GM_SERVER,
      combat: ctx.adv.combat,
    };
    const { roll, save } = castSpell(
      saveCtx,
      {
        ...effect,
        targetIds: [token.id],
        magic: isMagicSource({ db, advId }, area.caster, area.name),
      },
      serverRng,
    );
    const name = area.hidden ? '?' : area.name;
    const msg = addMessage(ctx, {
      kind: roll ? 'roll' : 'chat',
      text: name,
      i18n: { key: 'logArea', params: { name, token: token.name } },
      roll,
      save: { ...save, auto: true, source: area.castId },
      hidden: rooms.combatantSecret(advId, { hidden: false, tokenId: token.id }),
      sceneId: token.sceneId,
      about: token.id,
      who: { token: token.id },
      characterName: null,
      target: null,
    });
    const updated = rollSaves(saveCtx, msg.id, npcTargets(saveCtx, save.targets), serverRng);
    if (updated) finishSaves(ctx, updated);
  }
}

/** Nach Zugwechsel bzw. Bewegung: Wirkung der Zauberflächen auslösen. */
function triggerAreas(
  db: Db,
  rooms: Rooms,
  conn: Conn,
  find: (c: { db: Db; advId: string; combat: Combat }) => AreaHit[],
): void {
  const adv = getAdventure(db, conn.adventureId);
  if (!adv) return;
  const list = find({ db, advId: adv.id, combat: adv.combat });
  if (list.length) applyAreaHits({ db, rooms, conn: { ...conn, viewer: SERVER_GM }, adv }, list);
}

/** Zugbeginn: wiederkehrende Fallen unter den Figuren am Zug auslösen. */
function triggerTurnTraps(db: Db, rooms: Rooms, conn: Conn): void {
  const adv = getAdventure(db, conn.adventureId);
  if (!adv) return;
  const ctx: Ctx = { db, rooms, conn: { ...conn, viewer: SERVER_GM }, adv };
  for (const t of turnTokens({ db, advId: adv.id, combat: adv.combat })) {
    const sc = getOne(db, 'scenes', toScene, t.sceneId, adv.id);
    if (sc) turnOnRegions(regionTriggers(ctx, sc), sc, t);
  }
}

/** Zugende: Flächen mit diesem Auslöser treffen, solange der alte Zug noch läuft. */
function endTurnAreas(ctx: Ctx, combat: Combat): Combat {
  const { db, rooms, adv } = ctx;
  const list = turnHitsAt({ db, advId: adv.id, combat }, 'end');
  if (!list.length) return combat;
  // Treffer lesen und ändern den gespeicherten Stand (Zustände, Konzentration).
  saveCombat(db, rooms, adv.id, combat);
  const conn = { ...ctx.conn, viewer: SERVER_GM };
  applyAreaHits({ db, rooms, conn, adv: { ...adv, combat } }, list);
  return getAdventure(db, adv.id)?.combat ?? combat;
}

/** Untote zerstören: Figuren auf 0 TP (ohne TP: Zustand „tot“); liefert ihre IDs. */
function destroyFailed(ctx: Ctx, source: string, save: SaveResult, failed: string[]): string[] {
  const doomed = destroyedTargets({ db: ctx.db, advId: ctx.adv.id }, save, failed);
  for (const t of doomed) {
    if (t.hp === null) {
      setTokenCondition(conditionCtxOf(ctx), t.id, 'dead', true);
      continue;
    }
    const conn = { ...ctx.conn, viewer: SERVER_GM };
    const delta = -Math.min(t.hp + (t.hpTemp ?? 0), TOKEN_HP_MAX);
    runAction(ctx.db, ctx.rooms, conn, { type: 'token.hpDelta', ids: [t.id], delta, source });
  }
  // Der Tod kann Konzentration und damit den Kampfstand geändert haben.
  const fresh = doomed.length ? getAdventure(ctx.db, ctx.adv.id) : null;
  if (fresh) ctx.adv = { ...ctx.adv, combat: fresh.combat };
  return doomed.map((t) => t.id);
}

/**
 * Verletzt: Wer vertrieben war, flieht nicht länger; Lahmgelegte und Eingeschüchterte kommen zu
 * sich. `source`: Nachricht des Schadens (das Vertreiben bzw. der Treffer selbst zählt nicht).
 */
function endByDamage(ctx: Ctx, id: string, source?: string): void {
  const combat = getAdventure(ctx.db, ctx.adv.id)?.combat ?? ctx.adv.combat;
  const cc = conditionCtxOf(ctx);
  const calmed = breakTurning(cc, combat, id, source) ?? combat;
  const next = endFragile(cc, calmed, id, source) ?? calmed;
  if (next === combat) return;
  saveCombat(ctx.db, ctx.rooms, ctx.adv.id, next);
  ctx.adv = { ...ctx.adv, combat: next };
}

/** Auf 0 TP gefallen: Wen die Figur gepackt hielt, der ist frei. */
function endGrips(ctx: Ctx, id: string, hp: number | null): void {
  if (hp === null || hp > 0) return;
  const combat = getAdventure(ctx.db, ctx.adv.id)?.combat ?? ctx.adv.combat;
  const next = dropGrips(conditionCtxOf(ctx), combat, id);
  if (!next) return;
  saveCombat(ctx.db, ctx.rooms, ctx.adv.id, next);
  ctx.adv = { ...ctx.adv, combat: next };
}

/** Betäubender Schlag (2024) widerstanden: halbe Bewegungsrate, nächster Angriff mit Vorteil. */
function shakeSteadfast(ctx: Ctx, { message, rolled }: RolledSaves): void {
  const by = message.save?.until;
  const { db, rooms, adv } = ctx;
  if (!by || !adv.combat.active) return;
  const held = rolled.flatMap((x) => {
    const t = x.outcome === 'success' ? getOne(db, 'tokens', toToken, x.tokenId, adv.id) : null;
    return (t && combatantFor(adv.combat, t)) || [];
  });
  if (!held.length) return;
  const combat = held.reduce(
    (state, c) => addMark(state, c.id, { kind: 'shaken', by, src: message.id }),
    adv.combat,
  );
  saveCombat(db, rooms, adv.id, combat);
  ctx.adv = { ...ctx.adv, combat };
}

/** Kampfeinträge zu Figuren, im laufenden Kampf. */
const fightersOf = ({ db, adv }: Ctx, ids: readonly string[]): Combatant[] =>
  adv.combat.active
    ? ids.flatMap((id) => {
        const t = getOne(db, 'tokens', toToken, id, adv.id);
        return (t && combatantFor(adv.combat, t)) || [];
      })
    : [];

/** Taumelhieb: Der eine Rettungswurf mit Nachteil ist gewürfelt. */
function steadySaved(ctx: Ctx, rolled: RolledSaves['rolled']): void {
  const ids = fightersOf(
    ctx,
    rolled.map((x) => x.tokenId),
  ).map((c) => c.id);
  const combat = consumeStagger(ctx.adv.combat, new Set(ids));
  if (combat === ctx.adv.combat) return;
  saveCombat(ctx.db, ctx.rooms, ctx.adv.id, combat);
  ctx.adv = { ...ctx.adv, combat };
}

/** Irritieren: Im nächsten eigenen Zug nur bewegen, Aktion oder Bonusaktion. */
function dazeFailed(ctx: Ctx, failed: readonly string[]): void {
  const hit = fightersOf(ctx, failed);
  if (!hit.length) return;
  const combat = hit.reduce(
    (state, c) =>
      addMark(state, c.id, { kind: 'dazed', ...(isOnTurn(state, c) ? { fresh: true } : {}) }),
    ctx.adv.combat,
  );
  saveCombat(ctx.db, ctx.rooms, ctx.adv.id, combat);
  ctx.adv = { ...ctx.adv, combat };
}

function settleSaves(ctx: Ctx, saved: RolledSaves): void {
  const { db, rooms, adv } = ctx;
  const { activeSceneId, combat: state } = adv;
  const answer = { db, advId: adv.id, activeSceneId, combat: state };
  const updated = { ...saved, message: withRebukes(answer, saved.message, saved.rolled) };
  rooms.broadcastMessage(adv.id, updated.message);
  // Legendäre Resistenz verbraucht.
  if (updated.resisted.length) {
    const combat = spendResist(adv.combat, updated.resisted);
    saveCombat(db, rooms, adv.id, combat);
    ctx.adv = { ...ctx.adv, combat };
  }
  steadySaved(ctx, updated.rolled);
  const result = updated.message.save;
  if (result?.daze && !result.condition) dazeFailed(ctx, updated.failed);
  if (result?.buff && updated.failed.length) {
    // Verderben/Verlangsamen: Wirkung an misslungene Ziele, Wirker = Konzentration des Zaubers.
    const cc = conditionCtxOf(ctx);
    const caster = concentrationKeyFor(cc, updated.message.id);
    applyBuff(cc, caster, result.buff, updated.failed, updated.message.hidden, result.buffFactor);
  }
  if (result?.shaken) shakeSteadfast(ctx, updated);
  if (!result?.condition || updated.failed.length === 0) return;
  const condCtx = conditionCtxOf(ctx);
  const destroyed = destroyFailed(ctx, updated.message.id, result, updated.failed);
  const failed = updated.failed.filter((id) => !destroyed.includes(id));
  // Verdeckter Wurf: Zauber-/Angriffsname bleibt SL-Wissen, Effekt heißt neutral.
  // Zauberflächen bringen ihren Namen schon passend mit (muss zur Konzentration passen).
  const label = updated.message.hidden && !result.source ? '?' : updated.message.text;
  const before = ctx.adv.combat;
  // Der Schaden desselben Zaubers weckt nicht.
  const effect = result.fragile ? { cause: updated.message.id, ...result } : result;
  const combat = applyFailedSaves(condCtx, before, effect, label, failed);
  const castId = result.source ?? updated.message.id;
  noteConcentrationEffects(condCtx, castId, result.condition, failed);
  if (combat !== before) {
    saveCombat(db, rooms, adv.id, combat);
    ctx.adv = { ...ctx.adv, combat };
  }
  if (incapacitates(result)) loseFocus(ctx, failed);
}

/** Kampfunfähig: Die eigene Konzentration endet, wenn der Zustand wirklich eintrat. */
function loseFocus(ctx: Ctx, ids: readonly string[]): void {
  const struck = ids.filter((id) => {
    const t = getOne(ctx.db, 'tokens', toToken, id, ctx.adv.id);
    const effects = (t && combatantFor(ctx.adv.combat, t)?.effects) ?? [];
    return !!t && (!canAct(t.conditions) || canShake(t, effects));
  });
  dropFocus(conditionCtxOf(ctx), struck);
  const fresh = getAdventure(ctx.db, ctx.adv.id);
  if (fresh) ctx.adv = { ...ctx.adv, combat: fresh.combat };
}

/**
 * Zusatzwirkung eines Angriffs: getroffene Ziele bekommen einen Rettungswurf (eigene Nachricht
 * wie ein Zauber). Bei Angriffen der SL würfelt der Server NSC-Ziele sofort; Spieler würfeln
 * ihre Figuren selbst.
 */
function applyRider(
  ctx: Ctx,
  attackMsg: Message,
  as: string | null | undefined,
  rider: AttackRider,
  rng: Rng,
): void {
  const { db, adv, conn } = ctx;
  const hit = attackMsg.attack ? damagedTargets(attackMsg.attack).map((x) => x.tokenId) : [];
  if (hit.length === 0) return;
  const saveCtx = {
    db,
    advId: adv.id,
    activeSceneId: adv.activeSceneId,
    viewer: conn.viewer,
    combat: ctx.adv.combat,
  };
  const { roll, save } = castSpell(
    saveCtx,
    { ...rider, targetIds: hit, magic: isMagicSource(saveCtx, as, attackMsg.text) },
    rng,
  );
  const msg = addMessage(ctx, {
    kind: roll ? 'roll' : 'chat',
    text: attackMsg.text,
    roll,
    save,
    hidden: attackMsg.hidden,
    characterName: attackMsg.characterName,
    who: { speaker: attackMsg.masked?.includes('speaker') },
    sceneId: ctx.adv.activeSceneId,
    about: hit,
    target: null,
  });
  // Nur Angriffe der SL würfeln NSC sofort; bei Spielern würfelt die SL selbst (wie bei Zaubern).
  if (conn.viewer.role !== 'gm') return;
  const npcs = npcTargets(saveCtx, save.targets);
  if (npcs.length === 0) return;
  const gmCtx = { ...saveCtx, viewer: GM_SERVER };
  const updated = rollSaves(gmCtx, msg.id, npcs, rng);
  if (updated) finishSaves(ctx, updated);
}

/** Folge eines Treffers ohne Rettungswurf (umgestoßen, gepackt, vergiftet). */
function strikeEffect(
  ctx: Ctx,
  sent: Message,
  as: string | null | undefined,
  effect: OnHitEffect,
): void {
  const combat = applyHitEffect(asGmCtx(ctx), ctx.adv.combat, sent, as, effect);
  if (combat === ctx.adv.combat) return;
  saveCombat(ctx.db, ctx.rooms, ctx.adv.id, combat);
  ctx.adv = { ...ctx.adv, combat };
}

/** Auslösen von Regionen auf dieser Szene (Protokoll und Rettungswürfe als Spielleitung). */
function regionTriggers(ctx: Ctx, sc: Scene): TriggerCtx {
  return {
    db: ctx.db,
    rooms: ctx.rooms,
    advId: ctx.adv.id,
    // Szene der Region (SL kann auch auf einer Nebenszene einer aufgeteilten Gruppe ziehen).
    activeSceneId: sc.id,
    combat: ctx.adv.combat,
    rng: (sides: number) => randomInt(1, sides + 1),
    post: (m) => addMessage(ctx, m, true),
    finishSaves: (u) => finishSaves(ctx, u),
  };
}

/** Treppen und Stürze: Regionen auslösen, Schaden zieht die Spielleitung ab. */
function passageCtx(ctx: Ctx, sc: Scene): PassageCtx {
  return {
    ...regionTriggers(ctx, sc),
    hurt: (id, amount, source) => {
      runAction(
        ctx.db,
        ctx.rooms,
        { ...ctx.conn, viewer: SERVER_GM },
        { type: 'token.hpDelta', ids: [id], delta: -amount, source, damageType: 'bludgeoning' },
      );
      // Schaden kann den Kampfstand ändern (Konzentration); Fallen am Grund bauen darauf auf.
      const combat = getAdventure(ctx.db, ctx.adv.id)?.combat;
      if (combat) ctx.adv = { ...ctx.adv, combat };
    },
  };
}

/** Regionen auf dem Weg auslösen (Falle, Teleport); ein Teleport versetzt die Figur, sonst droht der Sturz. */
function enterRegions(
  ctx: Ctx,
  sc: Scene,
  t: Token,
  path: readonly { x: number; y: number }[],
  pit: PitStop | null,
): void {
  const passage = passageCtx(ctx, sc);
  if (pit) return enterPit(passage, sc, t, pit);
  const way = triggerRegions(passage, sc, t, path);
  const entered = enteredRegions(sc.regions, path, sc.gridSize);
  if (!way) return arrive(passage, sc.id, t, { entered, from: path[0]! });
  if (!pressPlates(passage, sc.id, t, entered)) takePassage(passage, sc, t, way);
}

/** So viele Protokolleinträge pro Abenteuer bleiben gespeichert (älteste fallen weg). */
export const MESSAGES_KEEP = 20_000;
/** Nur jede n-te neue Nachricht prüft das Limit (spart Arbeit bei normalem Spiel). */
const TRIM_EVERY = 200;
const sinceTrim = new Map<string, number>();

function trimMessagesSometimes(db: Db, adventureId: string): void {
  const n = (sinceTrim.get(adventureId) ?? 0) + 1;
  if (n < TRIM_EVERY) {
    sinceTrim.set(adventureId, n);
    return;
  }
  sinceTrim.delete(adventureId);
  trimMessages(db, adventureId);
}

/** Löscht alles außer den neuesten `keep` Nachrichten eines Abenteuers. Liefert die Anzahl gelöschter. */
export function trimMessages(db: Db, adventureId: string, keep = MESSAGES_KEEP): number {
  const r = db
    .prepare(
      `DELETE FROM messages WHERE adventure_id = ? AND rowid NOT IN (
         SELECT rowid FROM messages WHERE adventure_id = ? ORDER BY created_at DESC, rowid DESC LIMIT ?
       )`,
    )
    .run(adventureId, adventureId, keep);
  return Number(r.changes);
}

function nextFog(
  fog: Fog,
  msg: Extract<ClientMessage, { type: 'fog.update' }>,
  grid: CellGrid,
): Fog {
  let shapes = fog.shapes;
  if (msg.reset) shapes = msg.reset === 'reveal' ? [fullRect('reveal')] : [];
  if (msg.undo) shapes = shapes.slice(0, -1);
  if (msg.cells) {
    const spec = cellSpec(grid);
    const centers = cellsOfPairs(msg.cells.at).map((c) => cellCenter(c, spec));
    shapes = checkFogSize(withFogCells(shapes, msg.cells.op, spec, centers));
  }
  if (msg.add) {
    if (shapes.length >= FOG_MAX_SHAPES) throw new ActionError('tooManyFogShapes');
    const { op, points, brush } = msg.add;
    shapes = [...shapes, brush ? { op, points, brush } : { op, points }];
  }
  return { enabled: msg.enabled ?? fog.enabled, shapes };
}

function nextWalls(walls: Wall[], msg: Extract<ClientMessage, { type: 'walls.update' }>): Wall[] {
  let out = msg.clear ? [] : walls;
  if (msg.undo) out = out.slice(0, Math.max(0, out.length - msg.undo));
  if (msg.add || msg.addWalls) {
    const added = [...(msg.add ? [msg.add] : []), ...(msg.addWalls ?? [])].flatMap((line) =>
      wallsFromPolyline(line, msg.top),
    );
    if (out.length + added.length > MAX_WALLS) throw new ActionError('tooManyWalls');
    out = [...out, ...added];
  }
  const { setTop } = msg;
  if (setTop) {
    const same = (w: Wall) => setTop.wall.every((v, i) => w[i] === v);
    if (out.some(same)) out = out.map((w) => (same(w) ? withTop(w, setTop.top) : w));
  }
  return out;
}

function nextDoors(doors: Door[], msg: Extract<ClientMessage, { type: 'walls.update' }>): Door[] {
  let out = msg.clear ? [] : doors;
  if (msg.removeDoor !== undefined) out = out.filter((d) => d.id !== msg.removeDoor);
  if (msg.addDoor) {
    if (out.length >= MAX_DOORS) throw new ActionError('tooManyDoors');
    const [x1, y1, x2, y2] = msg.addDoor;
    const top = msg.top === undefined ? {} : { top: msg.top };
    const added = { id: newId(), x1, y1, x2, y2, open: false, ...top };
    const door = { ...added, kind: msg.doorKind, locked: msg.doorLocked };
    out = [...out, withDoorSettings(door, msg.doorSettings ?? {})];
  }
  return out;
}

/** Gespeicherte Würfe müssen gültige Ausdrücke sein. */
/** Würfe an Inventar/Fähigkeiten prüfen (Fehler wie bei Schnellwürfen). */
export function checkItemRolls(list: SheetItem[]): SheetItem[] {
  if (attunedCount(list) > ATTUNE_MAX) throw new ActionError('attuneLimit', { max: ATTUNE_MAX });
  checkQuickRolls(
    list.flatMap((i) => itemRollList(i).map((expression) => ({ label: i.name, expression }))),
  );
  return list;
}

export function checkQuickRolls(list: QuickRoll[]): QuickRoll[] {
  for (const q of list) {
    try {
      parseDice(q.expression);
    } catch (err) {
      if (err instanceof DiceError)
        throw new ActionError('quickRollInvalid', {
          ...err.params,
          label: q.label,
          reason: err.code,
        });
      throw err;
    }
  }
  return list;
}

/** Abgeschlossene Bewegungen einer Aktion mit ihrem Weg ab der jetzigen Stelle. */
function movesOf(
  db: Db,
  advId: string,
  msg: ClientMessage,
): { id: string; sceneId: string; path: { x: number; y: number }[] }[] {
  // Auf- und Absteigen versetzt die Figur wie ein Sprung: Es zählt, wo sie danach steht.
  if (msg.type === 'token.mount')
    return msg.ids.flatMap((id) => {
      const from = getOne(db, 'tokens', toToken, id, advId);
      if (!from) return [];
      return [from, ...ridersOn({ db, advId }, from)].map((t) => ({
        id: t.id,
        sceneId: t.sceneId,
        path: [{ x: t.x, y: t.y }],
      }));
    });
  const named = () => {
    if (msg.type === 'token.moveMany') return msg.moves;
    if (msg.type === 'token.move') return msg.drag ? [] : [msg];
    if (msg.type !== 'mapGroup.move') return [];
    // Figuren anderer Szenen zieht mapGroup.ts nicht mit.
    return msg.tokens.filter(
      ({ id }) => getOne(db, 'tokens', toToken, id, advId)?.sceneId === msg.sceneId,
    );
  };
  const all = named();
  // Getragene ziehen mit ihrem Träger, auch wenn sie selbst genannt sind (moveMany übergeht sie).
  const aboard = new Set(
    all.flatMap(({ id }) => {
      const t = getOne(db, 'tokens', toToken, id, advId);
      return t ? ridersOn({ db, advId }, t).map((r) => r.id) : [];
    }),
  );
  const moves = all.filter((m) => !aboard.has(m.id));
  return moves.flatMap(({ id, x, y, path }) => {
    const from = getOne(db, 'tokens', toToken, id, advId);
    if (!from) return [];
    const { sceneId } = from;
    const way = [{ x: from.x, y: from.y }, ...(path ?? []), { x, y }];
    // Zauberflächen treffen auch, wer auf der Figur sitzt.
    const riders = ridersOn({ db, advId }, from);
    return [
      { id, sceneId, path: way },
      ...riders.map((r) => ({
        id: r.id,
        sceneId,
        path: way.map((p) => ({ x: p.x + r.x - from.x, y: p.y + r.y - from.y })),
      })),
    ];
  });
}

/** Danach können Wind und Wolke zueinander finden. */
const OPENS_WAYS: ReadonlySet<string> = new Set([
  'door.toggle',
  'door.try',
  'door.update',
  'walls.update',
]);

const TURN_CHANGES: ReadonlySet<string> = new Set(['combat.start', 'combat.next', 'combat.delay']);

/** Läuft nur ein verschobener Zug weiter? Dann wirkt der Zugbeginn nicht noch einmal. */
function turnResumed(db: Db, advId: string): boolean {
  const adv = getAdventure(db, advId);
  return !!adv && resumesTurn(adv.combat);
}

export function handleAction(db: Db, rooms: Rooms, conn: Conn, msg: ClientMessage): void {
  // Lesen darf auch die Spieleransicht der SL, und zwar die Fassung des Spielers.
  if (conn.viewer.role === 'player' && conn.viewer.preview && msg.type !== 'sheet.log')
    throw new ActionError('previewReadOnly');
  for (const step of handSteps(db, conn, msg)) {
    try {
      // Der Zug endet: Wer bis jetzt nicht reagiert hat, tut es nicht mehr. Vorher buchen, solange
      // Resistenzen und Marken dieses Zugs noch gelten.
      const adv =
        TURN_CHANGES.has(msg.type) || msg.type === 'combat.end'
          ? getAdventure(db, conn.adventureId)
          : null;
      if (adv && endsTurn({ db, rooms, adv }, conn.viewer, msg)) bookOpen(db, rooms, conn, true);
      withSheetLog(db, conn, step.msg, () =>
        performAction(db, rooms, conn, step.msg, step.hand ? { hand: step.hand } : {}),
      );
      bookOpen(db, rooms, conn);
    } catch (err) {
      if (!(err instanceof HandAsk)) throw err;
      rooms.send(conn, err.ask);
    }
  }
}

/** Schaden und Heilung buchen, die jetzt feststehen; `force` = nicht länger auf Reaktionen warten. */
function bookOpen(db: Db, rooms: Rooms, conn: Conn, force = false): void {
  const { adventureId: advId } = conn;
  const gm: Conn = { ...conn, viewer: SERVER_GM };
  bookSettled(
    {
      db,
      rooms,
      advId,
      post: (m) => serverCtx(db, rooms, advId)?.post(m),
      // Wie ein Klick der SL: samt Sturz, Verlauf des Bogens und allen Folgen.
      run: (m) =>
        withSheetLog(db, gm, m, () => performAction(db, rooms, gm, m, { auto: true as const })),
    },
    force,
  );
}

function performAction(
  db: Db,
  rooms: Rooms,
  conn: Conn,
  msg: ClientMessage,
  extras: CastExtras = {},
): void {
  if (msg.type === 'plan.run') {
    const ctx = { db, rooms, advId: conn.adventureId, viewer: conn.viewer };
    runStep(ctx, msg, (m) => handleAction(db, rooms, conn, m));
    return;
  }
  const moves = movesOf(db, conn.adventureId, msg);
  const shifted = msg.type === 'area.move' ? areaSpot(db, conn.adventureId, msg.id) : null;
  const climber =
    msg.type === 'token.elevate' ? getOne(db, 'tokens', toToken, msg.id, conn.adventureId) : null;
  const climbers = climber ? [climber, ...ridersOn({ db, advId: conn.adventureId }, climber)] : [];
  const advId = conn.adventureId;
  const aloft = NO_FALLS.has(msg.type) ? [] : heldAloft({ db, advId });
  const falls: Fallen[] = [];
  const drop = (only?: ReadonlySet<string>) => dropUnheld(db, rooms, conn, aloft, only);
  /** Wer gerade gestürzt oder gelandet ist, fällt nicht noch einmal. */
  const isStillUp = ({ id }: Token): boolean => {
    const now = getOne(db, 'tokens', toToken, id, advId);
    return !!now && isFlying(now) && !falls.some((f) => f.id === id);
  };
  const before = msg.type === 'combat.next' ? getAdventure(db, advId)?.combat : undefined;
  const leaving = before?.active ? turnMembers(before) : [];
  followRenames({ db, rooms, advId, viewer: conn.viewer }, msg, () =>
    withHistory(db, rooms, conn, msg, () => {
      runAction(db, rooms, conn, msg, undefined, extras);
      settleOwnRules(db, advId, msg, (id) => {
        const c = getOne(db, 'characters', toCharacter, id, advId);
        if (c) rooms.broadcastEntity(advId, 'character', c);
      });
      falls.push(...drop());
      settleZones({ db, rooms, advId });
    }),
  );
  const stillUp = new Set(aloft.filter(isStillUp).map((t) => t.id));
  if (TURN_CHANGES.has(msg.type) && !turnResumed(db, conn.adventureId)) {
    const server = leaving.length ? serverCtx(db, rooms, advId) : null;
    if (server) endTurnEffects(server, leaving);
    startTurnEffects(db, rooms, conn);
    triggerAreas(db, rooms, conn, (c) => turnHitsAt(c, 'start'));
    triggerTurnTraps(db, rooms, conn);
  }
  const air = OPENS_WAYS.has(msg.type) ? serverCtx(db, rooms, conn.adventureId) : null;
  if (air) sweepClouds(air);
  if (shifted) triggerAreas(db, rooms, conn, (c) => sweepHits(c, shifted.id, shifted));
  for (const { id, sceneId, path } of moves)
    triggerAreas(db, rooms, conn, (c) => moveHits(c, id, sceneId, path));
  for (const t of climbers) triggerAreas(db, rooms, conn, (c) => climbHits(c, t.id, heightOf(t)));
  // Fallen und Zauberflächen können Fliegende vom Himmel holen.
  falls.push(...drop(stillUp));
  for (const f of falls)
    if (!moves.some((m) => m.id === f.id))
      triggerAreas(db, rooms, conn, (c) => climbHits(c, f.id, f.from));
}

/** Eigene Effekte der Figuren am Zug wirken (Schaden zieht die Spielleitung ab). */
function startTurnEffects(db: Db, rooms: Rooms, conn: Conn): void {
  const { adventureId: advId } = conn;
  const ctx = serverCtx(db, rooms, advId);
  const combat = getAdventure(db, advId)?.combat;
  if (!ctx || !combat) return;
  const gm = { ...conn, viewer: SERVER_GM };
  const changeHp = (id: string, delta: number, damageType?: DamageType) =>
    runAction(db, rooms, gm, { type: 'token.hpDelta', ids: [id], delta, damageType });
  // Vor dem Schaden dieses Zugbeginns: Der setzt erst die nächste Regeneration aus.
  regenerateTurn(ctx, combat, changeHp);
  turnEffects({ ...ctx, rng: serverRng, changeHp }, getAdventure(db, advId)?.combat ?? combat);
}

/** Zurücknehmen stellt einen früheren Stand her: Dabei stürzt niemand. */
const NO_FALLS: ReadonlySet<string> = new Set([
  'token.undoMove',
  'hp.undo',
  'history.undo',
  'history.redo',
]);

/** Wen seit `aloft` nichts mehr in der Luft hält, der stürzt (Meldungen und Schaden als SL). */
function dropUnheld(
  db: Db,
  rooms: Rooms,
  conn: Conn,
  aloft: readonly Token[],
  only?: ReadonlySet<string>,
): Fallen[] {
  const passage = (sc: Scene) => {
    const adv = getAdventure(db, conn.adventureId) ?? notFound('adventure');
    return passageCtx({ db, rooms, conn, adv }, sc);
  };
  return dropFallers({ db, advId: conn.adventureId }, aloft, passage, only);
}

/** Automatische Wirkungen (Zauberflächen) laufen im Namen der Spielleitung. */
const SERVER_GM: Conn['viewer'] = { role: 'gm', gmId: '', name: 'Spielleitung' };

/** Kontext ohne Verbindung: Ereignisse, die der Server selbst auslöst (abbrennende Fackeln). */
export function serverCtx(db: Db, rooms: Rooms, advId: string): ConditionCtx | null {
  const adv = getAdventure(db, advId);
  if (!adv) return null;
  const ctx = { db, rooms, conn: { viewer: SERVER_GM }, adv };
  return { db, rooms, advId, post: (m) => addMessage(ctx, m) };
}

/** Szene für Aktionen der SL: die der Figur, als die sie handelt, sonst die aktive. */
function gmSceneOf(db: Db, rooms: Rooms, adv: AdventureRow, msg: ClientMessage): string | null {
  const as = 'as' in msg && typeof msg.as === 'string' ? msg.as : null;
  if (!as) return adv.activeSceneId;
  const sceneOf = rooms.sceneResolver(adv.id);
  // Ein Bogen kann Figuren auf mehreren Szenen haben: dann entscheidet das erste Ziel.
  const targets =
    'targetIds' in msg
      ? msg.targetIds
      : msg.type === 'percent.attack' || msg.type === 'mb.attack'
        ? [msg.targetId]
        : msg.type === 'dice.roll'
          ? (msg.attack ?? msg.heal)?.targetIds
          : [];
  const near = targets?.[0] ? getOne(db, 'tokens', toToken, targets[0], adv.id)?.sceneId : null;
  return sceneOfFigure(db, adv.id, as, sceneOf, near ?? adv.activeSceneId) ?? adv.activeSceneId;
}

/** Darf ein Spieler das grundsätzlich? Zuschauer nie, sonst nach eigener Ausnahme bzw. Rechten der Gruppe. */
function checkPlayerRights(
  db: Db,
  adv: AdventureRow,
  viewer: Extract<Viewer, { role: 'player' }>,
  msg: ClientMessage,
): void {
  // Ein Tisch-Bildschirm meldet nur seine Größe, alles andere bleibt Zuschauern verwehrt.
  if (viewer.spectator && msg.type === 'screen.frame') return;
  if (viewer.spectator) throw new ActionError('spectatorReadOnly');
  if (!PLAYER_ACTIONS.has(msg.type)) deny();
  const right = requiredRight(msg);
  if (!right) return;
  const own = getOne(db, 'players', toPlayer, viewer.playerId, adv.id)?.rights;
  if (!hasRight(adv.rights, own, right)) throw new ActionError('rightDisabled');
}

/** Was Raster, Wände oder Zeichnungen braucht, gibt es in einer Szene ohne Karte nicht. */
function checkMap(db: Db, adv: AdventureRow, msg: ClientMessage): void {
  const placed = msg.type === 'area.cast' && msg.at !== undefined;
  const sceneId = placed ? adv.activeSceneId : sceneIdOf(msg);
  if (!sceneId || (!placed && !needsMap(msg.type))) return;
  if (isMapless(getOne(db, 'scenes', toScene, sceneId, adv.id))) throw new ActionError('needsMap');
}

const sceneIdOf = (msg: ClientMessage): string | null =>
  'sceneId' in msg && typeof msg.sceneId === 'string' ? msg.sceneId : null;

/** Spiel angehalten: Züge der Spieler ablehnen und ihre schon verschobenen Figuren zurücksetzen. */
function checkPause(db: Db, rooms: Rooms, conn: Conn, adv: AdventureRow, msg: ClientMessage): void {
  if (!adv.paused || !haltedByPause(msg)) return;
  const ids =
    msg.type === 'token.moveMany'
      ? msg.moves.map((m) => m.id)
      : msg.type === 'token.move'
        ? [msg.id]
        : [];
  for (const id of ids) {
    const t = getOne(db, 'tokens', toToken, id, adv.id);
    if (!t) continue;
    rooms.sendEntity(conn, 'token', t);
    resendRiders({ db, rooms, advId: adv.id }, conn, t);
  }
  throw new ActionError('gamePaused');
}

/** `groupScene`: Szene einer gemeinsam ziehenden Gruppe; gilt auch, wenn der Spieler einer Figur schon aufs nächste Stockwerk folgt. */
function runAction(
  db: Db,
  rooms: Rooms,
  conn: Conn,
  msg: ClientMessage,
  groupScene?: string | null,
  /** Vom Server selbst gesetzt (Metamagie, Schlaghagel), nie vom Client. */
  extras: CastExtras = {},
): void {
  const stored = getAdventure(db, conn.adventureId);
  if (!stored) return notFound('adventure');
  // Gruppe aufgeteilt: Für Spieler ist „aktive Szene“ immer die eigene (Rechte, Platzieren, Sicht).
  // SL handelt als Figur (`as` = Figur- oder Bogen-ID): Regeln gelten auf der Szene dieser Figur.
  const adv =
    conn.viewer.role === 'player'
      ? {
          ...stored,
          activeSceneId: groupScene ?? rooms.sceneOfPlayer(stored.id, conn.viewer.playerId),
        }
      : { ...stored, activeSceneId: gmSceneOf(db, rooms, stored, msg) };
  const isGm = conn.viewer.role === 'gm';
  const { hand } = extras;
  if (conn.viewer.role === 'player') {
    checkPlayerRights(db, adv, conn.viewer, msg);
    checkPause(db, rooms, conn, adv, msg);
  }
  const ctx: Ctx = { db, rooms, conn, adv };
  const playerId = conn.viewer.role === 'player' ? conn.viewer.playerId : null;
  /** Eigene Figuren und die der Vertretenen (für Bewegung und Reiten). */
  const eyes = conn.viewer.role === 'player' ? actingEyes(conn.viewer) : null;
  const mine = (owner: string | null) => owns(conn.viewer, owner);
  const advId = adv.id;

  const scene = (id: string) => getOne(db, 'scenes', toScene, id, advId) ?? notFound('scene');
  const econ = { db, advId, combat: adv.combat, isGm };
  const carry = { db, rooms, advId };
  /** Darf dieser Spieler die Figur ziehen (eigene oder das Reittier unter ihm)? */
  const mayMove = (t: Token) =>
    eyes !== null && playerMoves(t, eyes, scene(t.sceneId).gridSize, () => ridersOn(carry, t));
  /** Kampfstand speichern; spätere Schritte (Rettungen, Konzentration) bauen darauf auf. */
  const commitCombat = (next: Combat) => {
    saveCombat(db, rooms, advId, next);
    ctx.adv = { ...ctx.adv, combat: next };
  };
  /** Fähigkeit mit Aufladung (Odem) eingesetzt: bis zum Aufladen verbraucht. */
  const rechargeUsed = (as: string | null | undefined, label: string | undefined) => {
    const next = markRecharge({ ...econ, combat: ctx.adv.combat }, as, label);
    if (next) commitCombat(next);
  };
  const token = (id: string) => getOne(db, 'tokens', toToken, id, advId) ?? notFound('token');
  checkMap(db, adv, msg);
  const handout = (id: string) =>
    getOne(db, 'handouts', toHandout, id, advId) ?? notFound('handout');
  const note = (id: string) => getOne(db, 'notes', toNote, id, advId) ?? notFound('note');
  const character = (id: string) =>
    getOne(db, 'characters', toCharacter, id, advId) ?? notFound('character');

  /** TP geändert: Wiederwürfe der Todesrettung und Sterbeuhr gelten nicht mehr. */
  const lapseDying = (charId: string) =>
    lapseOffers({ db, rooms, advId }, ['death', 'clock'], charId);

  /** Lebenspunkte einer Figur in den verknüpften Bogen schreiben. */
  const writeHpToSheet = (
    charId: string,
    hp?: number | null,
    hpMax?: number | null,
    hpTemp?: number | null,
  ) => {
    const c = character(charId);
    const values = { ...c.values };
    // null = LP leeren; `hpMax`/`hpTemp` nur, wenn der Bogen so ein Feld kennt.
    if (hp !== undefined) values['hp'] = hp ?? '';
    // Figur zeigt das durch Erschöpfung halbierte Maximum: unverändert zurück = nicht überschreiben.
    const shownMax =
      hpMax !== undefined && hpMax !== null && hpMax === effectiveHpMax(adv.edition, c.values);
    if (hpMax !== undefined && !shownMax && sheetHasField(c, 'hpMax'))
      values['hpMax'] = hpMax ?? '';
    if (hpTemp !== undefined && sheetHasField(c, 'hpTemp')) values['hpTemp'] = hpTemp ?? '';
    update(db, 'characters', charId, { data: JSON.stringify(values) });
    if (hp !== undefined && values['hp'] !== c.values['hp']) lapseDying(charId);
    rooms.broadcastEntity(advId, 'character', character(charId));
  };
  /** Zustände einer Figur in den verknüpften Bogen schreiben. */
  const writeConditionsToSheet = (charId: string, conditions: readonly string[]) => {
    update(db, 'characters', charId, { conditions: JSON.stringify(conditions) });
    rooms.broadcastEntity(advId, 'character', character(charId));
  };
  const deleteToken = (doomed: Token) => {
    // Beschworene Figur: erzeugter Bogen und Kampfeintrag gehen mit.
    if (doomed.summon) {
      removeSummon(conditionCtxOf(ctx), doomed);
      return;
    }
    keepUnknown(db, advId, [doomed.id]);
    db.prepare('DELETE FROM tokens WHERE id = ?').run(doomed.id);
    rooms.broadcastRemove(advId, 'token', doomed.id);
  };
  const syncTokensFromSheet = (charId: string, touchedId?: string) =>
    syncSheetTokens({ db, rooms, advId }, charId, touchedId);

  /** Aktion im Kampf prüfen; das Ergebnis bucht sie nach dem Wurf ab. */
  const planAction = (as: string) => {
    const next = planSpend({ ...econ, combat: ctx.adv.combat }, as, 'action');
    return () => next && commitCombat(next);
  };
  const postSecretAsGm = (m: NewMessage) => void addMessage(ctx, m, m.hidden);
  /** Misslungene Probe mit sofortiger Wirkung für Inspiration bzw. Glücksmarke merken. */
  const noteFailedCheck = (m: Message, characterId: string, note: RerollNote) => {
    offerReroll({ db, rooms, advId }, m, characterId, m.check?.targets[0]?.roll, note);
  };
  const castCtx = (): CastCtx => ({
    db,
    rooms,
    advId,
    viewer: conn.viewer,
    activeSceneId: adv.activeSceneId,
    paused: adv.paused,
    rng: serverRng,
    hand,
    post: (m) => addMessage(ctx, m),
    speaker: (as) => speakerName(ctx, as),
    planAction,
    noteFailure: (m, id, cast) => noteFailedCheck(m, id, { cast }),
  });

  const powerCtx = (): PowerCtx => ({
    ...castCtx(),
    noteFailure: (m, id, power) => noteFailedCheck(m, id, { power }),
  });

  const ownsSheet = (id: string) => isGm || mine(character(id).ownerPlayerId);
  const formCtx = (): FormCtx => ({
    ...conditionCtxOf(ctx),
    viewer: conn.viewer,
    spend: (id, item) => {
      const spent = planSpend(econ, id, rulesOf(adv.edition).forms.wildCost);
      if (item) spendForRoll(usesCtx, id, { item });
      if (spent) commitCombat(spent);
    },
  });
  /** Gestalt auf 0 TP gesetzt: zurück in die eigene, Werte unter 0 zählen als Restschaden. */
  const endFormAtZero = (charId: string | null, hp: unknown): boolean => {
    const n = sheetNumber(hp);
    if (!charId || n === null || n > 0) return false;
    return revertForm(formCtx(), charId, -n) !== undefined;
  };

  /** Einziger Charakter des Spielers (für automatische Verknüpfung), sonst null. */
  const soleCharacterOf = (pid: string | null): string | null => {
    if (!pid) return null;
    const rows = db
      .prepare('SELECT id FROM characters WHERE adventure_id = ? AND owner_player_id = ? LIMIT 2')
      .all(advId, pid) as { id: string }[];
    return rows.length === 1 ? String(rows[0]!.id) : null;
  };

  /** Szene aktivieren: holt alle Spieler dorthin (hebt eine aufgeteilte Gruppe auf). */
  const setActiveScene = (id: string | null) => {
    db.prepare('UPDATE adventures SET active_scene_id = ? WHERE id = ?').run(id, advId);
    const split = db
      .prepare('SELECT * FROM players WHERE adventure_id = ? AND scene_id IS NOT NULL')
      .all(advId) as Record<string, unknown>[];
    db.prepare('UPDATE players SET scene_id = NULL WHERE adventure_id = ?').run(advId);
    refreshSceneAudio({ db, rooms, advId });
    // Erst die Szene, dann die Spieler: sonst stünden sie bei der SL kurz wieder in der alten.
    const updated = getAdventure(db, advId)!;
    rooms.broadcastEntity(advId, 'adventure', toAdventure(updated));
    for (const r of split)
      rooms.broadcastEntity(advId, 'player', { ...toPlayer(r), sceneId: null });
    rooms.resyncPlayers(advId);
  };

  const typedHpCtx = (): TypedHpCtx => ({
    ...conditionCtxOf(ctx),
    post: (m) => addMessage(ctx, m),
    authorId: playerId ?? 'gm',
    activeSceneId: adv.activeSceneId,
  });
  const undoCtx = () => ({ ...conditionCtxOf(ctx), sync: syncTokensFromSheet });
  /** Kampfstand immer frisch (frühere Schritte dieser Aktion können ihn geändert haben). */
  const reactionCtx = () => ({
    db,
    advId,
    activeSceneId: ctx.adv.activeSceneId,
    combat: ctx.adv.combat,
  });
  const usesCtx = {
    db,
    advId,
    viewer: conn.viewer,
    broadcastCharacter: (id: string) => rooms.broadcastEntity(advId, 'character', character(id)),
  };

  /** Subtiler Zauber: Gegenzauber findet keinen Ansatz. */
  const open = (slot: number | null) => (extras.subtle ? null : slot);

  /** Bogen des Sprechers (Bogen- oder Figur-ID). */
  const sheetOfSpeaker = (as: string | null | undefined): Character | null => {
    if (!as) return null;
    const id = getOne(db, 'tokens', toToken, as, advId)?.characterId ?? as;
    return getOne(db, 'characters', toCharacter, id, advId) ?? null;
  };
  /** Trank im Regelstand 2024: Bonusaktion, was auch immer der Bogen angibt. */
  const potionCost = (m: { as?: string | null; use?: ItemUse }): ActionCost | undefined => {
    const cost = rulesOf(adv.edition).potion;
    const item = cost && m.use?.item;
    if (!item) return undefined;
    const held = sheetOfSpeaker(m.as)?.items.find((it) => it.name === item);
    return held && isPotion(held) ? cost : undefined;
  };
  const featureCtx = (): FeatureCtx => ({
    hand,
    ...conditionCtxOf(ctx),
    viewer: conn.viewer,
    combat: ctx.adv.combat,
    commitCombat,
    currentCombat: () => ctx.adv.combat,
    plan: (as, cost) => {
      const spent = planSpend(econ, as, cost);
      return () => spent && commitCombat(spent);
    },
    activeSceneId: adv.activeSceneId,
    heal: (c, target, amount) => {
      const t = target ?? linkedTokens(db, advId, c?.id ?? '').find((x) => x.hp !== null);
      if (t) {
        const gm = { ...conn, viewer: SERVER_GM };
        runAction(db, rooms, gm, { type: 'token.hpDelta', ids: [t.id], delta: amount });
        return;
      }
      if (!c) return;
      const max = effectiveHpMax(adv.edition, c.values);
      const hp = (sheetNumber(c.values['hp']) ?? 0) + amount;
      writeHpToSheet(c.id, max ? Math.min(max, hp) : hp);
    },
    rng: serverRng,
  });

  const compendiumCtx = {
    db,
    rooms,
    advId,
    viewer: conn.viewer,
    syncTokens: syncTokensFromSheet,
    broadcastCharacter: (id: string) => rooms.broadcastEntity(advId, 'character', character(id)),
  };
  const asGm = conn.viewer.role === 'gm' ? conn.viewer : SERVER_GM;
  /** Begegnungen und Verstärkung handeln als Spielleitung (auch im Zugwechsel eines Spielers). */
  const encounterCtx = (): EncounterCtx => ({
    db,
    rooms,
    advId,
    viewer: conn.viewer,
    compendium: { ...compendiumCtx, viewer: asGm },
    // Eigener Durchlauf je Schritt: liest den Kampfstand frisch und prüft wie von Hand.
    run: (m) => handleAction(db, rooms, { ...conn, viewer: asGm }, m),
    reply: (m) => rooms.send(conn, m),
    combat: () => (getAdventure(db, advId) ?? adv).combat,
    post: (m) => addMessage({ ...ctx, conn: { ...conn, viewer: asGm } }, m),
  });

  /** Angriff prüfen, ohne ihn auszuführen (wirft wie der echte). */
  const tryAttack = (m: Extract<ClientMessage, { type: 'dice.roll' }>, probe?: Hand) => {
    if (!m.attack) return;
    const { combat } = ctx.adv;
    // Wie im echten Durchlauf: Für die SL gilt die Szene der angreifenden Figur.
    const activeSceneId = isGm ? gmSceneOf(db, rooms, ctx.adv, m) : ctx.adv.activeSceneId;
    const attackCtx = { db, advId, activeSceneId, viewer: conn.viewer, combat };
    resolveAttack(attackCtx, m.expression, m.as, { ...m.attack, label: m.label }, () => 1, probe);
  };
  /** Weggestoßen: Fallen, Gruben und Kanten am neuen Platz. */
  const pushed = ({ sceneId, tokenId, from }: Push) => {
    ctx.adv = getAdventure(db, advId) ?? ctx.adv;
    const sc = scene(sceneId);
    thrust(passageCtx(ctx, sc), sc, tokenId, from);
  };
  const casterCtx = (): CasterCtx => ({
    ...featureCtx(),
    send: (m, asGm) => addMessage(ctx, m, asGm),
    finishSaves: (u) => finishSaves(ctx, u),
    tryAttack: (m, probe = hand?.probe()) => tryAttack(m, probe),
    pushed,
    attack: (m, own = hand) =>
      runAction(db, rooms, conn, m, groupScene, { free: true, ...(own ? { hand: own } : {}) }),
    reactions: reactionCtx,
    rider: (message, rider) => {
      ctx.adv = getAdventure(db, advId) ?? ctx.adv;
      applyRider(ctx, message, message.attack?.features?.as, rider, serverRng);
    },
  });
  const reactCtx = (): ReactCtx => ({
    ...reactionCtx(),
    viewer: conn.viewer,
    econ: { ...econ, combat: ctx.adv.combat },
    uses: usesCtx,
    cond: conditionCtxOf(ctx),
    commitCombat,
    post: (m, asGm) => addMessage(ctx, m, asGm),
    broadcast: (m) => rooms.broadcastMessage(advId, m),
    hand,
    uncast: (id) => wakeCountered(undoCtx(), id),
    strikes: casterCtx,
  });
  /** Metamagie: Zauber angepasst wirken, danach Zauberpunkte abziehen. */
  const castMeta = (m: MetaMessage & { meta: NonNullable<MetaMessage['meta']> }) => {
    const plan = planMeta(
      { ...conditionCtxOf(ctx), viewer: conn.viewer, activeSceneId: adv.activeSceneId },
      m,
    );
    // Alle Ziele vorab prüfen: Nach dem ersten Wurf darf nichts mehr scheitern.
    if (plan.casts.length > 1)
      plan.casts.forEach((x) => x.msg.type === 'dice.roll' && tryAttack(x.msg));
    plan.casts.forEach((x, i) => {
      // Zwei Würfe auf einmal (Zwillingszauber) wirft der Server.
      const own = plan.casts.length === 1 && extras.hand ? { hand: extras.hand } : {};
      runAction(db, rooms, conn, x.msg, groupScene, { ...x.extras, ...own });
      if (i === 0) plan.pay();
    });
  };
  if (msg.type === 'mob.attack' || msg.type === 'mob.apply') {
    const mobCtx: MobCtx = {
      db,
      advId,
      viewer: conn.viewer,
      combat: ctx.adv.combat,
      check: (m) => {
        tryAttack(m);
        planUse(usesCtx, m.as, m.use);
      },
      broadcast: (m) => rooms.broadcastMessage(advId, m),
      // Jeder Schritt liest den gespeicherten Stand frisch.
      run: (m, mob) => runAction(db, rooms, conn, m, undefined, mob ? { mob } : {}),
    };
    handleMob(mobCtx, msg);
    return;
  }
  const speaking = 'as' in msg ? sheetOfSpeaker(msg.as) : null;
  // Fremde Bögen lehnt erst `speakerName` ab, ohne etwas über sie zu verraten.
  if (isGm || (speaking && mine(speaking.ownerPlayerId))) requireCalm(speaking, msg);
  if ('meta' in msg && msg.meta) {
    castMeta({ ...msg, meta: msg.meta });
    return;
  }

  if (isAudioMessage(msg)) {
    for (const a of audioAssets(msg)) requireAsset(ctx, a, 'audio');
    handleAudio({ db, rooms, advId }, msg);
    return;
  }
  if (msg.type.startsWith('combat.')) {
    handleCombat(
      {
        ...ctx,
        hand,
        post: (m, asGm) => addMessage(ctx, m, asGm),
        endTurnAreas: (combat) => endTurnAreas(ctx, combat),
        pushed,
        reinforce: (combat, round) => {
          if (!combat.reinforcements?.length) return combat;
          // Die Schritte lesen den gespeicherten Stand.
          saveCombat(db, rooms, advId, combat);
          const ctxE = encounterCtx();
          arriveDue(ctxE, round);
          return ctxE.combat();
        },
      },
      msg as CombatMessage,
    );
    return;
  }

  if (msg.type.startsWith('map.')) {
    const ctxP = { db, rooms, conn, advId, activeSceneId: adv.activeSceneId };
    handlePointer(ctxP, msg as PointerMessage);
    return;
  }

  if (msg.type.startsWith('drawing.')) {
    const ctxD = { db, rooms, advId, activeSceneId: adv.activeSceneId, viewer: conn.viewer };
    handleDrawing(ctxD, msg as DrawingMessage);
    return;
  }

  if (msg.type.startsWith('darkzone.')) {
    const cc = conditionCtxOf(ctx);
    handleDarkZone(
      { ...cc, activeSceneId: adv.activeSceneId, viewer: conn.viewer },
      msg as DarkZoneMessage,
    );
    return;
  }

  if (msg.type.startsWith('pin.')) {
    handlePin({ db, rooms, advId, viewer: conn.viewer }, msg as PinMessage);
    return;
  }

  if (msg.type.startsWith('prop.') && msg.type !== 'prop.use') {
    handleProp({ db, rooms, advId, viewer: conn.viewer }, msg as PropMessage);
    return;
  }

  if (msg.type.startsWith('mapGroup.')) {
    const run = (m: ClientMessage) => runAction(db, rooms, conn, m);
    handleMapGroup({ db, rooms, advId, viewer: conn.viewer, run }, msg as MapGroupMessage);
    return;
  }

  if (msg.type.startsWith('light.') && msg.type !== 'light.use') {
    handleLight({ db, rooms, advId, viewer: conn.viewer }, msg as LightMessage);
    return;
  }

  if (msg.type.startsWith('loot.')) {
    const post = (m: NewMessage) => addMessage(ctx, m);
    handleLoot({ db, rooms, advId, viewer: conn.viewer, post }, msg as LootMessage);
    return;
  }

  if (msg.type === 'item.mask' || msg.type === 'item.identify') {
    const post = (m: NewMessage) => addMessage(ctx, m);
    handleUnidentified({ db, rooms, advId, viewer: conn.viewer, post }, msg);
    return;
  }

  if (msg.type.startsWith('item.')) {
    const post = (m: NewMessage) => addMessage(ctx, m);
    handleOffer({ db, rooms, advId, viewer: conn.viewer, post }, msg as OfferMessage);
    return;
  }

  if (msg.type.startsWith('shop.')) {
    const post = (m: NewMessage) => addMessage(ctx, m);
    handleShop({ db, rooms, advId, viewer: conn.viewer, post }, msg as ShopMessage);
    return;
  }

  if (msg.type.startsWith('plan.')) {
    handlePlan({ db, rooms, advId, viewer: conn.viewer }, msg as PlanMessage);
    return;
  }

  if (msg.type.startsWith('effect.')) {
    handleEffect({ ...conditionCtxOf(ctx), viewer: conn.viewer }, msg as EffectMessage);
    return;
  }

  if (msg.type.startsWith('safety.')) {
    handleSafety({ db, rooms, conn, adv }, msg as SafetyMessage);
    return;
  }

  if (msg.type.startsWith('sheetTemplate.')) {
    handleSheetTemplate({ db, rooms, advId, viewer: conn.viewer }, msg as SheetTemplateMessage);
    return;
  }

  if (msg.type.startsWith('quest.')) {
    const post = (m: NewMessage) => addMessage(ctx, m);
    handleQuest({ db, rooms, advId, viewer: conn.viewer, post }, msg as QuestMessage);
    return;
  }

  if (msg.type.startsWith('party.') && msg.type !== 'party.rest') {
    const post = (m: NewMessage) => addMessage(ctx, m);
    handleParty({ db, rooms, advId, viewer: conn.viewer, post }, msg as PartyMessage);
    return;
  }

  if (msg.type.startsWith('schedule.')) {
    const post = (m: NewMessage) => addMessage(ctx, m);
    handleSchedule({ db, rooms, advId, viewer: conn.viewer, post }, msg as ScheduleMessage);
    return;
  }

  if (msg.type.startsWith('macro.')) {
    handleMacro({ db, rooms, advId, viewer: conn.viewer }, msg as MacroMessage);
    return;
  }

  if (msg.type === 'knowledge.set' || msg.type === 'knowledge.defaults') {
    handleKnowledge({ db, rooms, advId }, msg);
    return;
  }

  if (msg.type.startsWith('region.')) {
    handleRegion({ db, rooms, advId, viewer: conn.viewer }, msg as RegionMessage);
    return;
  }

  if (msg.type.startsWith('floor.')) {
    handleFloor({ db, rooms, advId, viewer: conn.viewer }, msg as FloorMessage);
    return;
  }

  if (msg.type.startsWith('time.')) {
    handleTime(conditionCtxOf(ctx), msg as TimeMessage);
    return;
  }

  if (msg.type.startsWith('travel.')) {
    handleTravel(
      {
        ...conditionCtxOf(ctx),
        inCombat: adv.combat.active,
        rng: (sides) => randomInt(1, sides + 1),
        move: (moves) => runAction(db, rooms, conn, { type: 'token.moveMany', moves }),
        hitAreas: (trip, paths) => {
          for (const p of paths)
            triggerAreas(db, rooms, conn, (c) => travelHits(c, { ...trip, ...p }));
        },
        rollTable: (id) => runAction(db, rooms, conn, { type: 'table.roll', id, hidden: true }),
      },
      msg as TravelMessage,
    );
    return;
  }

  if (msg.type.startsWith('crawl.')) {
    // Rundenwechsel im Namen der SL, auch wenn ein Spieler seinen Zug beendet.
    const asLead: Ctx = { ...ctx, conn: { ...conn, viewer: SERVER_GM } };
    handleCrawl(
      {
        ...conditionCtxOf(asLead),
        viewer: conn.viewer,
        inCombat: adv.combat.active,
        rng: (sides) => randomInt(1, sides + 1),
        rollTable: (id) =>
          handleTable(
            {
              db,
              rooms,
              advId,
              post: (m) => addMessage(asLead, m),
              reply: (m) => {
                for (const c of rooms.connections(advId))
                  if (c.viewer.role === 'gm') rooms.send(c, m);
              },
            },
            { type: 'table.roll', id, hidden: true },
          ),
      },
      msg as CrawlMessage,
    );
    return;
  }

  if (msg.type.startsWith('calendar.')) {
    handleCalendar(conditionCtxOf(ctx), msg as CalendarMessage);
    return;
  }

  if (msg.type.startsWith('torch.')) {
    handleTorch({ ...conditionCtxOf(ctx), viewer: conn.viewer }, msg as TorchMessage);
    return;
  }

  if (msg.type.startsWith('clock.')) {
    handleClock({ db, rooms, advId, viewer: conn.viewer }, msg as ClockMessage);
    return;
  }

  if (msg.type.startsWith('journal.')) {
    handleJournal({ db, rooms, advId, viewer: conn.viewer }, msg as JournalMessage);
    return;
  }

  if (msg.type.startsWith('playerNote.')) {
    handlePlayerNote({ db, rooms, advId, viewer: conn.viewer }, msg as PlayerNoteMessage);
    return;
  }

  if (msg.type.startsWith('houseRule.')) {
    handleHouseRule({ db, rooms, advId, viewer: conn.viewer }, msg as HouseRuleMessage);
    return;
  }

  if (msg.type.startsWith('lore.')) {
    handleLore({ db, rooms, advId, viewer: conn.viewer }, msg as LoreMessage);
    return;
  }

  if (msg.type.startsWith('deck.')) {
    const post = (m: NewMessage) => addMessage(ctx, m);
    handleDeck({ db, rooms, advId, viewer: conn.viewer, post }, msg as DeckMessage);
    return;
  }

  if (msg.type.startsWith('compendium.')) {
    handleCompendium(compendiumCtx, msg as CompendiumMessage);
    return;
  }

  if (msg.type.startsWith('encounter.')) {
    handleEncounter(encounterCtx(), msg as EncounterMessage);
    return;
  }

  if (msg.type.startsWith('prefab.')) {
    handlePrefab({ db, rooms, advId, viewer: conn.viewer }, msg as PrefabMessage);
    return;
  }

  if (msg.type.startsWith('reward.')) {
    const post = (m: NewMessage) => addMessage(ctx, m);
    handleReward({ ...usesCtx, rooms, post, rng: serverRng }, msg as RewardMessage);
    return;
  }

  if (msg.type.startsWith('table.')) {
    handleTable(
      {
        db,
        rooms,
        advId: adv.id,
        post: (m) => addMessage(ctx, m),
        reply: (m) => rooms.send(conn, m),
      },
      msg as TableMessage,
    );
    return;
  }

  /**
   * 4W6-Methode: die Werte müssen zum letzten offenen Attributswurf dieses Autors passen
   * (Würfeln nur auf dem Server). Liefert die Nachrichten-ID; nach dem Anlegen mit
   * `useAbilityRoll` verbrauchen, damit ein Wurf nur einen Charakter ergibt. Verdeckt darf nur
   * die SL würfeln (NSC); Würfe der Spieler müssen offen im Protokoll stehen.
   */
  const requireAbilityRoll = (
    author: string | null,
    given: readonly number[],
    expression = ABILITY_ROLL_EXPRESSION,
    ordered = false,
    convert = (sums: number[]) => sums,
  ) => {
    const rows = db
      .prepare(
        "SELECT id, roll, roll_used FROM messages WHERE adventure_id = ? AND author_id = ? AND (hidden = 0 OR author_id = 'gm') AND roll IS NOT NULL ORDER BY created_at DESC LIMIT 50",
      )
      .all(advId, author ?? '') as { id: string; roll: string; roll_used: number }[];
    const row = rows
      .map((r) => ({
        id: r.id,
        used: Number(r.roll_used) === 1,
        roll: JSON.parse(r.roll) as RollResult,
      }))
      .find((r) => r.roll.expression === expression);
    // Nur der letzte Wurf zählt; schon verbraucht → neu würfeln.
    const last = row && !row.used ? row.roll : null;
    // D&D, Delta Green: Werte frei verteilt; Shadowdark, Call of Cthulhu: Reihenfolge des Wurfs.
    const key = (xs: readonly number[]) =>
      (ordered ? [...xs] : [...xs].sort((a, b) => a - b)).join();
    if (!last || key(convert(scoresFromRoll(last))) !== key(given))
      throw new ActionError('chargenScores');
    return row!.id;
  };
  const useAbilityRoll = (messageId: string | null) => {
    if (messageId)
      db.prepare('UPDATE messages SET roll_used = 1 WHERE id = ? AND adventure_id = ?').run(
        messageId,
        advId,
      );
  };
  /** Neuen Bogen anlegen; Spieler nur für sich und höchstens CHARACTER_MAX_PER_PLAYER. */
  const insertCharacter = (
    name: string,
    templateId: string,
    ownerPlayerId: string | null,
    data = '{}',
    items = '[]',
    custom = '[]',
  ): string => {
    const owner = isGm ? ownerPlayerId : playerId;
    requirePlayer(ctx, owner);
    if (!isGm) {
      const own = db
        .prepare(
          'SELECT COUNT(*) AS n FROM characters WHERE adventure_id = ? AND owner_player_id = ?',
        )
        .get(advId, owner) as { n: number };
      if (Number(own.n) >= CHARACTER_MAX_PER_PLAYER) throw new ActionError('tooManyCharacters');
    }
    const id = newId();
    db.prepare(
      'INSERT INTO characters (id, adventure_id, name, template_id, owner_player_id, data, items, custom) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    ).run(id, advId, name, templateId, owner, data, items, custom);
    rooms.broadcastEntity(advId, 'character', character(id));
    return id;
  };
  /** Figur zu einem Bogen setzen (Bild, Werte und Licht kommen vom Bogen). */
  const placeCharacter = (
    c: Character,
    sceneId: string,
    at: { x: number; y: number },
    hidden = false,
  ) => {
    const owner = c.ownerPlayerId
      ? (db.prepare('SELECT color FROM players WHERE id = ?').get(c.ownerPlayerId) as
          { color: string } | undefined)
      : undefined;
    const id = newId();
    db.prepare(
      'INSERT INTO tokens (id, adventure_id, scene_id, name, asset_id, color, x, y, size, hidden, owner_player_id, character_id, knowledge) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?)',
    ).run(
      id,
      advId,
      sceneId,
      c.name,
      c.portrait ?? null,
      owner?.color ?? PLACED_TOKEN_COLOR,
      at.x,
      at.y,
      hidden ? 1 : 0,
      c.ownerPlayerId,
      c.id,
      newTokenKnowledge(db, advId, c),
    );
    dressToken(db, token(id));
    carryTorch(conditionCtxOf(ctx), c.id, id);
    syncTokensFromSheet(c.id, id);
  };
  /** Eingebaute Falle einer Truhe trifft die Figur, die sich daran zu schaffen macht. */
  const springChest: ChestTrapCtx['springChest'] = (sc, pile, t) =>
    springTrap(regionTriggers(ctx, sc), { name: pile.title, trap: pile.trap ?? null }, t);
  /** Versuch eines Spielers an Tür, Truhe oder Falle. */
  const attemptCtx = (): AttemptCtx => ({
    db,
    rooms,
    advId,
    viewer: conn.viewer,
    activeSceneId: adv.activeSceneId,
    rng: serverRng,
    hand,
    post: (m) => addMessage(ctx, m),
    planAction,
    noteFailure: (m, characterId, door) => noteFailedCheck(m, characterId, { door }),
    springTrap: (sc, region, t) => void springTraps(regionTriggers(ctx, sc), sc, t, [region]),
    springChest,
  });
  switch (msg.type) {
    case 'scene.create': {
      const id = newId();
      const max = db
        .prepare('SELECT COALESCE(MAX(sort), -1) AS m FROM scenes WHERE adventure_id = ?')
        .get(advId) as { m: number };
      const zones = msg.zones ? JSON.stringify(layoutZones(msg.zones, newId)) : null;
      db.prepare(
        'INSERT INTO scenes (id, adventure_id, name, sort, zones) VALUES (?, ?, ?, ?, ?)',
      ).run(id, advId, msg.name, Number(max.m) + 1, zones);
      rooms.broadcastEntity(advId, 'scene', scene(id));
      if (!adv.activeSceneId) setActiveScene(id);
      return;
    }
    case 'zones.save':
      saveZones({ db, rooms, advId }, msg);
      return;
    case 'scene.copy':
      handleSceneCopy(ctx, msg);
      return;
    case 'scene.update': {
      scene(msg.id);
      const fields: Record<string, unknown> = {
        name: msg.name,
        grid_size: msg.gridSize,
        grid_offset_x: msg.gridOffsetX,
        grid_offset_y: msg.gridOffsetY,
        grid_visible: bool(msg.gridVisible),
        grid_type: msg.gridType,
        grid_distance: msg.gridDistance,
        grid_unit: msg.gridUnit,
        darkness: msg.darkness,
        // Von Hand gestellte Dunkelheit löst die Szene von der Spielzeit.
        daylight: bool(msg.daylight ?? (msg.darkness === undefined ? undefined : false)),
        weather: msg.weather,
        particles: msg.particles,
      };
      if (msg.mood) {
        for (const track of [msg.mood.music, msg.mood.ambience])
          for (const a of track?.assetIds ?? []) requireAsset(ctx, a, 'audio');
        fields.mood = JSON.stringify(msg.mood);
      }
      if (msg.mapAssetId !== undefined) {
        fields.map_asset_id = msg.mapAssetId;
        if (msg.mapAssetId) {
          const a = requireAsset(ctx, msg.mapAssetId, 'image');
          fields.map_width = a.width ?? 2000;
          fields.map_height = a.height ?? 1400;
        }
      }
      const old = scene(msg.id);
      update(db, 'scenes', msg.id, fields);
      if (old.travel) {
        const travel = regridTerrain(old.travel, cellSpec(old), cellSpec(scene(msg.id)));
        if (travel !== old.travel) update(db, 'scenes', msg.id, { travel: JSON.stringify(travel) });
      }
      if (msg.daylight) settleDaylight(db, advId);
      rooms.broadcastEntity(advId, 'scene', scene(msg.id));
      return;
    }
    case 'scene.delete': {
      const { level } = scene(msg.id);
      const tokenIds = (
        db.prepare('SELECT id FROM tokens WHERE scene_id = ?').all(msg.id) as { id: string }[]
      ).map((r) => String(r.id));
      const encounters = (
        db.prepare('SELECT * FROM encounters WHERE scene_id = ?').all(msg.id) as Record<
          string,
          unknown
        >[]
      ).map(toEncounter);
      // Dorthin geschickte Spieler kehren zur aktiven Szene zurück (FK setzt scene_id auf NULL).
      const sent = (
        db.prepare('SELECT * FROM players WHERE scene_id = ?').all(msg.id) as Record<
          string,
          unknown
        >[]
      ).map(toPlayer);
      db.prepare('UPDATE notes SET scene_id = NULL WHERE scene_id = ?').run(msg.id);
      keepUnknown(db, advId, tokenIds);
      db.prepare('DELETE FROM scenes WHERE id = ?').run(msg.id);
      refreshSceneAudio({ db, rooms, advId });
      for (const p of sent) {
        rooms.broadcastEntity(advId, 'player', { ...p, sceneId: null });
        rooms.resyncPlayer(advId, p.id);
      }
      for (const t of tokenIds) rooms.broadcastRemove(advId, 'token', t);
      for (const e of encounters) rooms.broadcastRemoveVisible(advId, 'encounter', e);
      rooms.broadcastRemove(advId, 'scene', msg.id);
      dissolveSingleFloor({ db, rooms, advId }, level);
      if (adv.activeSceneId === msg.id) {
        const next = db
          .prepare('SELECT id FROM scenes WHERE adventure_id = ? ORDER BY sort LIMIT 1')
          .get(advId) as { id: string } | undefined;
        setActiveScene(next ? String(next.id) : null);
      }
      return;
    }
    case 'fog.update': {
      const s = scene(msg.sceneId);
      const fog = nextFog(s.fog ?? EMPTY_FOG, msg, s);
      db.prepare('UPDATE scenes SET fog = ? WHERE id = ?').run(JSON.stringify(fog), s.id);
      // Figuren können unter dem Nebel verschwinden oder auftauchen (broadcastEntity zieht nach).
      rooms.broadcastEntity(advId, 'scene', { ...s, fog });
      return;
    }
    case 'explored.reset': {
      const s = scene(msg.sceneId);
      resetExplored(db, s.id);
      const players = db.prepare('SELECT id FROM players WHERE adventure_id = ?').all(advId) as {
        id: string;
      }[];
      for (const p of players) rooms.sendExplored(advId, String(p.id), s.id, null);
      // Was die Figuren gerade sehen, bleibt erkundet.
      rooms.exploreActive(advId);
      return;
    }
    case 'walls.update': {
      const s = scene(msg.sceneId);
      const doorChange = msg.addDoor !== undefined || msg.removeDoor !== undefined;
      if (!msg.add && !msg.addWalls && !msg.undo && !msg.clear && !msg.setTop && !doorChange)
        return;
      const walls = nextWalls(s.walls ?? [], msg);
      const doors = nextDoors(s.doors ?? [], msg);
      if (walls === s.walls && doors.length === (s.doors ?? []).length && !msg.addDoor) return;
      db.prepare('UPDATE scenes SET walls = ?, doors = ? WHERE id = ?').run(
        JSON.stringify(walls),
        JSON.stringify(doors),
        s.id,
      );
      rooms.broadcastEntity(advId, 'scene', { ...s, walls, doors });
      return;
    }
    case 'door.toggle':
    case 'door.update':
    case 'door.try':
    case 'door.search':
      handleDoor(attemptCtx(), msg);
      return;
    case 'chest.try':
    case 'trap.disarm':
      handleGadget(attemptCtx(), msg);
      return;
    case 'prop.use':
    case 'light.use':
      handleUse({ ...attemptCtx(), passage: (sc) => passageCtx(ctx, sc) }, msg);
      return;
    case 'scene.activate': {
      const { mood } = scene(msg.id);
      setActiveScene(msg.id);
      playGroupMood({ db, rooms, advId }, mood);
      return;
    }
    case 'scene.mood': {
      playSceneMood({ db, rooms, advId }, scene(msg.id));
      return;
    }

    case 'token.create': {
      scene(msg.sceneId);
      if (msg.assetId) requireAsset(ctx, msg.assetId, 'image');
      requirePlayer(ctx, msg.ownerPlayerId);
      const id = newId();
      db.prepare(
        'INSERT INTO tokens (id, adventure_id, scene_id, name, asset_id, color, x, y, size, hidden, owner_player_id, stance, knowledge) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      ).run(
        id,
        advId,
        msg.sceneId,
        msg.name,
        msg.assetId,
        msg.color,
        msg.x,
        msg.y,
        msg.size,
        msg.hidden ? 1 : 0,
        msg.ownerPlayerId,
        msg.stance ?? 'none',
        newTokenKnowledge(db, advId, msg),
      );
      // Figur für einen Spieler mit genau einem Charakter: gleich mit dessen Bogen verknüpfen.
      const linkId = soleCharacterOf(msg.ownerPlayerId);
      if (linkId) {
        update(db, 'tokens', id, { character_id: linkId });
        adoptPortrait(db, id);
        dressToken(db, token(id));
        syncTokensFromSheet(linkId, id);
        return;
      }
      rooms.broadcastEntity(advId, 'token', token(id));
      return;
    }
    case 'character.place': {
      const c = character(msg.id);
      if (!isGm && !mine(c.ownerPlayerId)) deny();
      if (!adv.activeSceneId) throw new ActionError('noActiveScene');
      const s = scene(adv.activeSceneId);
      const landing = zoneLanding(s, msg, isGm);
      const x = landing?.x ?? Math.min(Math.max(msg.x, 0), s.mapWidth);
      const y = landing?.y ?? Math.min(Math.max(msg.y, 0), s.mapHeight);
      if (!isGm) {
        // Nicht in den Nebel und nicht hinter Wände/Türen setzen (sähe sonst Verborgenes):
        // mit Wänden nur in gerader Linie von einer eigenen Figur aus erreichbar.
        if (!isRevealed(s.fog, x, y)) throw new ActionError('placeInFog');
        const blockers = movementWalls(s.walls, s.doors);
        if (blockers.length) {
          const actors = conn.viewer.role === 'player' ? actingIds(conn.viewer) : [];
          const own = db
            .prepare(
              `SELECT x, y, elevation FROM tokens WHERE adventure_id = ? AND scene_id = ? AND owner_player_id IN (${actors.map(() => '?').join(',')}) AND hidden = 0`,
            )
            .all(advId, s.id, ...actors) as { x: number; y: number; elevation: number }[];
          // Neue Figur steht am Boden: Von oben sieht man über niedrige Wände.
          const reaches = (o: (typeof own)[number]) =>
            !crossesWall(o.x, o.y, x, y, blockers, Math.max(0, o.elevation));
          if (!own.some(reaches)) throw new ActionError('placeBehindWall');
        }
      }
      if (linkedTokens(db, advId, c.id).some((t) => t.sceneId === s.id))
        throw new ActionError('alreadyPlaced');
      placeCharacter(c, s.id, { x, y });
      return;
    }
    case 'token.update': {
      const before = token(msg.id);
      const relinked = msg.characterId !== undefined && msg.characterId !== before.characterId;
      const typed = trackTypedHp(
        typedHpCtx(),
        relinked ? null : tokenHpChange(conditionCtxOf(ctx), before, msg.hp),
      );
      if (msg.assetId) requireAsset(ctx, msg.assetId, 'image');
      if (msg.characterId) character(msg.characterId);
      if (msg.ownerPlayerId !== undefined) requirePlayer(ctx, msg.ownerPlayerId);
      // Neuer Besitzer, noch kein Bogen: einzigen Charakter des Spielers verknüpfen.
      const autoLink =
        msg.characterId === undefined && !before.characterId
          ? soleCharacterOf(msg.ownerPlayerId ?? null)
          : null;
      update(db, 'tokens', msg.id, {
        name: msg.name,
        asset_id: msg.assetId,
        color: msg.color,
        stance: msg.stance,
        size: msg.size,
        hidden: bool(msg.hidden),
        owner_player_id: msg.ownerPlayerId,
        hp: msg.hp,
        hp_max: msg.hpMax,
        hp_temp: msg.hpTemp === undefined ? undefined : tempOrNull(msg.hpTemp),
        hp_visible: bool(msg.hpVisible),
        conditions: msg.conditions && JSON.stringify([...new Set(msg.conditions)]),
        locked: bool(msg.locked),
        rideable: bool(msg.rideable),
        character_id: autoLink ?? msg.characterId,
        light: msg.light,
        // Licht von Hand gestellt: brennt nicht mehr ab.
        burn: msg.light === undefined ? undefined : null,
        darkvision: msg.darkvision,
        blindsight: msg.blindsight,
        tremorsense: msg.tremorsense,
        truesight: msg.truesight,
      });
      const linked = autoLink ?? msg.characterId;
      editShownLook(db, before, msg);
      // Vom Bogen gelöst: eigenes Aussehen zurück; am neuen Bogen gilt dessen Gestalt.
      if (linked !== undefined && linked !== before.characterId && before.characterId)
        undressToken(db, msg.id, character(before.characterId).portrait ?? null);
      // Porträt und Gestalt gelten dem Grundbild: Ein Wechsel des Bogens kehrt dorthin zurück.
      const worn = token(msg.id);
      if (linked !== undefined && linked !== before.characterId)
        showBase(db, worn, before.characterId);
      if (linked && linked !== before.characterId) {
        adoptPortrait(db, msg.id, msg.assetId ? null : before.characterId);
        dressToken(db, token(msg.id));
      }
      const after = token(msg.id);
      if (after.characterId) {
        // Neu verknüpft: Bogen gibt die Werte vor. Sonst geänderte LP in den Bogen schreiben.
        const fresh = msg.characterId !== undefined || autoLink !== null;
        const hpChanged =
          !fresh && (msg.hp !== undefined || msg.hpMax !== undefined || msg.hpTemp !== undefined);
        const temp = msg.hpTemp === undefined ? undefined : tempOrNull(msg.hpTemp);
        if (hpChanged) writeHpToSheet(after.characterId, msg.hp, msg.hpMax, temp);
        // Bei neuer Verknüpfung übernimmt ein Bogen ohne Zustände die der Figur.
        const sheetEmpty = fresh && character(after.characterId).conditions.length === 0;
        if ((!fresh && msg.conditions) || (sheetEmpty && after.conditions.length))
          writeConditionsToSheet(after.characterId, after.conditions);
        syncTokensFromSheet(after.characterId, after.id);
      } else rooms.broadcastEntity(advId, 'token', after);
      // Träger versteckt oder gezeigt: Ob Spieler erfahren, worauf jemand sitzt, ändert sich mit.
      if (msg.hidden !== undefined && msg.hidden !== before.hidden)
        for (const r of ridersOn({ db, advId }, after)) rooms.broadcastEntity(advId, 'token', r);
      typed.log();
      if (after.characterId && !relinked && typeof msg.hp === 'number')
        sdAfterTyped(conditionCtxOf(ctx), after.characterId, before.hp);
      const own = endFormAtZero(before.characterId, msg.hp) ? token(msg.id).hp : undefined;
      if (before.characterId && msg.hpTemp !== undefined)
        dropBareForm(formCtx(), before.characterId);
      tokenConcentration(ctx, before, msg, own);
      dropFallenSummons(conditionCtxOf(ctx));
      typed.done();
      if (worn.looks?.shown && !token(msg.id).looks?.shown)
        syncCombatName({ db, rooms, advId }, { ...worn, name: before.name });
      return;
    }
    case 'token.look':
    case 'token.looks':
    case 'token.look.add':
    case 'token.look.edit':
    case 'token.look.remove': {
      const t = token(msg.id);
      if (!isGm && (!mine(t.ownerPlayerId) || t.hidden || t.sceneId !== adv.activeSceneId)) deny();
      if (msg.type === 'token.look') switchLook({ db, rooms, advId }, t, msg.look);
      else {
        const list = msg.type === 'token.looks' ? msg.list : changedLooks(t, msg);
        setLooks({ db, rooms, advId }, t, list, (id) => requireAsset(ctx, id, 'image'));
      }
      syncCombatName({ db, rooms, advId }, t);
      return;
    }
    case 'token.move': {
      const t = token(msg.id);
      if (!isGm && (!mayMove(t) || t.sceneId !== adv.activeSceneId)) deny();
      const sc = scene(t.sceneId);
      // Ohne Karte gibt es nur den Wechsel der Gruppe, keine Zwischenstände und Wegpunkte.
      const landing = zoneLanding(sc, msg, isGm);
      if (landing && msg.drag) return;
      const goal = landing ?? { x: msg.x, y: msg.y };
      const wanted = msg.drag || landing ? [] : (msg.path ?? []);
      // Spieler laufen nicht durch Wände und geschlossene Türen (sonst Sicht und Licht dahinter),
      // auch nicht zwischen zwei Wegpunkten.
      if (!isGm) {
        const blockers = movementWalls(sc.walls, sc.doors);
        if (pathCrossesWall([{ x: t.x, y: t.y }, ...wanted, goal], blockers, heightOf(t))) {
          // Unbekannte Wand (im Dunkeln nicht übertragen): Figur beim Spieler zurücksetzen.
          rooms.sendEntity(conn, 'token', t);
          resendRiders(carry, conn, t);
          throw new ActionError('blockedByWall');
        }
      }
      // Weg für Regionen (Falle, Teleport): ab Beginn des Ziehens, ausgewertet beim Loslassen. Erst
      // nach der Wandprüfung: Eine abgelehnte Bewegung darf den Beginn nicht vergessen.
      const origin = moveOrigin(advId, t, goal, msg.drag ?? false);
      const seat = carrierFor(carry, t);
      const aboard = seat && (landing ? goal.x === seat.x : onCarrier(seat, goal, sc.gridSize));
      const leaves = !!seat && !msg.drag && !aboard;
      // Verborgene Fallgrube: Die Bewegung endet davor, auch für Strecke, Gepackte und Verlauf.
      const lands = !msg.drag && (!seat || leaves);
      const pit = lands ? pitStop({ db, rooms, advId }, sc, t, [origin, ...wanted, goal]) : null;
      const to = pit?.rim ?? goal;
      const waypoints = pit ? wanted.slice(0, pit.passed) : wanted;
      // Im Kampf: Strecke der Figur am Zug zählen; Spieler höchstens bis zur Bewegungsrate.
      const mctx = { db, rooms, advId, combat: adv.combat, isGm };
      // Von der tragenden Figur heruntergezogen: abgestiegen, im eigenen Zug mit Kosten.
      const walk = planMove(mctx, t, sc, to, msg.drag ?? false, waypoints);
      const cost = leaves ? (planMount(mctx, t)?.dist ?? 0) : 0;
      const plan = walk && { ...walk, dist: walk.dist + cost };
      const left = plan ? overLimit(mctx, plan) : null;
      if (plan && left !== null) {
        // Zurück an den Start dieser Bewegung (Zwischenstände wurden schon verteilt).
        cancelDrag(advId, t.id);
        update(db, 'tokens', msg.id, plan.start);
        rooms.broadcastEntity(advId, 'token', { ...t, ...plan.start });
        carryAlong(carry, t, plan.start, sc);
        resendRiders(carry, conn, t);
        if (plan.combatant.surprised)
          throw new ActionError('surprised', { name: plan.combatant.name });
        if (plan.free) throw new ActionError('cannotMove', { name: t.name });
        throw new ActionError('movementExceeded', { left });
      }
      update(db, 'tokens', msg.id, to);
      if (leaves) leaveCarrier(carry, t);
      const moved = { ...token(t.id) };
      const points = dedupePath([plan?.start ?? { x: t.x, y: t.y }, ...waypoints, to]);
      if (!msg.drag && points.length > 1) rooms.broadcastTokenPath(advId, moved, points, false);
      rooms.broadcastEntity(advId, 'token', moved);
      const crew = [t, ...ridersOn(carry, t)];
      const held = adv.combat.active ? heldBy(carry, adv.combat, crew).map((x) => x.id) : [];
      carryAlong(carry, t, to, sc);
      // Gepackte Figuren ziehen mit (im Kampf), auch wenn der Packende nur mitreitet.
      const dragged = adv.combat.active ? dragAlong(ctx, adv.combat, crew, sc) : adv.combat;
      const counted = plan && countMove(dragged, plan);
      if (!msg.drag && points.length > 1)
        recordMove(advId, t.id, {
          points,
          dist: counted ? plan.dist : 0,
          turn: adv.combat.active ? combatTurnKey(adv.combat) : null,
          combatantId: counted ? plan.combatant.id : null,
          ...(plan?.ride ? { ride: true } : {}),
          ...(leaves ? { carrier: seat.id } : {}),
        });
      // Erst die Strecke speichern: Fallen ändern den Kampfstand (Zustand mit Dauer).
      const nextCombat = counted ?? dragged;
      if (nextCombat && nextCombat !== adv.combat) commitCombat(nextCombat);
      // Wer sitzen bleibt, berührt den Boden nicht.
      if (lands) enterRegions(ctx, sc, moved, [origin, ...waypoints, to], pit);
      // Vom Balkon gezerrt: Gepackte standen neben dem Packenden, also auf derselben Erhöhung.
      for (const id of msg.drag ? [] : held) {
        const now = scene(sc.id);
        stepOff(passageCtx(ctx, now), now, id, origin);
      }
      if (!plan || !counted) return;
      // Rückzug: keine Gelegenheitsangriffe bis Zugende.
      if (plan.combatant.disengage) return;
      // Jede Teilstrecke für sich: wer die Reichweite verlässt, provoziert (auch bei Rückkehr).
      for (let i = 1; i < points.length; i++)
        for (const threat of opportunityThreats(mctx, sc, t, points[i - 1]!, points[i]!))
          if (threat.foe.id !== seat?.id)
            addMessage(ctx, opportunityMessage(mctx, threat, moved), true);
      return;
    }
    case 'token.elevate': {
      const t = token(msg.id);
      if (!isGm && (!mayMove(t) || t.sceneId !== adv.activeSceneId)) deny();
      if (msg.elevation === heightOf(t)) return;
      // Sonst sänke sich ein Reiter allein zu Boden und umginge den Sturz.
      if (!isGm && heightIsBorne({ db, advId }, adv.combat, t)) deny();
      const sc = scene(t.sceneId);
      // Im Kampf kosten Steigen und Sinken Bewegung wie eine waagerechte Strecke.
      const mctx = { db, rooms, advId, combat: adv.combat, isGm };
      const plan = planClimb(mctx, t, sc, msg.elevation);
      const left = plan ? overLimit(mctx, plan) : null;
      if (left !== null) throw new ActionError('movementExceeded', { left });
      update(db, 'tokens', t.id, { elevation: msg.elevation });
      const after = token(t.id);
      rooms.broadcastEntity(advId, 'token', after);
      const by = heightOf(after) - heightOf(t);
      liftAlong(carry, after, by);
      const lifted = adv.combat.active
        ? liftGrappled(carry, adv.combat, [after, ...ridersOn(carry, after)], by)
        : [];
      const counted = plan && countMove(adv.combat, plan);
      if (counted) commitCombat(counted);
      if (isAirborne(t) && !isAirborne(after) && !carrierFor(carry, after)) {
        touchDown(passageCtx(ctx, sc), sc, after);
      }
      for (const g of lifted)
        if (isAirborne(g.before) && !isAirborne(g.after))
          touchDown(passageCtx(ctx, sc), sc, g.after);
      if (!plan || !counted) return;
      if (plan.combatant.disengage) return;
      // Aus der Reichweite aufsteigen provoziert wie Weglaufen.
      const to = { x: t.x, y: t.y, elevation: msg.elevation };
      for (const threat of opportunityThreats(mctx, sc, t, t, to))
        addMessage(ctx, opportunityMessage(mctx, threat, after), true);
      return;
    }
    case 'token.mount': {
      const ride = planRide(carry, msg, eyes, scene, adv.activeSceneId);
      const { scene: sc } = ride;
      const mctx = { db, rooms, advId, combat: adv.combat, isGm };
      // Auf- und Absteigen kostet im eigenen Zug die halbe Bewegungsrate.
      let combat = adv.combat;
      for (const r of ride.riders) {
        const plan = planMount({ ...mctx, combat }, r);
        const left = plan ? overLimit(mctx, plan) : null;
        if (left !== null) throw new ActionError('movementExceeded', { left });
        combat = (plan && countMove(combat, plan)) ?? combat;
      }
      if (combat !== adv.combat) commitCombat(combat);
      for (const r of ride.riders) {
        if (ride.carrier) {
          mount(carry, sc, ride.carrier, r);
          continue;
        }
        const t = dismount(carry, sc, r);
        // Sein Träger stand schon hier am Boden: derselbe Grund, kein neuer Sturz.
        const from = isAirborne(r) ? undefined : { x: r.x, y: r.y };
        if (!isAirborne(t)) touchDown(passageCtx(ctx, sc), sc, t, from);
        // Neben dem Balkon abgestiegen.
        else stepOff(passageCtx(ctx, sc), scene(sc.id), t.id, r);
      }
      return;
    }
    case 'token.moveMany':
      moveMany({ db, rooms, conn, adv }, msg.moves, (m) =>
        runAction(db, rooms, conn, { type: 'token.move', ...m }, adv.activeSceneId),
      );
      return;
    case 'token.paste': {
      const pasted = pasteTokens(db, advId, scene(msg.sceneId), msg.copies);
      for (const { tokenId, characterId } of pasted) {
        if (!characterId) {
          rooms.broadcastEntity(advId, 'token', token(tokenId));
          continue;
        }
        rooms.broadcastEntity(advId, 'character', character(characterId));
        syncTokensFromSheet(characterId, tokenId);
      }
      return;
    }
    case 'token.undoMove': {
      const t = token(msg.id);
      if (!isGm && (!mayMove(t) || t.sceneId !== adv.activeSceneId)) deny();
      const rec = lastMove(advId, t);
      const turn = adv.combat.active ? combatTurnKey(adv.combat) : null;
      // Spieler: nur im selben Zug (bzw. außerhalb des Kampfs); SL immer.
      if (!rec || (!isGm && rec.turn !== turn)) throw new ActionError('nothingToUndo');
      const back = [...rec.points].reverse();
      const sc = scene(t.sceneId);
      if (!isGm && pathCrossesWall(back, movementWalls(sc.walls, sc.doors), heightOf(t)))
        throw new ActionError('blockedByWall');
      popMove(advId, t.id);
      cancelDrag(advId, t.id);
      const home = { ...t, ...back.at(-1)! };
      // Mit der Bewegung abgestiegen: wieder aufsitzen, wenn der Träger noch darunter steht.
      // Sonst bleibt nur sitzen, wer auch an der alten Stelle auf seinem Träger steht.
      const seatId = rec.carrier ?? t.carrier;
      delete home.carrier;
      const seat = seatId ? getOne(db, 'tokens', toToken, seatId, advId) : null;
      const fits = seat && mountable(home, seat, ridersOn(carry, home));
      if (fits && onCarrier(seat, home, sc.gridSize)) home.carrier = seat.id;
      // Wieder oben im Sattel bzw. zurück am Boden, von dem die Figur aufgestiegen ist.
      if (home.carrier) home.elevation = heightOf(seat!);
      else if (t.carrier && !t.conditions.includes('flying')) home.elevation = 0;
      const { x, y, elevation = 0 } = home;
      update(db, 'tokens', t.id, { x, y, elevation, carrier: home.carrier ?? null });
      liftAlong(carry, home, elevation - heightOf(t));
      announceCarriers(carry, home);
      rooms.broadcastTokenPath(advId, home, back, true);
      rooms.broadcastEntity(advId, 'token', home);
      carryAlong(carry, t, home, sc);
      // Im selben Zug gezählte Strecke zurückgeben.
      if (rec.dist > 0 && rec.combatantId && rec.turn === turn)
        saveCombat(db, rooms, advId, refundMove(adv.combat, rec.combatantId, rec.dist, rec.ride));
      return;
    }
    case 'token.hpDelta': {
      // Erst alle prüfen (fremde ID → nichts ändern), dann anwenden; verknüpfte Bögen ziehen mit.
      const targets = [...new Set(msg.ids)].map(token);
      // Spieler: nur eigene Figuren (direkt oder über den eigenen Bogen).
      if (playerId && !extras.healing) {
        for (const t of targets) {
          const ownSheet = t.characterId && mine(character(t.characterId).ownerPlayerId);
          if (!mine(t.ownerPlayerId) && !ownSheet) deny();
        }
      }
      // Schadensart: Resistenz/Immunität/Verwundbarkeit je Ziel (vor temporären LP).
      const mayStillDie = (c: Character) => mayCountDeath(c) || mbMayDie(c);
      const partsOf = (t: Token) =>
        [{ amount: -msg.delta, damageType: msg.damageType }, ...(msg.extra ?? [])].map((x) => ({
          type: x.damageType,
          amount: applyDefense(x.amount, tokenDefense(db, advId, t, x.damageType)),
        }));
      const deltaOf = (t: Token) =>
        msg.delta < 0
          ? -partsOf(t).reduce((sum, x) => sum + x.amount, 0)
          : (extras.healing?.get(t.id) ?? msg.delta);
      /** Schadensarten, die durchkamen. */
      const typesOf = (t: Token) =>
        msg.delta < 0 ? partsOf(t).flatMap((x) => (x.amount > 0 && x.type ? [x.type] : [])) : [];
      const hitTypes = new Map(targets.map((t) => [t.id, typesOf(t)]));
      const source = isGm || extras.healing ? msg.source : undefined;
      if (source && msg.delta < 0) requireSettledId({ db, advId }, source);
      /** Durchhaltevermögen, Untote Zähigkeit: 1 TP statt 0. */
      const staysUp = (t: Token): boolean => {
        const before = t.hp ?? t.hpMax ?? 0;
        const damage = -deltaOf(t);
        if (damage <= 0 || before <= 0 || !t.characterId || character(t.characterId).form)
          return false;
        const excess = damage - (t.hpTemp ?? 0) - before;
        const blow = { damage, excess, types: hitTypes.get(t.id) ?? [], source };
        return standsFast(asGmCtx(ctx), t, blow, serverRng);
      };
      const stand = hpSnapshot(db, advId);
      const logged: HpLogTarget[] = [];
      const log = (t: Token, delta: number) =>
        logged.push(hpLogTarget(conditionCtxOf(ctx), t, delta));
      const sheetsDone = new Set<string>();
      const keyOf = (t: Token) => t.characterId ?? t.id;
      /** Eigene TP unter gerade gefallenen Gestalten. */
      const formHp = new Map<string, number>();
      for (const t of targets) {
        // Schaden zieht zuerst temporäre LP ab.
        const change = applyHpChange(t, deltaOf(t));
        const { hpTemp } = change;
        const falls = change.hp === 0 && !(t.characterId && sheetsDone.has(t.characterId));
        const stood = falls && staysUp(t);
        const hp = stood ? 1 : change.hp;
        if (hp === null) continue;
        const shown = msg.delta < 0 ? deltaOf(t) : hp - (t.hp ?? t.hpMax ?? 0);
        if (hp === t.hp && hpTemp === t.hpTemp) {
          // Voll geheilt, aber etwa blind: Der Eintrag nimmt auch das zurück.
          if (extras.ends?.some((x) => t.conditions.includes(x)) && !sheetsDone.has(keyOf(t))) {
            sheetsDone.add(keyOf(t));
            log(t, 0);
            continue;
          }
          // Schaden bei 0 TP ändert nur die Todesrettung bzw. tötet (Mörk Borg); wer bei 1 TP
          // standhielt, hat dafür bezahlt.
          const sheet = t.characterId ? character(t.characterId) : null;
          if (shown < 0 && sheet && !sheetsDone.has(sheet.id) && (stood || mayStillDie(sheet))) {
            sheetsDone.add(sheet.id);
            log(t, shown);
          }
          continue;
        }
        if (!t.characterId) {
          log(t, shown);
          update(db, 'tokens', t.id, { hp, hp_temp: hpTemp });
          rooms.broadcastEntity(advId, 'token', token(t.id));
          continue;
        }
        // Mehrere Figuren desselben Bogens treffen ihn nur einmal.
        if (sheetsDone.has(t.characterId)) continue;
        sheetsDone.add(t.characterId);
        log(t, shown);
        if (character(t.characterId).form && t.hp !== null && hp <= 0) {
          // Gestalt fällt: Restschaden trifft die eigenen TP.
          const excess = Math.max(0, -deltaOf(t) - (t.hpTemp ?? 0) - t.hp);
          writeHpToSheet(t.characterId, hp, undefined, hpTemp);
          const own = revertForm(formCtx(), t.characterId, excess);
          formHp.set(t.characterId, own ?? 0);
          continue;
        }
        update(db, 'tokens', t.id, { hp, hp_temp: hpTemp });
        writeHpToSheet(t.characterId, hp, undefined, hpTemp);
        syncTokensFromSheet(t.characterId, t.id);
        dropBareForm(formCtx(), t.characterId);
      }
      if (source && msg.delta < 0) mbWearArmor(conditionCtxOf(ctx), source, msg.ids);
      // Vor den Folgen (Konzentrationswurf) ins Protokoll; gemerkt wird am Ende alles zusammen.
      const entry =
        logged.length > 0 &&
        addMessage(ctx, {
          kind: 'system',
          text: '',
          roll: null,
          hidden: false,
          characterName: null,
          target: null,
          about: logged.map((x) => x.tokenId),
          hp: {
            targets: logged,
            undo: true,
            ...(source ? { source } : {}),
            ...(extras.auto ? { auto: true as const } : {}),
          },
        });
      // Spielercharaktere: 0 TP = bewusstlos, Schaden bei 0 TP = Misserfolg beim Todesrettungswurf.
      const deathSeen = new Set<string>();
      const struck: MbHit[] = [];
      for (const t of targets) {
        if (!t.characterId || deathSeen.has(t.characterId)) continue;
        deathSeen.add(t.characterId);
        const damage = Math.max(0, -deltaOf(t) - (t.hpTemp ?? 0));
        const before = t.hp === null ? null : t.hp + (formHp.get(t.characterId) ?? 0);
        deathAfterHp(conditionCtxOf(ctx), t.characterId, before, damage);
        woundAfterHp(conditionCtxOf(ctx), t.characterId, before, damage, serverRng);
        sdAfterHp(conditionCtxOf(ctx), t.characterId, before, damage);
        mbAfterHp(conditionCtxOf(ctx), t.characterId, before, damage, serverRng);
        rageAfterHp(conditionCtxOf(ctx), t.characterId, Math.max(0, -deltaOf(t)));
        sacredAfterHp(conditionCtxOf(ctx), t.characterId);
        struck.push({ id: t.characterId, before, damage });
        syncTokensFromSheet(t.characterId);
      }
      // Taumelhieb an der Untoten Zähigkeit verbraucht: Kampfstand neu lesen.
      ctx.adv = { ...ctx.adv, combat: getAdventure(db, advId)?.combat ?? ctx.adv.combat };
      const stopped = stopRegeneration({ db, advId }, ctx.adv.combat, hitTypes);
      if (stopped) commitCombat(stopped);
      // Verletzt: Wer gezielt hat, verliert das Ziel aus den Augen.
      const hurt = new Set(struck.filter((x) => x.damage > 0).map((x) => x.id));
      const aiming = (c: Combatant) => {
        const sheetId =
          c.characterId ??
          (c.tokenId && getOne(db, 'tokens', toToken, c.tokenId, advId)?.characterId);
        return !!c.aim && !!sheetId && hurt.has(sheetId);
      };
      if (ctx.adv.combat.combatants.some(aiming))
        commitCombat({
          ...ctx.adv.combat,
          combatants: ctx.adv.combat.combatants.map((c) => (aiming(c) ? loseAim(c) : c)),
        });
      mbMoraleAfter(asGmCtx(ctx), struck, serverRng, ctx.adv.combat);
      // Schaden (auch auf temporäre LP) verlangt Konzentrationswurf; je Bogen einmal.
      if (msg.delta < 0) {
        const seen = new Set<string>();
        for (const t of targets) {
          const key = t.characterId ?? t.id;
          const taken = -deltaOf(t);
          if (t.hp === null || taken <= 0 || seen.has(key)) continue;
          seen.add(key);
          concentrationDamage(conditionCtxOf(ctx), t.id, taken, token(t.id).hp, serverRng);
          endByDamage(ctx, t.id, source);
          endGrips(ctx, t.id, token(t.id).hp);
        }
        dropFallenSummons(conditionCtxOf(ctx));
      }
      if (extras.ends) {
        const { combat } = ctx.adv;
        const next = cureWithHeal(asGmCtx(ctx), combat, targets, extras.ends);
        if (next !== combat) commitCombat(next);
      }
      if (entry) rememberHpUndo(db, advId, entry.id, stand);
      if (!extras.auto) mbNoteApplied({ db, rooms, advId }, source);
      return;
    }
    case 'sheet.log':
      sendSheetLog({ db, rooms, advId, conn }, msg.characterId);
      return;
    case 'sheet.undo':
      undoSheetStep({ ...undoCtx(), viewer: conn.viewer }, msg.id);
      return;
    case 'hp.undo':
      undoHp({ ...undoCtx(), viewer: conn.viewer }, msg.messageId);
      return;
    case 'heal.apply':
    case 'heal.share': {
      const healCtx = {
        ...conditionCtxOf(ctx),
        viewer: conn.viewer,
        activeSceneId: adv.activeSceneId,
      };
      const give: GiveHeal = (healing, source, ends) => {
        const ids = [...healing.keys()];
        const delta = Math.max(...healing.values());
        const change = { type: 'token.hpDelta', ids, delta, source } as const;
        runAction(db, rooms, conn, change, groupScene, {
          healing,
          ...(ends ? { ends } : {}),
          ...(extras.auto ? { auto: true as const } : {}),
        });
      };
      if (msg.type === 'heal.share') shareHeal(healCtx, msg, give);
      else applyHeal(healCtx, msg, give);
      return;
    }
    case 'token.delete':
      deleteToken(token(msg.id));
      return;
    case 'token.deleteMany': {
      const find = (id: string) => getOne(db, 'tokens', toToken, id, advId);
      const sceneId = msg.ids.map(find).find((t) => t !== null)?.sceneId ?? notFound('token');
      for (const id of new Set(msg.ids)) {
        // Frisch lesen: Mit einer Beschwörung kann eine weitere schon verschwunden sein.
        const t = find(id);
        if (t?.sceneId === sceneId) deleteToken(t);
      }
      return;
    }

    case 'handout.create': {
      if (msg.assetId) requireHandoutAsset(ctx, msg.assetId);
      const id = newId();
      db.prepare(
        'INSERT INTO handouts (id, adventure_id, title, body, asset_id, folder, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      ).run(id, advId, msg.title, msg.body, msg.assetId, msg.folder ?? '', Date.now());
      rooms.broadcastEntity(advId, 'handout', handout(id));
      return;
    }
    case 'handout.update': {
      handout(msg.id);
      if (msg.assetId) requireHandoutAsset(ctx, msg.assetId);
      let playerIds: string | undefined;
      if (msg.playerIds) {
        for (const p of msg.playerIds) requirePlayer(ctx, p);
        playerIds = JSON.stringify([...new Set(msg.playerIds)]);
      }
      update(db, 'handouts', msg.id, {
        title: msg.title,
        body: msg.body,
        asset_id: msg.assetId,
        visibility: msg.visibility,
        player_ids: playerIds,
        folder: msg.folder,
        updated_at: Date.now(),
      });
      rooms.broadcastEntity(advId, 'handout', handout(msg.id));
      return;
    }
    case 'handout.delete': {
      handout(msg.id);
      db.prepare('DELETE FROM handouts WHERE id = ?').run(msg.id);
      rooms.broadcastRemove(advId, 'handout', msg.id);
      unlinkHandout(db, rooms, advId, msg.id);
      if (rooms.stage(advId)?.handoutId === msg.id) rooms.setStage(advId, null);
      return;
    }

    case 'stage.show':
      rooms.setStage(advId, buildStage(db, advId, msg));
      return;
    case 'stage.page':
      rooms.setStage(advId, turnStagePage(rooms.stage(advId), msg.n, msg.page));
      return;
    case 'stage.close':
      rooms.setStage(advId, null);
      return;

    case 'screen.set':
    case 'screen.spot':
    case 'screen.frame':
      handleScreen({ db, rooms, conn, view: stored.tableView }, msg);
      return;

    case 'note.create': {
      if (msg.sceneId) scene(msg.sceneId);
      const id = newId();
      db.prepare(
        'INSERT INTO notes (id, adventure_id, title, body, scene_id, folder, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      ).run(id, advId, msg.title, msg.body, msg.sceneId, msg.folder ?? '', Date.now());
      rooms.broadcastEntity(advId, 'note', note(id));
      return;
    }
    case 'note.update': {
      note(msg.id);
      if (msg.sceneId) scene(msg.sceneId);
      update(db, 'notes', msg.id, {
        title: msg.title,
        body: msg.body,
        scene_id: msg.sceneId,
        folder: msg.folder,
        updated_at: Date.now(),
      });
      rooms.broadcastEntity(advId, 'note', note(msg.id));
      return;
    }
    case 'note.delete': {
      note(msg.id);
      db.prepare('DELETE FROM notes WHERE id = ?').run(msg.id);
      rooms.broadcastRemove(advId, 'note', msg.id);
      return;
    }
    case 'folder.rename':
      renameFolder({ db, rooms, advId }, msg);
      return;
    case 'folder.place':
      placeEntry({ db, rooms, advId }, msg);
      return;

    case 'character.create': {
      if (!knownTemplate(advId, msg.templateId)) throw new ActionError('unknownTemplate');
      insertCharacter(
        msg.name,
        msg.templateId,
        msg.ownerPlayerId,
        JSON.stringify(editionMark(msg.templateId, adv.edition)),
      );
      return;
    }
    case 'npc.create': {
      if (!knownTemplate(advId, msg.templateId)) throw new ActionError('unknownTemplate');
      const { place, note } = msg;
      const spot = place && scene(place.sceneId);
      const custom = note.value.trim() ? sheetJson([note]) : '[]';
      const id = insertCharacter(msg.name, msg.templateId, null, '{}', '[]', custom);
      if (!place || !spot) return;
      const x = Math.min(Math.max(place.x, 0), spot.mapWidth);
      const y = Math.min(Math.max(place.y, 0), spot.mapHeight);
      placeCharacter(character(id), spot.id, { x, y }, place.hidden);
      return;
    }
    case 'character.build':
    case 'character.build2024': {
      // Geführte Erstellung: Server prüft die Wahl und baut den Bogen (Sinne inklusive).
      const byBackground = msg.type === 'character.build2024';
      if (byBackground !== (rulesOf(adv.edition).creation === 'background'))
        throw new ActionError('chargenEdition');
      const rollId =
        msg.choice.method === 'roll'
          ? requireAbilityRoll(isGm ? 'gm' : playerId, Object.values(msg.choice.scores))
          : null;
      const book = bookOf(db, adv.id);
      let built;
      try {
        built =
          msg.type === 'character.build2024'
            ? buildCharacter2024(msg.choice, msg.lang ?? 'de', book)
            : buildCharacter(msg.choice, msg.lang ?? 'de', adv.edition, book);
      } catch (err) {
        if (err instanceof ChargenError) throw new ActionError(err.code);
        throw err;
      }
      const raised = raiseBuilt(
        built,
        msg,
        { edition: adv.edition, book, lang: msg.lang ?? 'de' },
        { rng: serverRng, hand },
      );
      const data = JSON.stringify(raised.built.values);
      if (data.length > SHEET_MAX_CHARS) throw new ActionError('sheetTooLarge');
      insertCharacter(msg.name, 'dnd5e', msg.ownerPlayerId, data, sheetJson(raised.built.items));
      useAbilityRoll(rollId);
      // NSC-Bögen kennen Spieler nicht.
      const npc = isGm && msg.ownerPlayerId === null;
      if (raised.log) addMessage(ctx, { ...raised.log, hidden: npc });
      return;
    }
    case 'character.buildShadowdark': {
      // Shadowdark: 3W6 der Reihe nach; TP, Talente und Gold würfelt der Server beim Bau.
      const rollId = requireAbilityRoll(
        isGm ? 'gm' : playerId,
        ASI_ABILITIES.map((k) => msg.choice.scores[k]),
        SD_ABILITY_ROLL_EXPRESSION,
        true,
      );
      const rolls = rollShadowdark(msg.choice, serverRng);
      let built;
      try {
        built = buildShadowdark(msg.choice, rolls, msg.lang ?? 'de');
      } catch (err) {
        if (err instanceof SdChargenError) throw new ActionError(err.code);
        throw err;
      }
      const data = JSON.stringify(built.values);
      if (data.length > SHEET_MAX_CHARS) throw new ActionError('sheetTooLarge');
      const owner = isGm ? msg.ownerPlayerId : playerId;
      insertCharacter(msg.name, 'shadowdark', msg.ownerPlayerId, data, sheetJson(built.items));
      useAbilityRoll(rollId);
      const params = {
        name: msg.name.trim(),
        hp: String(built.values['hpMax']),
        gold: String(rolls.gold),
        talents: built.talents.join(' · '),
      };
      addMessage(ctx, {
        kind: 'system',
        text: `${params.name} (Shadowdark): ${params.hp} TP, ${params.gold} Gold. Talent: ${params.talents}`,
        i18n: { key: 'logSdBuilt', params },
        roll: null,
        // NSC-Bögen kennen Spieler nicht.
        hidden: owner === null,
        characterName: null,
        target: null,
      });
      return;
    }
    case 'character.buildInvestigator': {
      // Call of Cthulhu, Delta Green: Server prüft Werte und Punkte, Glück würfelt er selbst.
      const { choice } = msg;
      const author = isGm ? 'gm' : playerId;
      const rolledStats = () =>
        choice.system === 'coc7'
          ? requireAbilityRoll(
              author,
              COC_STATS.keys.map((k) => choice.scores[k]),
              COC_STATS.rollExpression,
              COC_STATS.ordered,
              COC_STATS.fromRoll,
            )
          : requireAbilityRoll(author, Object.values(choice.scores), DG_STATS.rollExpression);
      const rollId = choice.method === 'roll' ? rolledStats() : null;
      const eduRollId =
        choice.system === 'coc7' && choice.eduRoll?.length
          ? requireAbilityRoll(author, choice.eduRoll, eduRollExpression(choice.age), true)
          : null;
      const luck = rollInvLuck(choice.system, choice.age, serverRng);
      let built;
      try {
        built = buildInvestigator(choice, luck, msg.lang ?? 'de');
      } catch (err) {
        if (err instanceof InvChargenError) throw new ActionError(err.code);
        throw err;
      }
      const data = JSON.stringify(built.values);
      if (data.length > SHEET_MAX_CHARS) throw new ActionError('sheetTooLarge');
      insertCharacter(msg.name, choice.system, msg.ownerPlayerId, data, sheetJson(built.items));
      useAbilityRoll(rollId);
      useAbilityRoll(eduRollId);
      if (luck === null) return;
      const params = { name: msg.name.trim(), luck: String(luck) };
      addMessage(ctx, {
        kind: 'system',
        text: `${params.name}: Glück 3W6 × 5 = ${params.luck}`,
        i18n: { key: 'logInvLuck', params },
        roll: null,
        // NSC-Bögen kennen Spieler nicht.
        hidden: isGm && msg.ownerPlayerId === null,
        characterName: null,
        target: null,
      });
      return;
    }
    case 'character.buildMorkBorg': {
      // Mörk Borg: Was offen bleibt, würfelt der Server; vorab gewürfelte Werte müssen stimmen.
      const { scores } = msg.choice;
      const rollId = scores
        ? requireAbilityRoll(
            isGm ? 'gm' : playerId,
            MB_ABILITY_KEYS.map((k) => scores[k]),
            MB_ABILITY_ROLL_EXPRESSION,
            true,
          )
        : null;
      let rolled;
      try {
        rolled = rollMorkBorg(msg.choice, serverRng);
      } catch (err) {
        if (err instanceof MbChargenError) throw new ActionError(err.code);
        throw err;
      }
      const lang = msg.lang ?? 'de';
      const built = buildMorkBorg(rolled, lang);
      const data = JSON.stringify(built.values);
      if (data.length > SHEET_MAX_CHARS) throw new ActionError('sheetTooLarge');
      const name = msg.name ?? rollMbName(serverRng);
      insertCharacter(name, MB_TEMPLATE, msg.ownerPlayerId, data, sheetJson(built.items));
      useAbilityRoll(rollId);
      const params = {
        name,
        cls: MB_CLASSES[rolled.cls].name[lang === 'en' ? 1 : 0],
        hp: String(built.values['hpMax']),
        omens: String(rolled.omens),
        silver: String(rolled.silver),
      };
      addMessage(ctx, {
        kind: 'system',
        text: `${name} (Mörk Borg, ${params.cls}): ${params.hp} TP, ${params.omens} Omen, ${params.silver} Silber.`,
        i18n: { key: 'logMbBuilt', params },
        roll: null,
        // NSC-Bögen kennen Spieler nicht.
        hidden: isGm && msg.ownerPlayerId === null,
        characterName: null,
        target: null,
      });
      return;
    }
    case 'character.update': {
      const c = character(msg.id);
      if (!isGm && (!mine(c.ownerPlayerId) || msg.ownerPlayerId !== undefined)) deny();
      if (msg.ownerPlayerId !== undefined) requirePlayer(ctx, msg.ownerPlayerId);
      let data: string | undefined;
      const sentItems = msg.items ? checkItemRolls(msg.items) : undefined;
      // Vorbereitete Zauber setzt nur `character.prepare` (Spieler); die SL darf direkt.
      // Inzwischen erkannt: Der alte Stand überschriebe die Wahrheit mit dem Decknamen.
      if (sentItems && !isGm && hasStaleSecret(c.items, sentItems))
        throw new ActionError('itemGone');
      // Ebenso kennen Spieler von Unerkanntem nur den Decknamen: Die Wahrheit kommt aus dem Bogen.
      const items =
        sentItems && !isGm ? keepSecrets(c.items, keepPrepared(c.items, sentItems)) : sentItems;
      // Sinne steuern Sicht und Regeln: nur die SL setzt sie (wie an der Figur).
      const allowed = msg.values
        ? isGm
          ? withoutMarker(msg.values)
          : withoutPrepKeys(
              Object.fromEntries(
                Object.entries(withoutMarker(msg.values)).filter(
                  ([k]) => !(SENSES as readonly string[]).includes(k),
                ),
              ),
            )
        : undefined;
      // Marken (Inspiration, Glücksmarke) vergibt nur die SL; ablegen darf der Spieler.
      const granted = allowed && !isGm ? withoutNewLuck(c, allowed) : allowed;
      // Magierrüstung vom Bogen gewirkt: Ihr Platz zählt im Regelstand 2024 für diesen Zug.
      const warded =
        granted?.[MAGE_ARMOR_KEY] === true &&
        c.values[MAGE_ARMOR_KEY] !== true &&
        spellSlots(c.values).some((s) => Number(granted[slotKey(s.level)] ?? s.left) < s.left)
          ? markSlotTurn({ db, advId, viewer: conn.viewer }, c, granted)
          : granted;
      const sent = warded && foldLineTicks(c.values, warded);
      const next = { ...c.values, ...sent };
      // RK folgt Ausrüstung und Attributen (wenn automatisch).
      const ac = acAfterUpdate(c, { ...c, values: next, items: items ?? c.items }, sent);
      if (sent || Object.keys(ac).length > 0) {
        // Mehr Erschöpfung (ab Stufe 4): TP auf das halbierte Maximum senken.
        const clamp = sent && 'exhaustion' in sent ? exhaustionHpClamp(adv.edition, next) : {};
        const merged = { ...next, ...ac, ...clamp };
        if (Object.keys(merged).length > SHEET_MAX_FIELDS) throw new ActionError('tooManyFields');
        data = JSON.stringify(merged);
        if (data.length > SHEET_MAX_CHARS) throw new ActionError('sheetTooLarge');
      }
      const typed = trackTypedHp(typedHpCtx(), sheetHpChange(typedHpCtx(), c, msg.values?.['hp']));
      update(db, 'characters', msg.id, {
        name: msg.name,
        data,
        custom: msg.custom ? sheetJson(msg.custom) : undefined,
        quick_rolls: msg.quickRolls
          ? JSON.stringify(
              checkQuickRolls(isGm ? msg.quickRolls : knownEffects(msg.quickRolls, c.quickRolls)),
            )
          : undefined,
        items: items ? sheetJson(items) : undefined,
        conditions: msg.conditions && JSON.stringify([...new Set(msg.conditions)]),
        owner_player_id: msg.ownerPlayerId,
      });
      const after = character(msg.id);
      rooms.broadcastEntity(advId, 'character', after);
      if (c.ownerPlayerId !== after.ownerPlayerId) {
        handOverTokens({ db, rooms, advId }, c, after.ownerPlayerId);
        refreshOffers({ db, rooms, advId });
        // Spieler kennen die Verknüpfung nur beim eigenen Bogen: Figuren neu verteilen.
        for (const t of linkedTokens(db, advId, c.id)) rooms.broadcastChanged(advId, 'token', t, t);
      }
      announceLuck(conditionCtxOf(ctx), c, after);
      if (after.values['hp'] !== c.values['hp']) lapseDying(c.id);
      if (
        msg.conditions ||
        (msg.values &&
          ['hp', 'hpMax', 'hpTemp', 'exhaustion', ...SENSES].some((k) => k in msg.values!)) ||
        // Berechnetes Maximum einer eigenen Vorlage.
        after.values['hpMax'] !== c.values['hpMax']
      )
        syncTokensFromSheet(msg.id);
      typed.log();
      if (msg.values?.['hp'] !== undefined)
        sdAfterTyped(conditionCtxOf(ctx), c.id, sheetNumber(c.values['hp']));
      exhaustionDeath(conditionCtxOf(ctx), c, after);
      const own = endFormAtZero(msg.id, msg.values?.['hp'])
        ? sheetNumber(character(msg.id).values['hp'])
        : undefined;
      if (msg.values?.['hpTemp'] !== undefined) dropBareForm(formCtx(), msg.id);
      sheetConcentration(ctx, c, msg.values?.['hp'], Boolean(msg.conditions), own);
      if (msg.conditions || ['hp', 'exhaustion'].some((k) => msg.values?.[k] !== undefined))
        dropFallenSummons(conditionCtxOf(ctx));
      typed.done();
      // Wird ein Spieler-Charakter zum NSC, verschwindet er bei den Spielern (visibleEntity liefert null).
      return;
    }
    case 'character.rest': {
      if (msg.kind === 'long' && ownsSheet(msg.id)) revertForm(formCtx(), msg.id);
      const c = restCharacter(usesCtx, msg.id, msg.kind);
      dimSacred(conditionCtxOf(ctx), c.id);
      lapseOffers({ db, rooms, advId }, ['focus', 'death', 'clock'], msg.id);
      if (msg.kind === 'long') {
        sdAfterHp(conditionCtxOf(ctx), c.id, sheetNumber(c.values['hp']), 0);
        syncTokensFromSheet(c.id);
      }
      addMessage(ctx, {
        kind: 'system',
        text: `${c.name} ${msg.kind === 'long' ? 'hält eine lange Rast' : 'hält eine kurze Rast'}.`,
        i18n: {
          key: msg.kind === 'long' ? 'logRestLong' : 'logRestShort',
          params: { name: c.name },
        },
        roll: null,
        // NSC-Bögen kennen Spieler nicht.
        hidden: c.ownerPlayerId === null,
        who: { name: c.id },
        characterName: null,
        target: null,
      });
      mbTakeRest(conditionCtxOf(ctx), c.id, msg.kind, serverRng);
      return;
    }
    case 'character.hitDie': {
      const r = hitDieCharacter(usesCtx, msg.id, msg.die, serverRng, hand);
      syncTokensFromSheet(r.c.id);
      const con = r.conMod === 0 ? '' : r.conMod > 0 ? ` +${r.conMod}` : ` ${r.conMod}`;
      const params = {
        name: r.c.name,
        die: String(msg.die),
        detail: `${r.roll}${con}`,
        hp: String(r.healed),
      };
      addMessage(ctx, {
        kind: 'system',
        text: `${params.name} gibt einen W${params.die} aus (${params.detail}): +${params.hp} TP.`,
        i18n: { key: r.own ? 'logHitDieHand' : 'logHitDie', params },
        roll: null,
        hidden: r.c.ownerPlayerId === null,
        who: { name: r.c.id },
        characterName: null,
        target: null,
      });
      return;
    }
    case 'party.rest': {
      const ids = partyCharacterIds(usesCtx);
      for (const id of ids) {
        // Keine Gestalt hält eine lange Rast durch.
        if (msg.kind === 'long') revertForm(formCtx(), id);
        const rested = restCharacter(usesCtx, id, msg.kind);
        dimSacred(conditionCtxOf(ctx), id);
        lapseOffers({ db, rooms, advId }, ['focus', 'death', 'clock'], id);
        if (msg.kind === 'long') {
          sdAfterHp(conditionCtxOf(ctx), id, sheetNumber(rested.values['hp']), 0);
          syncTokensFromSheet(id);
        }
      }
      addMessage(ctx, {
        kind: 'system',
        text:
          msg.kind === 'long'
            ? 'Die Gruppe hält eine lange Rast.'
            : 'Die Gruppe hält eine kurze Rast.',
        i18n: { key: msg.kind === 'long' ? 'logPartyRestLong' : 'logPartyRestShort', params: {} },
        roll: null,
        hidden: false,
        characterName: null,
        target: null,
      });
      // Rast kostet Spielzeit (1 bzw. 8 Stunden), Wirkungen laufen dabei ab.
      advanceTime(conditionCtxOf(ctx), REST_SECONDS[msg.kind]);
      for (const id of ids) mbTakeRest(conditionCtxOf(ctx), id, msg.kind, serverRng);
      return;
    }
    case 'character.prepare': {
      const r = prepareCharacter(usesCtx, msg.id, msg.spells);
      addMessage(ctx, {
        kind: 'system',
        text: `${r.c.name} bereitet ${r.count} Zauber vor.`,
        i18n: { key: 'logPrepared', params: { name: r.c.name, n: String(r.count) } },
        roll: null,
        // Welche Zauber, steht nur im Bogen; NSC-Bögen kennen Spieler nicht.
        hidden: r.c.ownerPlayerId === null,
        who: { name: r.c.id },
        characterName: null,
        target: null,
      });
      return;
    }
    case 'character.land': {
      landCharacter(usesCtx, msg.id, msg.land, msg.lang ?? 'de');
      return;
    }
    case 'character.tome': {
      tomeCharacter(usesCtx, msg.id, msg, msg.lang ?? 'de');
      return;
    }
    case 'character.levelUp': {
      const post = (m: NewMessage) => addMessage(ctx, m);
      const c = handleLevelUp({ ...usesCtx, post, rng: serverRng, hand }, msg);
      syncTokensFromSheet(c.id);
      return;
    }
    case 'character.delete': {
      const { portrait } = character(msg.id);
      for (const t of linkedTokens(db, advId, msg.id)) undressToken(db, t.id, portrait ?? null);
      const linked = linkedTokens(db, advId, msg.id);
      for (const t of linked) showBase(db, t, msg.id);
      db.prepare(
        'UPDATE tokens SET character_id = NULL WHERE character_id = ? AND adventure_id = ?',
      ).run(msg.id, advId);
      for (const t of linked) {
        rooms.broadcastEntity(advId, 'token', token(t.id));
        if (t.looks?.shown) syncCombatName({ db, rooms, advId }, t);
      }
      db.prepare('DELETE FROM characters WHERE id = ?').run(msg.id);
      rooms.broadcastRemove(advId, 'character', msg.id);
      refreshOffers({ db, rooms, advId });
      releasePortrait({ db, rooms, advId }, portrait);
      return;
    }

    case 'player.update': {
      requirePlayer(ctx, msg.id);
      const name =
        msg.name === undefined ? undefined : uniquePlayerName(db, advId, msg.name, msg.id);
      const read = () =>
        toPlayer(
          db.prepare('SELECT * FROM players WHERE id = ?').get(msg.id) as Record<string, unknown>,
        );
      const watched = read().spectator === true;
      update(db, 'players', msg.id, { name, color: msg.color, spectator: bool(msg.spectator) });
      rooms.broadcastEntity(advId, 'player', read());
      if (msg.spectator !== undefined && msg.spectator !== watched)
        rooms.setSpectator(advId, msg.id, msg.spectator);
      if (msg.spectator) releaseStandIn({ db, rooms, advId }, msg.id);
      return;
    }
    case 'rights.update': {
      const rights = normalizeRights({ ...adv.rights, ...msg.rights });
      db.prepare('UPDATE adventures SET player_rights = ? WHERE id = ?').run(
        JSON.stringify(rights),
        advId,
      );
      rooms.broadcastEntity(advId, 'adventure', toAdventure({ ...stored, rights }));
      return;
    }
    case 'rights.player': {
      const player = getOne(db, 'players', toPlayer, msg.id, advId) ?? notFound('player');
      // `null` fällt beim Normalisieren weg: wieder wie die Gruppe.
      const rights = normalizeOwnRights({ ...player.rights, ...msg.rights });
      update(db, 'players', msg.id, { rights: JSON.stringify(rights) });
      rooms.broadcastEntity(advId, 'player', { ...player, rights });
      return;
    }
    case 'game.pause': {
      if (msg.paused === stored.paused) return;
      db.prepare('UPDATE adventures SET paused = ? WHERE id = ?').run(msg.paused ? 1 : 0, advId);
      rooms.broadcastEntity(advId, 'adventure', toAdventure({ ...stored, paused: msg.paused }));
      return;
    }
    case 'edition.set':
      setEdition(
        {
          db,
          rooms,
          advId,
          commitCombat,
          sync: syncTokensFromSheet,
          post: (m) => addMessage(ctx, m),
        },
        stored,
        msg.edition,
      );
      return;
    case 'autoHp.set':
      setAutoHp({ db, rooms, advId }, stored, msg.mode);
      return;
    case 'player.absence':
      setAbsence({ db, rooms, advId, viewer: conn.viewer, post: (m) => addMessage(ctx, m) }, msg);
      return;
    case 'player.scene': {
      requirePlayer(ctx, msg.id);
      // Aktive Szene = „mit der Gruppe“: kein eigener Eintrag nötig.
      const target =
        msg.sceneId && msg.sceneId !== adv.activeSceneId ? scene(msg.sceneId).id : null;
      const before = db.prepare('SELECT * FROM players WHERE id = ?').get(msg.id) as Record<
        string,
        unknown
      >;
      if ((toPlayer(before).sceneId ?? null) === target) return;
      db.prepare('UPDATE players SET scene_id = ? WHERE id = ?').run(target, msg.id);
      refreshSceneAudio({ db, rooms, advId });
      rooms.broadcastEntity(advId, 'player', { ...toPlayer(before), sceneId: target });
      rooms.resyncPlayer(advId, msg.id);
      return;
    }
    case 'player.remove': {
      requirePlayer(ctx, msg.id);
      const pid = msg.id;
      releaseStandIn({ db, rooms, advId }, pid);
      const ids = (sql: string) =>
        (db.prepare(sql).all(pid, advId) as { id: string }[]).map((r) => String(r.id));
      const tokenIds = ids('SELECT id FROM tokens WHERE owner_player_id = ? AND adventure_id = ?');
      const charIds = ids(
        'SELECT id FROM characters WHERE owner_player_id = ? AND adventure_id = ?',
      );
      const noteIds = ids('SELECT id FROM player_notes WHERE player_id = ? AND adventure_id = ?');
      const handouts = (
        db.prepare('SELECT * FROM handouts WHERE adventure_id = ?').all(advId) as Record<
          string,
          unknown
        >[]
      )
        .map(toHandout)
        .filter((h) => h.playerIds.includes(pid));
      let loreIds: string[] = [];
      tx(db, () => {
        db.prepare('UPDATE tokens SET owner_player_id = NULL WHERE owner_player_id = ?').run(pid);
        db.prepare('UPDATE characters SET owner_player_id = NULL WHERE owner_player_id = ?').run(
          pid,
        );
        for (const h of handouts) {
          db.prepare('UPDATE handouts SET player_ids = ? WHERE id = ?').run(
            JSON.stringify(h.playerIds.filter((p) => p !== pid)),
            h.id,
          );
        }
        loreIds = dropLorePlayer(db, advId, pid);
        deleteMacros(db, advId, pid);
        db.prepare('DELETE FROM players WHERE id = ?').run(pid);
      });
      dropAnswer({ db, rooms, advId }, pid);
      refreshOffers({ db, rooms, advId });
      refreshSceneAudio({ db, rooms, advId });
      rooms.closeWhere(
        advId,
        (c) => c.viewer.role === 'player' && c.viewer.playerId === pid,
        4403,
        'Entfernt',
      );
      // Erreicht nur, wer den Eintrag kennt: die SL bei geteilten.
      for (const n of noteIds) rooms.broadcastRemove(advId, 'playerNote', n);
      rooms.broadcastRemove(advId, 'player', pid);
      for (const t of tokenIds) rooms.broadcastEntity(advId, 'token', token(t));
      for (const c of charIds) rooms.broadcastEntity(advId, 'character', character(c));
      for (const h of handouts) rooms.broadcastEntity(advId, 'handout', handout(h.id));
      rooms.broadcastLore(advId, loreIds);
      return;
    }

    case 'chat.send': {
      const text = msg.text.trim();
      if (!text) return;
      if (msg.big && !isGm) deny();
      const said = addMessage(ctx, {
        kind: 'chat',
        text,
        roll: null,
        hidden: false,
        characterName: speakerName(ctx, msg.as),
        who: { speaker: msg.as },
        target: null,
        whisperTo: whisperRecipients(ctx, msg.to),
        ...(msg.language
          ? { language: spokenLanguage(db, advId, conn.viewer, msg.language, msg.as) }
          : {}),
        // Reden dürfen alle am Tisch miteinander; nur NSC der SL sprechen auf ihrer Szene.
        about: isGm ? msg.as : null,
      });
      if (msg.as) rooms.broadcastSpeech(advId, said, msg.as, msg.big ?? false);
      return;
    }
    case 'dice.roll': {
      const characterName = speakerName(ctx, msg.as);
      // W20-Wurf vom Bogen: Erschöpfung des Sprechers gibt Nachteil (Attribut ab 1, sonst ab 3).
      // Segnen/Verderben: ±1W4 auf Angriffs- und Rettungswürfe vom Bogen.
      // Heimlichkeit (Shadowdark auch Schwimmen) in Rüstung mit Nachteil (Bogenfeld).
      const plainExpression = (m: typeof msg): string => {
        if (!m.as) return m.expression;
        // Schadenswurf ohne Angriff: Der Kampfrausch zählt auch hier.
        if (!m.rollKind) return m.expression + looseTerm(m.as, m);
        const who = attacker({ db, advId }, null, m.as);
        const armorDis =
          m.rollKind === 'check' && m.field !== undefined && who.armorDis.includes(m.field);
        const tired = exhaustedExpression(
          adv.edition,
          m.expression,
          who.exhaustion,
          m.rollKind,
          armorDis,
        );
        const sheet = sheetOfSpeaker(m.as);
        const steady =
          m.rollKind === 'save' && staggeredSpeaker(m.as)
            ? withAdvantage(
                tired,
                combineAdvantage(expressionAdvantage(tired), [
                  { reason: 'effect', effect: 'disadvantage' },
                ]),
              )
            : tired;
        const raged = ragedExpression(steady, sheet?.values, m.field);
        const buffed =
          (m.rollKind === 'attack' ? looseAttack(raged, sheet, m.label) : raged) +
          (m.rollKind === 'check' ? '' : buffRollTerm(buffsOf({ db, advId }, m.as))) +
          (m.rollKind === 'save' ? auraSaveTerm({ db, advId }, m.as) : '');
        const final = withEffects({ db, advId }, m.as, m.rollKind, buffed);
        return sheetEdge(m).apply(final, m.expression, tired, steady, buffed);
      };
      /** Merkmale des Bogens zu einem Wurf ohne Ziel (Sonnenlicht, Halblingsglück …). */
      const sheetEdge = ({ as, rollKind, field }: typeof msg): TraitEdge =>
        traitEdge(
          { db, advId },
          rollKind && as,
          rollKind === 'save'
            ? { kind: 'save', ability: saveAbilityOf(field) ?? undefined }
            : { kind: rollKind ?? 'check', field },
        );
      /** Vom Taumelhieb getroffen: Nachteil auf den nächsten Rettungswurf. */
      const staggeredSpeaker = (as: string): Combatant | undefined => {
        const c = ctx.adv.combat.active ? speakerCombatant(econ, as) : undefined;
        return isStaggered(c) ? c : undefined;
      };
      /** Angriff ohne Ziel: Tollkühner Angriff und Geheiligte Waffe zählen auch hier. */
      const looseAttack = (expression: string, sheet: Character | null, label?: string) => {
        const weapon = weaponByLabel(sheet?.items ?? [], label);
        const reckless =
          !!sheet &&
          strengthAttack(adv.edition, sheet, weapon ?? fistOf(sheet, label), false) &&
          recklessNow({ db, advId }, ctx.adv.combat, sheet.id);
        const sources = [
          ...(reckless ? [{ reason: 'reckless', effect: 'advantage' } as const] : []),
          ...(ctx.adv.combat.active && isSapped(msg.as ? speakerCombatant(econ, msg.as) : undefined)
            ? [{ reason: 'sapped', effect: 'disadvantage' } as const]
            : []),
        ];
        const mode = combineAdvantage(expressionAdvantage(expression), sources);
        return (
          (sources.length ? withAdvantage(expression, mode) : expression) +
          sacredTerm(sheet, weapon)
        );
      };
      const looseRage = (as: string, label = ''): string => {
        const sheet = label.endsWith(' ⚔') ? sheetOfSpeaker(as) : null;
        const weapon = weaponByLabel(sheet?.items ?? [], label) ?? fistOf(sheet, label);
        return rageTerm(adv.edition, sheet, weapon, false);
      };
      /** Ohne Wurfart: Schaden bekommt Kampfrausch und Effekte, Proben in Mörk Borg nur die Effekte. */
      const looseTerm = (as: string, { label = '', field }: typeof msg): string => {
        const fx = effectsOf({ db, advId }, as);
        if (label.endsWith(' ⚔')) return looseRage(as, label) + effectTerm(fx, 'damage');
        const sheet = field === undefined ? null : sheetOfSpeaker(as);
        return sheet && isMb(sheet) && checkField(sheet.templateId, field!)
          ? effectTerm(fx, 'check')
          : '';
      };
      try {
        const rng = (sides: number) => randomInt(1, sides + 1);
        const attackCtx = {
          db,
          advId,
          activeSceneId: adv.activeSceneId,
          viewer: conn.viewer,
          combat: adv.combat,
        };
        // Angriffe würfelt resolveAttack selbst (Vorteil/Nachteil aus Zuständen).
        // Aktionsökonomie: Angriffe zählen auch ohne Angabe (Mehrfachangriff beachtet).
        // Bereitgehaltene Aktion: kostet die Reaktion, Zauberplatz ist schon verbraucht.
        const release = msg.readied ? planReleaseChecked(ctx, econ, msg.as, msg.label) : undefined;
        const heal =
          msg.heal && msg.as && !msg.attack
            ? planHeal(attackCtx, msg.as, msg.label ?? '', msg.heal, extras)
            : null;
        const sleep =
          msg.sleep && planSleep(attackCtx, sheetOfSpeaker(msg.as), msg, msg.sleep.targetIds);
        // Jünger des Lebens: 2 + Grad zusätzlich, für jedes Ziel des Zaubers.
        const bonus =
          msg.heal && msg.as && !msg.attack
            ? discipleBonus(adv.edition, sheetOfSpeaker(msg.as), msg.label, msg.use?.slot)
            : 0;
        const blessed = bonus ? `+${bonus}` : '';
        const offhand = extras.free
          ? null
          : planOffhand(
              econ,
              sheetOfSpeaker(msg.as),
              msg.rollKind === 'attack' || msg.attack ? msg.label : undefined,
            );
        const cost =
          extras.free || offhand?.nick
            ? undefined
            : (potionCost(msg) ?? msg.cost ?? (msg.attack ? 'attack' : undefined));
        const spent = release?.combat ?? planSpend(econ, msg.as, cost);
        // Nach den Augen erst fragen, wenn der Vorrat reicht.
        if (hand && !release?.readied.spell) planUse(usesCtx, msg.as, msg.use);
        // Prozentwurf vom Bogen: Wert und Ausdruck rechnet der Server.
        const percent = msg.attack ? null : planPercent({ db, advId }, msg);
        const { roll, attack, used, autoCrit, damage } = msg.attack
          ? resolveAttack(
              attackCtx,
              msg.expression,
              msg.as,
              { ...msg.attack, label: msg.label, free: extras.free },
              rng,
              hand,
            )
          : {
              roll: percent
                ? { ...throwDice(hand, percent.expression, rng), percent: percent.mark }
                : sheetEdge(msg).note(throwDice(hand, plainExpression(msg) + blessed, rng)),
              attack: null,
              used: null,
              autoCrit: false,
              damage: undefined,
            };
        // Erst nach allen Prüfungen abbuchen: scheitert der Wurf, bleibt der Vorrat.
        const paid = !release?.readied.spell && costsSlot({ db, advId }, msg.as, msg.use);
        const slot = release?.readied.spell
          ? (release.readied.slot ?? null)
          : spendForRoll(usesCtx, msg.as, msg.use);
        if (spent) commitCombat(spent);
        if (offhand) commitCombat(offhand.mark(ctx.adv.combat));
        if (msg.attack || msg.rollKind === 'attack') {
          const { combat } = ctx.adv;
          const ids = msg.attack?.targetIds ?? [];
          const next = spendMarks({ db, advId }, combat, msg.as, ids, !!used?.brutal);
          if (next !== combat) commitCombat(next);
        }
        const steadied = msg.rollKind === 'save' && msg.as ? staggeredSpeaker(msg.as) : undefined;
        if (steadied) commitCombat(consumeStagger(ctx.adv.combat, new Set([steadied.id])));
        rechargeUsed(msg.as, msg.label);
        if (used?.helpers.length) commitCombat(consumeHelp(ctx.adv.combat, used.helpers));
        // Angriff verrät den Versteckten.
        if (used?.reveal && msg.as) revealAttacker(conditionCtxOf(ctx), msg.as);
        const hidden = Boolean(msg.hidden);
        const sent = addMessage(ctx, {
          attack: attack && extras.mob ? { ...attack, mob: extras.mob } : attack,
          ...(heal ? { heal } : {}),
          kind: 'roll',
          text: msg.label?.trim() ?? '',
          roll,
          hidden,
          characterName,
          who: { speaker: msg.as },
          target: percent?.target ?? msg.target ?? null,
          // Besitzer der Ziele lesen immer mit (Reaktion, Rettungswurf), auch von anderswo.
          ...(msg.attack
            ? { sceneId: adv.activeSceneId, about: msg.attack.targetIds }
            : heal
              ? { sceneId: adv.activeSceneId, about: heal.targets.map((x) => x.tokenId) }
              : sleep
                ? { sceneId: adv.activeSceneId, about: sleep }
                : { about: msg.as }),
          reactions: reactionsFor(
            reactionCtx(),
            { attack, roll, hidden, paid, label: msg.label },
            msg.as,
            open(slot),
          ),
        });
        if (sleep?.length) {
          const before = hpSnapshot(db, advId);
          const slumber = putToSleep(asGmCtx(ctx), ctx.adv.combat, sent, sleep);
          if (slumber.combat !== ctx.adv.combat) commitCombat(slumber.combat);
          loseFocus(ctx, slumber.asleep);
          rememberHpUndo(db, advId, sent.id, before);
        }
        const marked = settleMarks({ db, rooms, advId }, sent);
        if (marked) ctx.adv = { ...ctx.adv, combat: marked };
        // Spieler: Folge nur aus dem eigenen Bogen (Gestalt, Begleiter), nie aus der Nachricht.
        const hitEffect = isGm
          ? msg.attack?.hitEffect
          : msg.attack && sheetEffect(sheetOfSpeaker(msg.as), msg.label);
        if (hitEffect) strikeEffect(ctx, sent, msg.as, hitEffect);
        if (msg.attack?.onHit) applyRider(ctx, sent, msg.as, msg.attack.onHit, rng);
        // Auch ohne gewähltes Ziel: ein Waffenwurf vom Bogen ist ein Angriff.
        const armed = weaponByLabel(sheetOfSpeaker(msg.as)?.items ?? [], msg.label);
        if (msg.attack || armed) feedRageByAttack(conditionCtxOf(ctx), ctx.adv.combat, msg.as);
        if (release) endReadied(conditionCtxOf(ctx), msg.as, 'released');
        if (release ? release.readied.concentration : msg.concentration)
          startConcentration(conditionCtxOf(ctx), msg.as, sent.text || '?', sent.id, sent.hidden);
        if (percent) {
          const reroll = percentRolled(ctx, advId, sent, percent.sheetId, roll, percent.target);
          if (reroll) rooms.broadcastMessage(advId, { ...sent, reroll });
        }
        const holder = msg.target === undefined ? luckHolder({ db, advId }, msg.as) : null;
        if (holder && msg.as && attackD20(roll) !== null && ownerSees(db, advId, holder, sent)) {
          const { onHit } = msg.attack ?? {};
          const reroll = noteReroll(ctx, advId, sent.id, holder.id, {
            as: msg.as,
            ...(damage ? { damage } : {}),
            ...(autoCrit ? { autoCrit } : {}),
            ...(onHit ? { onHit } : {}),
            ...(hitEffect ? { hitEffect } : {}),
          });
          rooms.broadcastMessage(advId, { ...sent, reroll });
        }
      } catch (err) {
        if (err instanceof DiceError)
          throw new ActionError('diceExpression', { ...err.params, reason: err.code });
        throw err;
      }
      return;
    }

    case 'spell.cast': {
      const characterName = speakerName(ctx, msg.as);
      const rng = (sides: number) => randomInt(1, sides + 1);
      const cc = conditionCtxOf(ctx);
      const saveCtx = { db, advId, activeSceneId: adv.activeSceneId, viewer: conn.viewer };
      try {
        const release = msg.readied ? planReleaseChecked(ctx, econ, msg.as, msg.label) : undefined;
        const spent =
          release?.combat ?? planSpend(econ, msg.as, potionCost(msg) ?? msg.cost ?? 'action');
        if (hand && !release?.readied.spell) planUse(usesCtx, msg.as, msg.use);
        const { hampered, spared, unharmed } = extras;
        const cast = castSpell(
          saveCtx,
          {
            ...msg,
            ...(hampered ? { hampered } : {}),
            ...(spared ? { spared } : {}),
            ...(unharmed ? { unharmed } : {}),
            magic: isMagicSource(cc, msg.as, msg.label),
          },
          rng,
          hand,
        );
        const { roll } = cast;
        const offer = roll && empowerOffer(cc, msg.as, msg.label, adv.combat);
        const { durationFactor } = extras;
        const save = {
          ...cast.save,
          ...(offer ? { empower: offer } : {}),
          ...(msg.buff && durationFactor ? { buffFactor: durationFactor } : {}),
        };
        const paid = !release?.readied.spell && costsSlot({ db, advId }, msg.as, msg.use);
        const slot = release?.readied.spell
          ? (release.readied.slot ?? null)
          : spendForRoll(usesCtx, msg.as, msg.use);
        if (spent) commitCombat(spent);
        rechargeUsed(msg.as, msg.label);
        const hidden = Boolean(msg.hidden);
        const sent = addMessage(ctx, {
          kind: roll ? 'roll' : 'chat',
          text: msg.label,
          roll,
          save,
          hidden,
          characterName,
          who: { speaker: msg.as },
          target: null,
          sceneId: adv.activeSceneId,
          about: msg.targetIds,
          reactions: reactionsFor(
            reactionCtx(),
            { roll, hidden, paid, targets: roll ? msg.targetIds : [] },
            msg.as,
            open(slot),
          ),
        });
        if (release) endReadied(conditionCtxOf(ctx), msg.as, 'released');
        // Dauerwirkungen (Verderben, Verlangsamen) sind immer Konzentration.
        if (release ? release.readied.concentration : msg.concentration || msg.buff)
          startConcentration(conditionCtxOf(ctx), msg.as, msg.label, sent.id, sent.hidden);
      } catch (err) {
        if (err instanceof DiceError)
          throw new ActionError('diceExpression', { ...err.params, reason: err.code });
        throw err;
      }
      return;
    }
    case 'summon.cast':
    case 'summon.dismiss':
    case 'companion.add':
    case 'companion.remove': {
      const cc = conditionCtxOf(ctx);
      const cast = msg.type === 'summon.cast' ? msg : null;
      handleSummon(
        {
          ...cc,
          viewer: conn.viewer,
          activeSceneId: adv.activeSceneId,
          compendium: compendiumCtx,
          speaker: (as) => speakerName(ctx, as),
          spend: () => {
            if (!cast) return null;
            const spent = planSpend(econ, cast.as, potionCost(cast) ?? cast.cost ?? 'action');
            const slot = spendForRoll(usesCtx, cast.as, cast.use);
            if (spent) commitCombat(spent);
            return slot;
          },
          concentrate: (as, spell, messageId, hidden) =>
            startConcentration(cc, as, spell, messageId, hidden),
          announce: (label, characterName, hidden) =>
            addMessage(ctx, {
              kind: 'chat',
              text: label,
              roll: null,
              hidden,
              characterName,
              who: { speaker: cast?.as },
              target: null,
              sceneId: adv.activeSceneId,
            }).id,
          rng: serverRng,
        },
        msg,
      );
      return;
    }
    case 'form.take':
    case 'form.end':
      handleForm(formCtx(), msg);
      return;
    case 'spell.buff': {
      const characterName = speakerName(ctx, msg.as);
      const saveCtx = { db, advId, activeSceneId: adv.activeSceneId, viewer: conn.viewer };
      const targets = buffTargets(saveCtx, msg.targetIds);
      const max = buffMaxTargets(msg.buff, msg.use?.slot) + (extras.twinned ? 1 : 0);
      if (targets.length > max) throw new ActionError('buffTargets', { max });
      const spent = planSpend(econ, msg.as, potionCost(msg) ?? msg.cost ?? 'action');
      spendForRoll(usesCtx, msg.as, msg.use);
      if (spent) commitCombat(spent);
      const hidden = Boolean(msg.hidden);
      const sent = addMessage(ctx, {
        kind: 'chat',
        text: msg.label,
        roll: null,
        hidden,
        characterName,
        who: { speaker: msg.as },
        target: null,
        sceneId: adv.activeSceneId,
      });
      // Konzentrationszauber: alte Konzentration endet, neue hält die Wirkung.
      const cc = conditionCtxOf(ctx);
      if (!BUFFS[msg.buff].free) startConcentration(cc, msg.as, msg.label, sent.id, hidden);
      // Federfall ist eine Reaktion: Ein eben passierter Sturz zählt noch, damit ist er verbraucht.
      const caught =
        msg.buff === 'featherFall'
          ? targets.filter(
              (id) => !((isGm || mayCatch(cc, msg.as, id)) && catchFall(undoCtx(), id)),
            )
          : targets;
      const caster = casterKeyOf({ db, advId }, msg.as);
      applyBuff(cc, caster, msg.buff, caught, hidden, extras.durationFactor);
      return;
    }
    case 'spell.use': {
      // Nur Zauber (aus dem Gegenstand oder vom Bogen): Alles andere hat seinen eigenen Weg.
      if (msg.use.spell === undefined && !isSheetSpell(usesCtx, msg.as, msg.use))
        throw new ActionError('forbidden');
      const characterName = speakerName(ctx, msg.as);
      const spent = planSpend(econ, msg.as, potionCost(msg) ?? msg.cost ?? 'action');
      const paid = costsSlot({ db, advId }, msg.as, msg.use);
      const slot = spendForRoll(usesCtx, msg.as, msg.use);
      if (spent) commitCombat(spent);
      const hidden = Boolean(msg.hidden);
      const sent = addMessage(ctx, {
        kind: 'chat',
        text: msg.label,
        roll: null,
        hidden,
        characterName,
        who: { speaker: msg.as },
        target: null,
        sceneId: adv.activeSceneId,
        reactions: reactionsFor(reactionCtx(), { roll: null, hidden, paid }, msg.as, slot),
      });
      if (msg.concentration)
        startConcentration(conditionCtxOf(ctx), msg.as, msg.label, sent.id, hidden);
      return;
    }
    case 'spell.light': {
      const characterName = speakerName(ctx, msg.as);
      const saveCtx = { db, advId, activeSceneId: adv.activeSceneId, viewer: conn.viewer };
      const [targetId] = buffTargets(saveCtx, [msg.targetId]);
      const cc = conditionCtxOf(ctx);
      const shine = planLight({ ...cc, viewer: conn.viewer }, msg.light, msg.as, targetId!);
      const spent = planSpend(econ, msg.as, potionCost(msg) ?? msg.cost ?? 'action');
      spendForRoll(usesCtx, msg.as, msg.use);
      if (spent) commitCombat(spent);
      addMessage(ctx, {
        kind: 'chat',
        text: msg.label,
        roll: null,
        hidden: Boolean(msg.hidden),
        characterName,
        who: { speaker: msg.as },
        target: null,
        sceneId: adv.activeSceneId,
      });
      shine();
      return;
    }
    case 'spell.cure': {
      const characterName = speakerName(ctx, msg.as);
      const saveCtx = { db, advId, activeSceneId: adv.activeSceneId, viewer: conn.viewer };
      const [targetId] = buffTargets(saveCtx, [msg.targetId]);
      const cureCtx = { ...asGmCtx(ctx), viewer: conn.viewer };
      const cure = planCure(cureCtx, sheetOfSpeaker(msg.as), msg, targetId!);
      const spent = planSpend(econ, msg.as, potionCost(msg) ?? msg.cost ?? 'action');
      spendForRoll(usesCtx, msg.as, msg.use);
      if (spent) commitCombat(spent);
      addMessage(ctx, {
        kind: 'chat',
        text: msg.label,
        roll: null,
        hidden: Boolean(msg.hidden),
        characterName,
        who: { speaker: msg.as },
        target: null,
        sceneId: adv.activeSceneId,
      });
      const { combat } = ctx.adv;
      const next = cure(combat);
      if (next !== combat) commitCombat(next);
      const sheetId = token(targetId!).characterId;
      if (msg.pick === 'exhaustion' && sheetId) syncTokensFromSheet(sheetId);
      return;
    }
    case 'condition.shake': {
      const shakeCtx = {
        ...conditionCtxOf(ctx),
        viewer: conn.viewer,
        activeSceneId: adv.activeSceneId,
        speaker: (as: string) => speakerName(ctx, as),
        spend: (as: string) => planSpend(econ, as, 'action') ?? adv.combat,
        postAsGm: (m: NewMessage) => addMessage(ctx, m, true),
      };
      const next = shakeAwake(shakeCtx, msg);
      if (next !== ctx.adv.combat) commitCombat(next);
      return;
    }
    case 'area.cast': {
      const characterName = speakerName(ctx, msg.as);
      const cc = conditionCtxOf(ctx);
      try {
        const plan = planArea(
          { ...cc, activeSceneId: adv.activeSceneId, viewer: conn.viewer },
          msg,
        );
        // Dauerhafte Merkmale (Aura des Schutzes) kosten keine Aktion.
        const passive = !msg.effect && !msg.concentration && msg.air !== 'wind';
        const spent = passive
          ? null
          : planSpend(econ, msg.as, potionCost(msg) ?? msg.cost ?? 'action');
        const paid = costsSlot({ db, advId }, msg.as, msg.use);
        const slot = spendForRoll(usesCtx, msg.as, msg.use);
        if (spent) commitCombat(spent);
        rechargeUsed(msg.as, msg.label);
        const hidden = Boolean(msg.hidden);
        const sent = addMessage(ctx, {
          kind: 'chat',
          text: msg.label,
          roll: null,
          hidden,
          characterName,
          who: { speaker: msg.as },
          target: null,
          sceneId: adv.activeSceneId,
          reactions: reactionsFor(reactionCtx(), { roll: null, hidden, paid }, msg.as, open(slot)),
        });
        if (msg.concentration) startConcentration(cc, msg.as, msg.label, sent.id, hidden);
        plan.place(sent.id);
        sweepClouds(cc);
      } catch (err) {
        if (err instanceof DiceError)
          throw new ActionError('diceExpression', { ...err.params, reason: err.code });
        throw err;
      }
      return;
    }
    case 'area.wind': {
      blowScene(conditionCtxOf(ctx), msg.sceneId);
      return;
    }
    case 'area.remove': {
      const cc = conditionCtxOf(ctx);
      const castId = removeArea({ ...cc, viewer: conn.viewer }, msg.id);
      endConcentrationFor(cc, castId);
      dropAreas(cc, castId);
      return;
    }
    case 'area.move': {
      const { activeSceneId } = adv;
      const spent = moveArea({ db, rooms, advId, viewer: conn.viewer, activeSceneId, econ }, msg);
      if (spent) commitCombat(spent);
      sweepClouds(conditionCtxOf(ctx));
      return;
    }
    case 'reaction.cast': {
      castReaction(reactCtx(), msg, serverRng);
      return;
    }
    case 'reaction.save': {
      rollCounterSave(reactCtx(), msg.messageId, serverRng);
      return;
    }
    case 'reaction.pass':
      passReaction(reactCtx(), msg.messageId, msg.tokenId);
      return;
    case 'death.save': {
      speakerName(ctx, msg.as);
      const tok = getOne(db, 'tokens', toToken, msg.as, advId);
      const c = character(tok?.characterId ?? msg.as);
      if (isMb(c)) {
        mbPassRound(conditionCtxOf(ctx), c, ctx.adv.combat, serverRng);
        return;
      }
      if (c.templateId === SHADOWDARK_TEMPLATE) {
        passDyingRound(conditionCtxOf(ctx), c, ctx.adv.combat, serverRng, hand);
        return;
      }
      rollDeathSave(conditionCtxOf(ctx), c, serverRng, (id) => syncTokensFromSheet(id), hand);
      dropFallenSummons(conditionCtxOf(ctx));
      return;
    }
    case 'death.stabilize': {
      speakerName(ctx, msg.as);
      stabilize(
        {
          db,
          rooms,
          advId,
          viewer: conn.viewer,
          activeSceneId: adv.activeSceneId,
          rng: serverRng,
          hand,
          post: (m) => addMessage(ctx, m),
          planAction,
          noteFailure: (m, id, aid) => noteFailedCheck(m, id, { aid }),
        },
        msg,
      );
      return;
    }
    case 'aid.treat': {
      speakerName(ctx, msg.as);
      treat(
        {
          ...typedHpCtx(),
          viewer: conn.viewer,
          combat: ctx.adv.combat,
          rng: serverRng,
          hand,
          planAction,
          spendItem: (id, item) => spendForRoll(usesCtx, id, { item }),
          percentRolled: (m, id, roll, target, treatment) => {
            const note = { treat: treatment };
            const reroll = percentRolled(ctx, advId, m, id, roll, target, note);
            if (reroll) rooms.broadcastMessage(advId, { ...m, reroll });
          },
          noteFailure: (m, id, aid) => noteFailedCheck(m, id, { aid }),
        },
        msg,
      );
      return;
    }
    case 'spell.check': {
      const tok = getOne(db, 'tokens', toToken, msg.as, advId);
      const c = getOne(db, 'characters', toCharacter, tok?.characterId ?? msg.as, advId);
      if (c && isMb(c)) castPower(powerCtx(), msg, c);
      else castSpellCheck(castCtx(), msg);
      return;
    }
    case 'scroll.read':
      readScroll(
        {
          ...castCtx(),
          planCost: (as, cost) => {
            const next = planSpend(econ, as, cost);
            return () => {
              if (!next) return undefined;
              commitCombat(next);
              return paidTurn(econ.combat, next);
            };
          },
          noteFailure: (m, id, scroll) => noteFailedCheck(m, id, { scroll }),
        },
        msg,
      );
      return;
    case 'check.request': {
      const { check, label } = requestCheck({ db, advId, viewer: conn.viewer }, msg);
      addMessage(ctx, {
        kind: 'chat',
        text: label,
        roll: null,
        hidden: false,
        characterName: null,
        target: null,
        check,
        about: msg.characterIds,
      });
      return;
    }
    case 'check.roll': {
      const rng = (sides: number) => randomInt(1, sides + 1);
      const checkCtx = { db, rooms, advId, viewer: conn.viewer };
      const mode = msg.advantage ?? 'normal';
      const updated = rollChecks(checkCtx, msg.messageId, msg.characterIds, mode, rng, hand);
      if (!updated) return;
      const { message, rolled, grasp } = updated;
      // Verdeckte Probe: Wer nicht weiß, wie es ausging, würfelt auch nicht neu.
      const holders = message.check?.blind
        ? []
        : rolled.filter(
            (x) => x.roll && attackD20(x.roll) !== null && luckHolder({ db, advId }, x.characterId),
          );
      const luck = holders.reduce(
        (list, x) => noteReroll(ctx, advId, message.id, x.characterId, {}),
        message.reroll ?? [],
      );
      const reroll = rolled.reduce(
        (list, x) =>
          x.roll && x.target !== undefined && !message.check?.wound
            ? (percentRolled(ctx, advId, message, x.characterId, x.roll, x.target) ?? list)
            : list,
        luck,
      );
      rooms.broadcastMessage(adv.id, reroll.length ? { ...message, reroll } : message);
      // Verdecktes meldet die Spielleitung: Eigene verdeckte Einträge läse der Werfende mit.
      const mind = { ...conditionCtxOf(ctx), post: postSecretAsGm };
      const blind = !!message.check?.blind;
      const wound = message.check?.wound;
      if (wound)
        for (const x of rolled)
          settleWoundCheck(conditionCtxOf(ctx), x.characterId, wound, x.outcome);
      for (const { characterId, sanity } of rolled)
        if (sanity) {
          afterSanityLoss(
            mind,
            characterId,
            sanity,
            blind,
            ctx.adv.combat,
            serverRng,
            grasp.get(characterId),
          );
          const stress = message.check?.stress;
          if (stress) afterStress(mind, characterId, stress, sanity, blind, serverRng);
        }
      return;
    }
    case 'madness.set':
    case 'madness.bout':
    case 'madness.care':
    case 'madness.reality':
      if (!ownsSheet(msg.characterId)) notFound('character');
      handleMadness(conditionCtxOf(ctx), msg, ctx.adv.combat, serverRng, hand);
      return;
    case 'food.eat':
      handleFood({ ...conditionCtxOf(ctx), viewer: conn.viewer }, msg);
      return;
    case 'bond.project':
    case 'disorder.roll':
    case 'downtime.open':
    case 'downtime.close':
    case 'downtime.spend':
      handleBond({ ...conditionCtxOf(ctx), viewer: conn.viewer }, msg, serverRng, hand);
      return;
    case 'save.roll': {
      const rng = (sides: number) => randomInt(1, sides + 1);
      const saveCtx = () => ({
        db,
        advId,
        activeSceneId: adv.activeSceneId,
        viewer: conn.viewer,
        combat: ctx.adv.combat,
      });
      const holderOf = (tokenId: string) => luckHolder({ db, advId }, tokenId);
      // Wer eine Marke hat, wird einzeln abgerechnet: nur seine Folgen gehen beim Wiederwurf zurück.
      const ids = [...new Set(msg.tokenIds)];
      const single = ids.filter(holderOf);
      const rest = ids.filter((x) => !single.includes(x));
      for (const list of [...(rest.length ? [rest] : []), ...single.map((x) => [x])]) {
        const holder = list.length === 1 ? holderOf(list[0]!) : null;
        const before = holder && hpSnapshot(db, advId);
        const updated = rollSaves(saveCtx(), msg.messageId, list, rng, hand);
        if (!updated) continue;
        const [target] = updated.rolled;
        if (
          !holder ||
          !before ||
          !target ||
          target.secret ||
          !ownerSees(db, advId, holder, updated.message)
        ) {
          finishSaves(ctx, updated);
          continue;
        }
        const { id } = updated.message;
        const reroll = noteReroll(ctx, advId, id, holder.id, { tokenId: target.tokenId });
        const noted = { ...updated, message: { ...updated.message, reroll } };
        settleSaves(ctx, noted);
        const undo = changesSince(db, advId, before);
        if (hasChanges(undo))
          noteReroll(ctx, advId, id, holder.id, { tokenId: target.tokenId, undo });
        if (noted.message.save?.auto) applySaveDamage(ctx, noted);
      }
      return;
    }
    case 'mb.improve': {
      if (!isGm) deny();
      mbImproveParty(conditionCtxOf(ctx), msg, serverRng);
      return;
    }
    case 'mb.use':
      mbUse({ ...castCtx(), combat: ctx.adv.combat, noteFailure: () => {} }, msg);
      return;
    case 'mb.morale': {
      if (!isGm) deny();
      checkMorale(conditionCtxOf(ctx), msg.characterId, ctx.adv.combat, serverRng);
      return;
    }
    case 'mb.attack':
    case 'mb.defend':
    case 'mb.shield':
    case 'mb.omen':
    case 'mb.strike':
    case 'percent.attack':
    case 'percent.maneuver':
    case 'percent.defend': {
      const duelCtx: DuelCtx = {
        db,
        rooms,
        advId,
        activeSceneId: adv.activeSceneId,
        viewer: conn.viewer,
        combat: () => ctx.adv.combat,
        commitCombat,
        speaker: (as) => speakerName(ctx, as),
        payable: (as, cost, use) => {
          planSpend(econ, as, cost);
          planUse(usesCtx, as, use);
        },
        pay: (as, cost, use) => {
          const spent = planSpend(econ, as, cost);
          spendForRoll(usesCtx, as, use);
          if (spent) commitCombat(spent);
        },
        reveal: (as) => {
          if (attacker({ db, advId }, null, as).conditions.includes('hidden'))
            revealAttacker(conditionCtxOf(ctx), as);
        },
        post: (m) => addMessage(ctx, m),
        rng: serverRng,
        hand,
      };
      switch (msg.type) {
        case 'mb.attack':
          mbAttack(duelCtx, msg);
          return;
        case 'mb.defend':
          mbDefend(duelCtx, msg);
          return;
        case 'mb.shield':
          mbSacrifice(duelCtx, msg);
          return;
        case 'mb.omen':
          mbOmen(duelCtx, msg);
          return;
        case 'mb.strike':
          mbStrike(duelCtx, msg);
          return;
        case 'percent.attack':
          declareAttack(duelCtx, msg);
          return;
        case 'percent.maneuver':
          declareManeuver(duelCtx, msg);
          return;
        case 'percent.defend':
          defendAttack(duelCtx, msg);
      }
      return;
    }
    case 'percent.push':
    case 'percent.luck':
      changePercent(
        {
          db,
          rooms,
          advId,
          viewer: conn.viewer,
          hand,
          planRetreat: (helperId, note, old) =>
            planRetreat(
              { ...typedHpCtx(), combat: ctx.adv.combat, rng: serverRng },
              helperId,
              note,
              old,
            ),
        },
        msg,
        serverRng,
      );
      return;
    case 'percent.improve': {
      if (!isGm) deny();
      improveParty({ db, rooms, advId, post: (m) => addMessage(ctx, m) }, serverRng);
      return;
    }
    case 'bardic.give':
      giveBardic(
        {
          ...conditionCtxOf(ctx),
          viewer: conn.viewer,
          planBonus: (as) => {
            const spent = planSpend(econ, as, 'bonus');
            return () => spent && commitCombat(spent);
          },
        },
        msg,
      );
      return;
    case 'feature.use':
      useFeature(featureCtx(), msg);
      return;
    case 'feature.strike':
      strike(casterCtx(), msg);
      return;
    case 'feature.mastery':
      useMastery(casterCtx(), msg);
      return;
    case 'caster.use':
      useCaster(casterCtx(), msg);
      return;
    case 'caster.boost':
      boost(casterCtx(), msg);
      return;
    case 'luck.spend': {
      spendLuck(
        {
          ...undoCtx(),
          viewer: conn.viewer,
          hand,
          combat: ctx.adv.combat,
          reactions: reactionCtx,
          undoDamage: (id) => undoHp({ ...undoCtx(), viewer: SERVER_GM }, id),
          canRevert: (undo, tokenId) => canRevert(conditionCtxOf(ctx), undo, [tokenId]),
          revert: (undo, tokenId) => revertChanges(undoCtx(), undo, [tokenId]),
          settleSave: (updated) => {
            // Zurückgenommene Folgen haben den Kampfstand geändert.
            const fresh = getAdventure(db, advId);
            if (fresh) ctx.adv = { ...ctx.adv, combat: fresh.combat };
            finishSaves(ctx, updated);
          },
          unstrike: (id, tokenIds) => {
            const combat = getAdventure(db, advId)?.combat ?? ctx.adv.combat;
            const next = undoHitEffect(conditionCtxOf(ctx), combat, id, tokenIds);
            if (next !== combat) commitCombat(next);
          },
          rider: (message, note) => {
            // Marken des Treffers stehen schon im Kampf.
            ctx.adv = getAdventure(db, advId) ?? ctx.adv;
            if (note.hitEffect) strikeEffect(ctx, message, note.as, note.hitEffect);
            if (note.onHit) applyRider(ctx, message, note.as, note.onHit, serverRng);
          },
          recast: (id, note, roll) => recast(castCtx(), id, note, roll),
          retryPower: (id, note, roll) => retryPower(powerCtx(), id, note, roll),
          aid: (id, total) => resettleAid(conditionCtxOf(ctx), id, total),
          springChest,
        },
        msg,
        serverRng,
      );
      return;
    }
  }
}
