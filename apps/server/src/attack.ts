import {
  armorDisadvantageFields,
  type AttackAdvantage,
  type AttackExtra,
  type AttackRider,
  type AttackFeatures,
  type AttackKind,
  type AttackRange,
  type AttackResult,
  type AdvantageSource,
  type Cover,
  type CoverChoice,
  COVER_AC,
  blockingWalls,
  bestView,
  perceivedConditions,
  sightAdvantage,
  cellsBetween,
  classifyAttack,
  metersPerCell,
  minCover,
  wallCover,
  type Combat,
  type Condition,
  dodging,
  exhaustionDisadvantage,
  exhaustionLevel,
  helpersFor,
  type DamageType,
  type Advantage,
  type Scene,
  type Token,
  adjacent,
  autoCrit,
  combineAdvantage,
  conditionAdvantage,
  expressionAdvantage,
  withAdvantage,
  type RollResult,
  type Rng,
  acFromValues,
  attackOutcome,
  critExpression,
  attackD20,
  DiceError,
  parseDice,
  rollDice,
  SHIELD_AC,
  shielded,
  buffAc,
  buffMarkTerm,
  buffRollTerm,
  SMITE_LEVEL,
  canSneakWith,
  classLevel,
  combatTurnKey,
  isOnTurn,
  rageTerm,
  brutalStrike,
  cunningOptions,
  isSapped,
  isShaken,
  isVexedBy,
  masteryOf,
  weaponModifier,
  withGraze,
  type BrutalEffect,
  type HitEffect,
  sacredTerm,
  strengthAttack,
  brutalTerm,
  combatantOfToken,
  IMPROVED_SMITE_DICE,
  IMPROVED_SMITE_LEVEL,
  IMPROVED_SMITE_TYPE,
  sneakDice,
  weaponByLabel,
  STUN_LEVEL,
  isUnarmed,
  fistOf,
  isSavage,
  isSunderedFor,
  SUNDER_BONUS,
  OFFHAND_SUFFIX,
  armedBrutals,
  tacticalSwaps,
  weaponKindOf,
  type Edition,
  type Mastery,
  type SeekNote,
  knownMetamagic,
  monkLevel,
  spellByLabel,
  type Character,
  type SheetItem,
  byHand,
  exhaustionTerm,
  fieldNumber,
  rulesOf,
  grapplerOf,
  hasTrait,
  effectAc,
  effectSources,
  effectTerm,
} from '@vtt/shared';
import { handSources, type Hand } from './handDice';
import { nameFor } from './knowledge';
import { buffsOf, casterKeyOf } from './buffs';
import { effectsOf } from './effects';
import type { Db } from './db';
import { defenseField } from './damage';
import { combatantFor, isMovable } from './weaponMastery';
import { speakerCombatant } from './economy';
import { getOne, toCharacter, toScene, toToken, editionOf } from './repo';
import { ActionError } from './actions';
import { sceneTokens, visibilityContext, visibleEntity, type Viewer } from './visibility';
import { traitEdge, type TraitEdge } from './traits';

export interface AttackRequest {
  targetIds: string[];
  damage?: string;
  damageType?: DamageType;
  onHit?: AttackRider;
  range?: AttackRange;
  cover?: CoverChoice;
  /** Name des Wurfs: führt zur Waffe im Bogen (Klassenmerkmale). */
  label?: string | undefined;
  /** Zusatzangriff ohne eigene Aktion: spaltet nicht noch einmal. */
  free?: boolean | undefined;
}

interface AttackCtx {
  db: Db;
  advId: string;
  activeSceneId: string | null;
  viewer: Viewer;
  /** Kampfstand: Ausweichen des Ziels, Hilfe von Verbündeten. */
  combat?: Combat;
}

/** Was der Angriff verbraucht hat: Hilfe (Kampfeinträge), Versteck des Angreifers. */
export interface AttackUsed {
  helpers: string[];
  reveal: boolean;
  /** Der angesagte Brutale Hieb ist verbraucht. */
  brutal: boolean;
}

const notFound = (): never => {
  throw new ActionError('notFound', { what: 'token' });
};

/** Dummy-Spieler ohne eigene Figuren: sieht nur, was alle Spieler sehen. */
const ANY_PLAYER: Viewer = { role: 'player', playerId: '', name: '' };

/**
 * Angriffswurf gegen die Ziele auswerten (RK aus verknüpftem Bogen) und bei Treffer
 * Schaden würfeln (Krit: doppelte Würfel). Spieler dürfen nur sichtbare Figuren angreifen.
 */
export function resolveAttack(
  ctx: AttackCtx,
  expression: string,
  as: string | null | undefined,
  req: AttackRequest,
  rng: Rng,
  hand?: Hand,
): {
  roll: RollResult;
  attack: AttackResult;
  used: AttackUsed;
  autoCrit: boolean;
  /** Schadensausdruck samt Kampfrausch (für den Wiederwurf). */
  damage?: string;
} {
  // Schadensausdruck vorab prüfen, damit ein Tippfehler nicht erst nach dem Wurf auffällt.
  if (req.damage) parseDice(req.damage);
  if (req.onHit?.damage) parseDice(req.onHit.damage);
  const scene = ctx.activeSceneId
    ? getOne(ctx.db, 'scenes', toScene, ctx.activeSceneId, ctx.advId)
    : null;
  // Wen der Spieler angreifen darf: was er sieht (auch Dunkelheit). „Geheim“: für Spieler ohne eigene Sicht unsichtbar
  // (Nebel, versteckt, Dunkelheit); der Angreifer selbst sieht seine Ziele trotzdem.
  const vis = visibilityContext(ctx.activeSceneId, scene, () =>
    sceneTokens(ctx.db, ctx.advId, scene),
  );
  const tokens = [...new Set(req.targetIds)].map((id) => {
    const t = getOne(ctx.db, 'tokens', toToken, id, ctx.advId) ?? notFound();
    if (!visibleEntity(ctx.viewer, 'token', t, vis)) notFound();
    return t;
  });
  // Feinde daneben: nur Figuren, die der Werfer sieht (verrät sonst Figuren in Nebel/Dunkelheit).
  const seen = (t: Token) => visibleEntity(ctx.viewer, 'token', t, vis) !== null;
  const sheet = sheetOf(ctx, as);
  const edition = editionOf(ctx);
  const fx = effectsOf(ctx, as);
  const weapon = weaponByLabel(sheet?.items ?? [], req.label);
  // Kampfrausch und Tollkühn gelten auch für den waffenlosen Schlag.
  const swung = weapon ?? fistOf(sheet, req.label);
  const situation = attackSituation(
    ctx,
    scene,
    as,
    tokens,
    req,
    seen,
    (ranged) =>
      Boolean(
        sheet &&
        strengthAttack(edition, sheet, swung, ranged) &&
        recklessNow(ctx, ctx.combat, sheet.id),
      ),
    weaponKindOf(weapon) === 'lance',
  );
  const given = expressionAdvantage(expression);
  const brutal: readonly BrutalEffect[] =
    sheet && tokens.length === 1 && combineAdvantage(given, situation.sources) !== 'disadvantage'
      ? armedBrutal(ctx, sheet, swung, situation.kind === 'ranged')
      : [];
  // Brutaler Hieb: Der Barbar verzichtet auf jeden Vorteil dieses Wurfs.
  const advantage = brutal.length
    ? { mode: 'normal' as const, sources: [] }
    : situation.sources.length
      ? {
          mode: combineAdvantage(given, situation.sources),
          sources: situation.sources,
        }
      : undefined;
  // Segnen/Verderben des Angreifers: ±1W4 auf den Angriffswurf; Geheiligte Waffe: + Charisma.
  const buffed =
    expression +
    situation.tired +
    buffRollTerm(buffsOf(ctx, as)) +
    sacredTerm(sheet, weapon) +
    sunderTerm(ctx, as, tokens) +
    effectTerm(fx, 'attack');
  const { luck } = situation;
  const attackExpr = luck.lucky(advantage ? withAdvantage(buffed, advantage.mode) : buffed);
  const base =
    req.damage &&
    req.damage +
      rageTerm(edition, sheet, swung, situation.kind === 'ranged') +
      effectTerm(fx, 'damage');
  const dice = handSources(
    hand,
    [
      { part: 'attack', expression: attackExpr },
      ...(base ? [{ part: 'damage' as const, expression: base }] : []),
    ],
    rng,
  );
  const thrown = rollDice(attackExpr, dice.first);
  const roll = luck.note(dice.own ? byHand(thrown) : thrown);
  const die = attackD20(roll);
  const nat = die === 20 ? 20 : die === 1 ? 1 : null;
  const targets = tokens.map((t) => {
    const c = t.characterId
      ? getOne(ctx.db, 'characters', toCharacter, t.characterId, ctx.advId)
      : null;
    const cover = situation.covers.get(t.id) ?? 'none';
    const sheetAc = c ? acFromValues(c.values) : null;
    // Hast/Schild des Glaubens +2, Verlangsamen −2.
    const base =
      sheetAc === null ? null : sheetAc + buffAc(t.buffs) + effectAc(effectsOf(ctx, t.id));
    // Schild (Reaktionszauber) bis zum Zugbeginn des Ziels: +5 RK.
    const shield = base !== null && shielded(ctx.combat, t);
    const ac =
      base !== null && cover !== 'total' ? base + COVER_AC[cover] + (shield ? SHIELD_AC : 0) : base;
    const secret = !visibleEntity(ANY_PLAYER, 'token', t, vis);
    let outcome = die === null ? ('unknown' as const) : attackOutcome(roll.total, nat, ac);
    if (outcome === 'hit' && situation.autoCrit) outcome = 'crit';
    return {
      tokenId: t.id,
      name: t.name,
      ac,
      outcome,
      ...(secret ? { secret: true } : {}),
      ...(cover === 'half' || cover === 'threeQuarters' ? { cover } : {}),
      ...(shield ? { shield: true } : {}),
      ...(req.damage ? defenseField(ctx.db, ctx.advId, t, req.damageType) : {}),
    };
  });
  const crit = targets.some((x) => x.outcome === 'crit');
  const anyHit = targets.some((x) => x.outcome !== 'miss');
  const damage =
    base && anyHit
      ? rollDamage(base + markTerm(ctx, as, tokens, targets), crit, dice.damage)
      : null;
  const mode = advantage?.mode ?? given;
  const features =
    base && sheet && die !== null && tokens.length === 1
      ? attackFeatures(
          ctx,
          sheet,
          {
            weapon,
            label: req.label,
            damage: base,
            free: !!req.free,
            brutal,
            target: tokens[0]!,
            seekNote: {
              damage: base,
              ...(situation.autoCrit ? { autoCrit: true } : {}),
              ...(req.onHit ? { onHit: req.onHit } : {}),
            },
          },
          situation.kind,
          mode,
          () => isFlanked(ctx, scene, as, tokens[0]!, seen),
        )
      : null;
  // Ohne echten W20 greift kein Vorteil/Nachteil.
  const shown = die === null || brutal.length ? undefined : advantage;
  const damageType = req.damage ? req.damageType : undefined;
  const settled: AttackResult = {
    targets,
    damage,
    crit,
    ...(damageType ? { damageType } : {}),
    ...(shown ? { advantage: shown } : {}),
    ...(situation.kind ? { kind: situation.kind } : {}),
    ...(features ? { features } : {}),
  };
  return {
    roll,
    used: { ...situation.used, brutal: brutal.length > 0 },
    autoCrit: situation.autoCrit,
    ...(base ? { damage: base } : {}),
    attack: withGraze(damage ? withAutoExtras(ctx, settled, rng) : settled),
  };
}

function sheetOf(ctx: DbCtx, as: string | null | undefined): Character | null {
  if (!as) return null;
  const id = getOne(ctx.db, 'tokens', toToken, as, ctx.advId)?.characterId ?? as;
  return getOne(ctx.db, 'characters', toCharacter, id, ctx.advId) ?? null;
}

/** Klassenmerkmale, die diesen Angriff verstärken können (auch wenn erst ein Wiederwurf trifft). */
function attackFeatures(
  ctx: AttackCtx,
  sheet: Character,
  {
    weapon,
    label,
    damage,
    free,
    brutal: effects,
    target,
    seekNote,
  }: {
    weapon: SheetItem | null;
    label: string | undefined;
    damage: string;
    free: boolean;
    brutal: readonly BrutalEffect[];
    target: Token;
    seekNote: SeekNote;
  },
  kind: AttackKind | null,
  mode: Advantage,
  flanks: () => boolean,
): AttackFeatures | null {
  const { combat } = ctx;
  const edition = editionOf(ctx);
  const unarmed = isUnarmed(sheet, label);
  const rogue = canSneakWith(weapon) && !unarmed ? classLevel(sheet, 'rogue') : 0;
  // Vorteil, oder ein anderer Feind des Ziels steht daneben; mit Nachteil nie.
  const flanked = rogue > 0 && mode !== 'disadvantage' && flanks();
  const sneak = flanked || mode === 'advantage' ? sneakDice(rogue) : 0;
  const melee = kind !== 'ranged' && !!weapon && weapon.weapon !== 'dex';
  const smite =
    (melee || (unarmed && rulesOf(edition).smite.unarmed)) &&
    classLevel(sheet, 'paladin') >= SMITE_LEVEL;
  const stun = (melee || unarmed) && monkLevel(sheet) >= STUN_LEVEL;
  const metas = spellByLabel(sheet, label) ? knownMetamagic(edition, sheet) : [];
  const empower = metas.includes('empowered');
  const seek = metas.includes('seeking');
  const savage =
    !!weapon && isSavage(sheet) && (kind !== 'ranged' || rulesOf(edition).savageRanged);
  const brutal = melee ? brutalTerm(edition, sheet, damage) : null;
  const radiant =
    (melee || (unarmed && rulesOf(edition).smite.unarmed)) &&
    classLevel(sheet, 'paladin') >= IMPROVED_SMITE_LEVEL;
  const cunning = sneak ? cunningOptions(edition, sheet, sneak - 1) : [];
  const mastered = masteryFeatures(ctx, sheet, weapon, { melee, free, target, label });
  const hieb = effects.length ? brutalStrike(edition, sheet) : null;
  const boosts = [sneak, smite, stun, empower, seek, savage, brutal, radiant, mastered, hieb];
  if (!boosts.some(Boolean)) return null;
  const buttons: HitEffect[] = [
    ...(mastered?.effects ?? []),
    ...(effects.includes('forceful') ? (['forceful'] as const) : []),
  ];
  return {
    as: sheet.id,
    owner: sheet.ownerPlayerId,
    ...(sneak ? { sneak } : {}),
    ...(flanked ? { flanked } : {}),
    ...(smite ? { smite } : {}),
    ...(brutal ? { brutal } : {}),
    ...(cunning.length ? { cunning } : {}),
    ...mastered,
    ...(hieb ? { brutalStrike: hieb } : {}),
    ...(effects.includes('hamstring') ? { hamstring: true } : {}),
    ...(effects.includes('staggering') ? { staggering: true } : {}),
    ...(effects.includes('sundering') ? { sundering: true } : {}),
    ...(buttons.length ? { effects: buttons } : {}),
    ...(radiant ? { radiant } : {}),
    ...(stun ? { stun } : {}),
    ...(empower ? { empower } : {}),
    ...(seek ? { seek, seekNote } : {}),
    ...(savage ? { savage } : {}),
    ...(combat?.active ? { round: combat.round, turn: combatTurnKey(combat) } : {}),
    ...(combat && onTurn(ctx, combat, sheet.id) ? { ownTurn: true } : {}),
  };
}

/** Beherrschung der Waffe an diesem Angriff; null = keine, die beim Treffen oder Verfehlen zählt. */
function masteryFeatures(
  ctx: AttackCtx,
  sheet: Character,
  weapon: SheetItem | null,
  {
    melee,
    free,
    target,
    label,
  }: { melee: boolean; free: boolean; target: Token; label: string | undefined },
): Pick<AttackFeatures, 'mastery' | 'effects' | 'dc' | 'graze' | 'weapon'> | null {
  const edition = editionOf(ctx);
  const mastery = masteryOf(edition, sheet, weapon);
  if (!weapon || !mastery) return null;
  const own = ownMastery(edition, sheet, weapon, mastery, { melee, free, target });
  // „Einkerben“ steckt schon im Angriff mit der Zweitwaffe und lässt sich dort nicht mehr tauschen.
  const swaps =
    mastery === 'nick' && label?.endsWith(OFFHAND_SUFFIX)
      ? []
      : tacticalSwaps(edition, sheet, mastery).filter((k) => k !== 'swapPush' || isMovable(target));
  if (!swaps.length) return own;
  return { mastery, ...own, effects: [...(own?.effects ?? []), ...swaps] };
}

function ownMastery(
  edition: Edition,
  sheet: Character,
  weapon: SheetItem,
  mastery: Mastery,
  { melee, free, target }: { melee: boolean; free: boolean; target: Token },
): Pick<AttackFeatures, 'mastery' | 'effects' | 'dc' | 'graze' | 'weapon'> | null {
  if (mastery === 'nick') return null;
  const mod = weaponModifier(edition, sheet, weapon);
  switch (mastery) {
    case 'topple':
      return {
        mastery,
        effects: ['topple'],
        dc: 8 + mod + (fieldNumber(sheet.values['prof']) ?? 0),
      };
    case 'push':
      return isMovable(target) ? { mastery, effects: ['push'] } : null;
    case 'cleave':
      return melee && !free ? { mastery, effects: ['cleave'], weapon: weapon.name } : null;
    case 'graze':
      return mod > 0 ? { mastery, graze: mod } : null;
    default:
      return { mastery };
  }
}

/** Angesagte Wirkungen des Brutalen Hiebs, falls dieser Angriff im eigenen Zug mit Stärke geführt wird. */
function armedBrutal(
  ctx: AttackCtx,
  sheet: Character,
  weapon: SheetItem | null,
  ranged: boolean,
): BrutalEffect[] {
  const { combat } = ctx;
  if (!combat?.active || !strengthAttack(editionOf(ctx), sheet, weapon, ranged)) return [];
  const self = speakerCombatant({ db: ctx.db, advId: ctx.advId, combat, isGm: false }, sheet.id);
  return self && isOnTurn(combat, self) ? armedBrutals(self) : [];
}

/** Trümmerhieb eines anderen: +5 auf den ersten Angriff gegen das Ziel. */
function sunderTerm(
  ctx: AttackCtx,
  as: string | null | undefined,
  tokens: readonly Token[],
): string {
  const { combat } = ctx;
  if (!combat?.active || tokens.length !== 1) return '';
  const self = as
    ? speakerCombatant({ db: ctx.db, advId: ctx.advId, combat, isGm: false }, as)
    : undefined;
  return isSunderedFor(combatantFor(combat, tokens[0]!), self?.id) ? `+${SUNDER_BONUS}` : '';
}

/**
 * Merkmale, die ohne Knopf wirken: Verbessertes göttliches Niederstrecken an jedem Treffer, Brutaler
 * kritischer Treffer nur bei „kritisch“ (seine Würfel verdoppeln sich nicht).
 */
function withAutoExtras(ctx: DbCtx, attack: AttackResult, rng: Rng): AttackResult {
  const { features, crit, damageType, targets } = attack;
  const [target] = targets;
  const old = attack.extras ?? [];
  const missing = (feature: AttackExtra['feature']) => !old.some((x) => x.feature === feature);
  const token =
    features?.radiant && target
      ? getOne(ctx.db, 'tokens', toToken, target.tokenId, ctx.advId)
      : undefined;
  const added: AttackExtra[] = [
    ...(features?.brutal && crit && missing('brutal')
      ? [
          {
            feature: 'brutal' as const,
            dice: features.brutal,
            roll: rollDice(features.brutal, rng),
            ...(damageType ? { damageType } : {}),
            ...(target?.defense ? { defense: target.defense } : {}),
          },
        ]
      : []),
    ...(features?.brutalStrike && missing('brutalStrike')
      ? [
          {
            feature: 'brutalStrike' as const,
            dice: features.brutalStrike,
            roll: rollDamage(features.brutalStrike, crit, rng),
            ...(damageType ? { damageType } : {}),
            ...(target?.defense ? { defense: target.defense } : {}),
          },
        ]
      : []),
    ...(features?.radiant && missing('radiant')
      ? [
          {
            feature: 'radiant' as const,
            dice: IMPROVED_SMITE_DICE,
            roll: rollDamage(IMPROVED_SMITE_DICE, crit, rng),
            damageType: IMPROVED_SMITE_TYPE,
            ...(token ? defenseField(ctx.db, ctx.advId, token, IMPROVED_SMITE_TYPE) : {}),
          },
        ]
      : []),
  ];
  return added.length ? { ...attack, extras: [...old, ...added] } : attack;
}

/** Greift der Bogen tollkühn an? 2014 nur im eigenen Zug, 2024 bis zu dessen nächstem Beginn. */
export function recklessNow(ctx: DbCtx, combat: Combat | undefined, sheetId: string): boolean {
  if (!combat?.active) return false;
  const c = speakerCombatant({ db: ctx.db, advId: ctx.advId, combat, isGm: false }, sheetId);
  return !!c?.reckless && (rulesOf(editionOf(ctx)).recklessAway || isOnTurn(combat, c));
}

/** Ist der Bogen im laufenden Kampf gerade am Zug? */
export function onTurn(ctx: DbCtx, combat: Combat, sheetId: string): boolean {
  const c = combat.active
    ? speakerCombatant({ db: ctx.db, advId: ctx.advId, combat, isGm: false }, sheetId)
    : undefined;
  return !!c && isOnTurn(combat, c);
}

/** Steht ein anderer handlungsfähiger Feind des Ziels direkt daneben? */
function isFlanked(
  ctx: AttackCtx,
  scene: Scene | null,
  as: string | null | undefined,
  target: Token,
  seen: (t: Token) => boolean,
): boolean {
  if (!scene) return false;
  const own = new Set(attacker(ctx, scene, as).tokens.map((t) => t.id));
  const side = playerSide(ctx, target);
  return sceneTokens(ctx.db, ctx.advId, scene).some(
    (t) =>
      t.id !== target.id &&
      !own.has(t.id) &&
      canAct(t) &&
      seen(t) &&
      adjacent(t, target, scene.gridSize) &&
      playerSide(ctx, t) !== side,
  );
}

/**
 * Rudeltaktik: Ein handlungsfähiger Verbündeter steht am Ziel. Teilen sich mehrere Figuren den Bogen,
 * zählt, wer am Zug ist, als Angreifer; ist das offen, braucht es zwei von ihnen am Ziel.
 */
function packTactics(
  ctx: AttackCtx,
  scene: Scene | null,
  as: string | null | undefined,
  target: Token,
  seen: (t: Token) => boolean,
): boolean {
  if (!scene || !as || !hasTrait(sheetOf(ctx, as), 'packTactics')) return false;
  const { tokens } = attacker(ctx, scene, as);
  if (tokens.length < 2) return isFlanked(ctx, scene, as, target, seen);
  const { combat } = ctx;
  const mover = combat?.active
    ? speakerCombatant({ db: ctx.db, advId: ctx.advId, combat, isGm: false }, as)
    : undefined;
  if (combat && mover?.tokenId && isOnTurn(combat, mover))
    return isFlanked(ctx, scene, mover.tokenId, target, seen);
  const near = tokens.filter((t) => canAct(t) && adjacent(t, target, scene.gridSize));
  return near.length > 1 || isFlanked(ctx, scene, as, target, seen);
}

/** Womit ein Angriff nach einem Wiederwurf neu bewertet wird (Rest steht in der Nachricht). */
export interface AttackNote {
  as: string;
  damage?: string;
  autoCrit?: boolean;
}

/** Angriff nach dem Wiederwurf gegen die schon ermittelte RK (samt Deckung, Schild) neu bewerten. */
export function reevaluateAttack(
  ctx: DbCtx,
  attack: AttackResult,
  roll: RollResult,
  note: AttackNote,
  rng: Rng,
  /** Eigene Quelle für den Waffenschaden (echte Würfel). */
  damageRng = rng,
): AttackResult {
  const die = attackD20(roll);
  const nat = die === 20 ? 20 : die === 1 ? 1 : null;
  const targets = attack.targets.map((x) => {
    const outcome = attackOutcome(roll.total, nat, x.ac);
    return { ...x, outcome: outcome === 'hit' && note.autoCrit ? ('crit' as const) : outcome };
  });
  const crit = targets.some((x) => x.outcome === 'crit');
  if (!note.damage || targets.every((x) => x.outcome === 'miss')) {
    const { extras: _missed, ...rest } = attack;
    return withGraze({ ...rest, targets, crit, damage: null });
  }
  const tokens = targets.flatMap((x) => {
    const t = getOne(ctx.db, 'tokens', toToken, x.tokenId, ctx.advId);
    return t ? [t] : [];
  });
  const mark = markTerm(ctx, note.as, tokens, targets);
  // Schaden bleibt, solange sich an „kritisch“ und am Zusatzschaden (Mal des Jägers) nichts ändert.
  const sameMark = mark === markTerm(ctx, note.as, tokens, attack.targets);
  if (attack.damage && attack.crit === crit && sameMark) return withGraze({ ...attack, targets });
  const expression = note.damage + mark;
  const next: AttackResult = {
    ...attack,
    targets,
    crit,
    damage: rollDamage(expression, crit, damageRng),
    ...(attack.crit === crit ? {} : rerolledExtras(attack, crit, rng)),
  };
  return withGraze(withAutoExtras(ctx, next, rng));
}

/** Kritisch geworden oder nicht mehr: Würfel der Klassenmerkmale neu werfen. */
export function rerolledExtras(
  { extras }: AttackResult,
  crit: boolean,
  rng: Rng,
): { extras?: AttackExtra[] } {
  if (!extras) return {};
  // Der brutale kritische Treffer gehört zum „kritisch“ und kommt sonst neu dazu.
  const kept = extras.filter((x) => x.feature !== 'brutal');
  return { extras: kept.map((x) => ({ ...x, roll: rollDamage(x.dice, crit, rng) })) };
}

type DbCtx = Pick<AttackCtx, 'db' | 'advId'>;

/** Mal des Jägers/Verhexen: Zusatzschaden, wenn ein getroffenes Ziel vom Angreifer markiert ist. */
function markTerm(
  ctx: DbCtx,
  as: string | null | undefined,
  tokens: readonly Token[],
  targets: readonly { tokenId: string; outcome: string }[],
): string {
  if (!as) return '';
  const key = casterKeyOf(ctx, as);
  const hit = new Set(targets.filter((x) => x.outcome !== 'miss').map((x) => x.tokenId));
  const marked = tokens.find((t) => hit.has(t.id) && buffMarkTerm(t.buffs, key));
  return marked ? buffMarkTerm(marked.buffs, key) : '';
}

/** Zustände des Angreifers und seine Figur auf der aktiven Szene (für Abstand zum Ziel). */
export function attacker(
  ctx: DbCtx,
  scene: Scene | null,
  as: string | null | undefined,
): {
  conditions: readonly Condition[];
  tokens: Token[];
  players: boolean;
  exhaustion: number;
  /** Bogenfelder, auf deren Proben die angelegte Rüstung Nachteil gibt. */
  armorDis: string[];
} {
  if (!as) return { conditions: [], tokens: [], players: false, exhaustion: 0, armorDis: [] };
  const c = getOne(ctx.db, 'characters', toCharacter, as, ctx.advId);
  if (c) {
    const tokens = scene
      ? sceneTokens(ctx.db, ctx.advId, scene).filter((t) => t.characterId === c.id)
      : [];
    return {
      conditions: c.conditions,
      tokens,
      players: c.ownerPlayerId !== null,
      exhaustion: exhaustionLevel(c.values),
      armorDis: armorDisadvantageFields(c),
    };
  }
  const tok = getOne(ctx.db, 'tokens', toToken, as, ctx.advId);
  const sheet = tok?.characterId
    ? getOne(ctx.db, 'characters', toCharacter, tok.characterId, ctx.advId)
    : null;
  return {
    conditions: tok?.conditions ?? [],
    tokens: tok && tok.sceneId === scene?.id ? [tok] : [],
    players: tok ? playerSide(ctx, tok) : false,
    exhaustion: exhaustionLevel(sheet?.values),
    armorDis: armorDisadvantageFields(sheet),
  };
}

/** Gehört die Figur zu einem Spieler (eigene Figur oder Bogen eines Spielers)? */
export function playerSide(ctx: DbCtx, t: Token): boolean {
  if (t.ownerPlayerId !== null) return true;
  if (!t.characterId) return false;
  const c = getOne(ctx.db, 'characters', toCharacter, t.characterId, ctx.advId);
  return !!c && c.ownerPlayerId !== null;
}

/** Wer nicht handeln kann, bedroht niemanden. */
export const HELPLESS: readonly Condition[] = ['unconscious', 'paralyzed', 'stunned', 'dead'];

const canAct = (t: Token): boolean =>
  !t.hidden && t.hp !== 0 && !t.conditions.some((c) => HELPLESS.includes(c));

/** Steht ein handlungsfähiger, sichtbarer Feind direkt neben einer Figur des Angreifers? */
function enemyClose(
  ctx: AttackCtx,
  scene: Scene,
  self: { tokens: Token[]; players: boolean },
  seen: (t: Token) => boolean,
): boolean {
  const own = new Set(self.tokens.map((t) => t.id));
  return sceneTokens(ctx.db, ctx.advId, scene).some(
    (t) =>
      !own.has(t.id) &&
      canAct(t) &&
      seen(t) &&
      self.tokens.some((a) => adjacent(a, t, scene.gridSize)) &&
      playerSide(ctx, t) !== self.players,
  );
}

/** Kürzester Abstand (Meter) einer Figur des Angreifers zum Ziel. */
export function distance(scene: Scene, from: readonly Token[], target: Token): number {
  const cells = Math.min(...from.map((a) => cellsBetween(a, target, scene.gridSize)));
  return Math.round(cells * metersPerCell(scene) * 10) / 10;
}

/** Deckung je Ziel: manuell gewählt oder aus Wänden (günstigste Figur des Angreifers). */
export function targetCovers(
  scene: Scene | null,
  from: readonly Token[],
  targets: readonly Token[],
  choice: CoverChoice,
): Map<string, Cover> {
  if (choice !== 'auto') return new Map(targets.map((t) => [t.id, choice]));
  if (!scene || !from.length) return new Map();
  const walls = blockingWalls(scene.walls, scene.doors);
  return new Map(
    targets.map((t) => [
      t.id,
      from.map((a) => wallCover(a, t, scene.gridSize, walls)).reduce<Cover>(minCover, 'total'),
    ]),
  );
}

/**
 * Nah- oder Fernkampf aus Reichweite und Abstand; außer Reichweite bzw. volle Deckung = gesperrt.
 * Lange Reichweite = Nachteil. Ohne Reichweite oder Figuren auf der Karte: keine Prüfung.
 */
function rangeSituation(
  scene: Scene | null,
  from: readonly Token[],
  targets: readonly Token[],
  range: AttackRange | undefined,
  viewer: Viewer,
): { kind: AttackKind | null; long: boolean } {
  if (!range || !scene || !from.length || !targets.length) return { kind: null, long: false };
  let kind: AttackKind = 'melee';
  let long = false;
  for (const t of targets) {
    const v = classifyAttack(range, distance(scene, from, t));
    if ('blocked' in v) {
      if (v.blocked === 'reach')
        throw new ActionError('outOfReach', {
          name: nameFor(viewer, t),
          dist: v.dist,
          reach: range.melee ?? 0,
        });
      throw new ActionError('outOfRange', {
        name: nameFor(viewer, t),
        dist: v.dist,
        range: range.long ?? range.normal ?? 0,
      });
    }
    if (v.kind === 'ranged') kind = 'ranged';
    long ||= v.long;
  }
  return { kind, long };
}

const GRAPPLED = {
  condition: 'grappled',
  side: 'attacker',
  effect: 'disadvantage',
} as const satisfies AdvantageSource;

/**
 * Regelstand 2024: Gepackte greifen jeden außer dem Packenden mit Nachteil an. Hält sie laut Kampf
 * niemand (Zustand von Hand gesetzt), zählt es nicht: Der Tisch weiß nicht, wer der Packende ist.
 */
function grappledByOther(
  ctx: AttackCtx,
  self: { conditions: readonly Condition[]; tokens: readonly Token[] },
  target: Token | null,
): boolean {
  if (!target || !ctx.combat?.active || !self.conditions.includes('grappled')) return false;
  if (!rulesOf(editionOf(ctx)).grappledAttack) return false;
  const { combat } = ctx;
  const holders = self.tokens.flatMap((t) => grapplerOf(combat, t.id) ?? []);
  const holding = combatantOfToken(combat, target);
  return holders.length > 0 && !holders.some((c) => c.id === holding?.id);
}

/**
 * Vorteil/Nachteil aus Zuständen und kritischer Treffer aus nächster Nähe (gelähmt/bewusstlos).
 * Zustände des Ziels zählen nur bei genau einem Ziel: ein Wurf kann nicht für jedes Ziel anders ausfallen.
 */
function attackSituation(
  ctx: AttackCtx,
  scene: Scene | null,
  as: string | null | undefined,
  targets: readonly Token[],
  req: AttackRequest,
  seen: (t: Token) => boolean,
  /** Tollkühner Angriff mit dieser Waffe (im Fernkampf nie). */
  reckless: (ranged: boolean) => boolean,
  lance: boolean,
): {
  sources: AttackAdvantage['sources'];
  autoCrit: boolean;
  kind: AttackKind | null;
  covers: Map<string, Cover>;
  used: AttackUsed;
  /** Abzug durch Erschöpfung (2024). */
  tired: string;
  /** Halblingsglück; Vorteil und Nachteil stehen schon in `sources`. */
  luck: Pick<TraitEdge, 'lucky' | 'note'>;
} {
  const self = attacker(ctx, scene, as);
  const edition = editionOf(ctx);
  const covers = targetCovers(scene, self.tokens, targets, req.cover ?? 'auto');
  const hidden = targets.find((t) => covers.get(t.id) === 'total');
  if (hidden) throw new ActionError('totalCover', { name: nameFor(ctx.viewer, hidden) });
  const { kind, long } = rangeSituation(scene, self.tokens, targets, req.range, ctx.viewer);
  const target = targets.length === 1 ? targets[0]! : null;
  // Mehrere Figuren desselben Bogens: daneben, wenn irgendeine direkt am Ziel steht.
  const close =
    target && self.tokens.length && scene
      ? self.tokens.some((t) => adjacent(t, target, scene.gridSize))
      : null;
  // Wer nimmt wen wahr (Licht, Wände, besondere Sinne)? Nur bei einem Ziel mit eigener Figur.
  const views =
    scene && target && self.tokens.length
      ? (() => {
          const all = sceneTokens(ctx.db, ctx.advId, scene);
          return {
            attackerSees: bestView(scene, all, self.tokens, [target]),
            targetSees: bestView(scene, all, [target], self.tokens),
          };
        })()
      : null;
  const fromConditions = conditionAdvantage(
    self.conditions,
    target ? { conditions: target.conditions, close, kind } : null,
  );
  const sources: AdvantageSource[] = [
    ...(views
      ? perceivedConditions(fromConditions, views.attackerSees, views.targetSees)
      : fromConditions),
    ...(long ? [{ reason: 'longRange', effect: 'disadvantage' } as const] : []),
    ...(kind === 'ranged' && scene && enemyClose(ctx, scene, self, seen)
      ? [{ reason: 'enemyClose', effect: 'disadvantage' } as const]
      : []),
    ...(lance && close && kind !== 'ranged' && rulesOf(edition).lanceClose
      ? [{ reason: 'lance', effect: 'disadvantage' } as const]
      : []),
  ];
  const combat = ctx.combat;
  const mine = new Set(self.tokens.map((t) => t.id));
  const helpers =
    combat && target
      ? helpersFor(
          combat,
          target.id,
          (c) => c.characterId === as || (!!c.tokenId && (c.tokenId === as || mine.has(c.tokenId))),
        )
      : [];
  if (views && target)
    sources.push(
      ...sightAdvantage(views.attackerSees, views.targetSees, self.conditions, target.conditions),
    );
  if (combat && target && dodging(combat, target))
    sources.push({ reason: 'dodge', effect: 'disadvantage' });
  if (reckless(kind === 'ranged')) sources.push({ reason: 'reckless', effect: 'advantage' });
  if (combat?.active && target && combatantOfToken(combat, target)?.reckless)
    sources.push({ reason: 'recklessTarget', effect: 'advantage' });
  if (combat?.active) {
    const mover = as
      ? speakerCombatant({ db: ctx.db, advId: ctx.advId, combat, isGm: false }, as)
      : undefined;
    const aim = target && combatantFor(combat, target);
    if (isSapped(mover)) sources.push({ reason: 'sapped', effect: 'disadvantage' });
    if (aim && isVexedBy(aim, mover?.id)) sources.push({ reason: 'vexed', effect: 'advantage' });
    if (aim && isShaken(aim)) sources.push({ reason: 'shaken', effect: 'advantage' });
  }
  if (helpers.length) sources.push({ reason: 'help', effect: 'advantage' });
  const traits = traitEdge(ctx, as, { kind: 'attack' });
  sources.push(...traits.sources);
  if (target && packTactics(ctx, scene, as, target, seen))
    sources.push({
      reason: 'packTactics',
      effect: 'advantage',
      ...(self.players ? {} : { secret: true }),
    });
  sources.push(...effectSources(effectsOf(ctx, as), 'attack'));
  if (grappledByOther(ctx, self, target)) sources.push(GRAPPLED);
  if (exhaustionDisadvantage(edition, self.exhaustion, 'attack'))
    sources.push({ reason: 'exhaustion', effect: 'disadvantage' });
  const used = {
    helpers: helpers.map((c) => c.id),
    reveal: self.conditions.includes('hidden'),
    brutal: false,
  };
  return {
    sources,
    autoCrit: target ? autoCrit(target.conditions, close) : false,
    kind,
    covers,
    used,
    tired: exhaustionTerm(edition, self.exhaustion),
    luck: { lucky: traits.lucky, note: traits.note },
  };
}

/** Schaden würfeln; Krit mit doppelten Würfeln (zu viele Würfel → normaler Schaden). */
/** Schadensausdruck, bei „kritisch“ mit doppelten Würfeln (zu viele Würfel = gewöhnlich). */
export function damageExpression(expression: string, crit: boolean): string {
  if (!crit) return expression;
  try {
    const doubled = critExpression(expression);
    parseDice(doubled);
    return doubled;
  } catch (err) {
    if (!(err instanceof DiceError)) throw err;
    return expression;
  }
}

export const rollDamage = (expression: string, crit: boolean, rng: Rng): RollResult =>
  rollDice(damageExpression(expression, crit), rng);
