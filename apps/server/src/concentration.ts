import {
  EMPTY_COMBAT,
  concentrationDc,
  heldSdSpell,
  sdCastExpression,
  sdSpellDc,
  rollDice,
  saveExpression,
  type Character,
  type Combat,
  type Concentration,
  type Condition,
  type Rng,
  type SheetItem,
  type Token,
  buffSaveTerm,
  nameUnknown,
} from '@vtt/shared';
import { isUnknown } from './knowledge';
import { getOne, parseJson, toCharacter, toScene, toToken, editionOf } from './repo';
import { linkedTokens } from './hplink';
import { withEffects } from './effects';
import { buffsOf, clearBuffs } from './buffs';
import { clearConcentrationSummons } from './summons';
import { clearForms, holdsForm } from './forms';
import { auraSaveTerm, dropAreas } from './areas';
import {
  liftCondition,
  setSheetCondition,
  setTokenCondition,
  takeStagger,
  type ConditionCtx,
} from './conditions';
import { ActionError } from './actions';
import { traitEdge } from './traits';
import { pruneBreaks } from './breaks';
import { changesSince, hpSnapshot } from './hpUndo';
import { lapseOffers, luckHolder, offerReroll } from './reroll';

/**
 * Konzentration (D&D 5e) auf dem Server: Wer einen Konzentrationszauber wirkt, bekommt den
 * Zustand „konzentriert“. Ein neuer Konzentrationszauber, ein misslungener KON-Rettungswurf nach
 * Schaden, 0 TP oder das Entfernen des Zustands beenden den Zauber samt der Zustände, die er an
 * Zielen gesetzt hat. Gespeichert je Abenteuer in `adventures.concentration` (Schlüssel = Bogen-
 * bzw. Figuren-ID des Wirkers); Spieler bekommen davon nur Zustände und Protokoll zu sehen.
 */

type Store = Record<string, Concentration>;

/** Warum eine Konzentration endet. */
export type ConcentrationEnd =
  'replaced' | 'failed' | 'down' | 'manual' | 'released' | 'lapsed' | 'expired';

const END_KEY: Record<Exclude<ConcentrationEnd, 'manual' | 'released'>, string> = {
  replaced: 'logConcReplaced',
  failed: 'logConcBroken',
  down: 'logConcDown',
  lapsed: 'logReadyLapsed',
  expired: 'logBuffExpired',
};

const END_TEXT: Record<keyof typeof END_KEY, string> = {
  replaced: '{name}: Konzentration auf „{spell}“ endet.',
  failed: '{name}: Konzentration auf „{spell}“ endet.',
  down: '{name}: Konzentration auf „{spell}“ endet.',
  lapsed: '{name}: bereitgehaltener Zauber „{spell}“ verfällt.',
  expired: '{name}: „{spell}“ endet – Wirkdauer abgelaufen.',
};

function load(ctx: ConditionCtx): Store {
  const row = ctx.db.prepare('SELECT concentration FROM adventures WHERE id = ?').get(ctx.advId) as
    { concentration: string } | undefined;
  return parseJson<Store>(row?.concentration, {});
}

function store(ctx: ConditionCtx, s: Store): void {
  ctx.db
    .prepare('UPDATE adventures SET concentration = ? WHERE id = ?')
    .run(JSON.stringify(s), ctx.advId);
}

interface Caster {
  /** Bogen-ID, sonst Figuren-ID. */
  key: string;
  name: string;
  sheet: boolean;
  tokens: Token[];
  conditions: readonly Condition[];
  /** Ohne Spielerbezug unsichtbar (NSC-Bogen ohne Figur, verdeckte Figur). */
  secret: boolean;
  /** Spieler kennen den Namen nicht (vorab: Die Figur kann mit der Beschwörung verschwinden). */
  unknown: boolean;
}

/** Wirker aus Sprecher-ID (Bogen oder – SL – Figur); null = unbekannt. */
function casterOf(ctx: ConditionCtx, id: string): Caster | null {
  const { db, advId } = ctx;
  const tok = getOne(db, 'tokens', toToken, id, advId);
  const ch = getOne(db, 'characters', toCharacter, tok?.characterId ?? id, advId);
  if (ch) {
    const tokens = linkedTokens(db, advId, ch.id);
    const secret = !ch.ownerPlayerId && tokens.every((t) => isSecret(ctx, t));
    const unknown = isUnknown(db, advId, ch.id);
    return {
      key: ch.id,
      name: ch.name,
      sheet: true,
      tokens,
      conditions: ch.conditions,
      secret,
      unknown,
    };
  }
  if (!tok) return null;
  const secret = isSecret(ctx, tok);
  return {
    key: tok.id,
    name: tok.name,
    sheet: false,
    tokens: [tok],
    conditions: tok.conditions,
    secret,
    unknown: nameUnknown(tok),
  };
}

const isSecret = (ctx: ConditionCtx, t: Token): boolean =>
  ctx.rooms.combatantSecret(ctx.advId, { hidden: false, tokenId: t.id });

function setConcentrating(ctx: ConditionCtx, c: Caster, on: boolean): void {
  if (c.sheet) setSheetCondition(ctx, c.key, 'concentrating', on);
  else setTokenCondition(ctx, c.key, 'concentrating', on);
}

/**
 * Konzentrationszauber gewirkt: alter Zauber des Wirkers endet, neuer wird gemerkt und der
 * Wirker bekommt „konzentriert“.
 */
export function startConcentration(
  ctx: ConditionCtx,
  as: string | null | undefined,
  spell: string,
  /** null = ohne Nachricht des Wirkens (Verwandlung aus dem Bogen). */
  messageId: string | null,
  hidden: boolean,
  held = false,
): void {
  if (!as) return;
  const caster = casterOf(ctx, as);
  if (!caster) return;
  if (load(ctx)[caster.key]) endConcentration(ctx, caster.key, 'replaced');
  lapseOffers(ctx, ['focus'], caster.key);
  const rec: Concentration = {
    spell: spell.slice(0, 120),
    messageId,
    hidden,
    effectName: (hidden ? '?' : spell).slice(0, 60),
    effects: [],
    ...(held ? { held } : {}),
  };
  store(ctx, { ...load(ctx), [caster.key]: rec });
  setConcentrating(ctx, caster, true);
}

/**
 * Zauber ohne eigene Wirk-Nachricht hält die Konzentration: Wurde er gerade gewirkt (`matches`),
 * läuft diese weiter, sonst beginnt eine neue. Liefert den Schlüssel des Wirkers.
 */
export function holdConcentration(
  ctx: ConditionCtx,
  as: string,
  spell: string,
  matches: (spell: string) => boolean,
): string | null {
  const caster = casterOf(ctx, as);
  if (!caster) return null;
  const rec = load(ctx)[caster.key];
  // Hält sie schon jemanden, ist das ein neuer Zauber: der alte endet.
  const fresh = rec && !rec.held && matches(rec.spell) && !holdsForm(ctx, caster.key);
  if (!fresh) startConcentration(ctx, as, spell, null, false);
  return caster.key;
}

/** Zustände aus Rettungswürfen eines Konzentrationszaubers merken (enden mit ihm). */
export function noteConcentrationEffects(
  ctx: ConditionCtx,
  messageId: string,
  condition: Condition,
  tokenIds: readonly string[],
): void {
  const s = load(ctx);
  const key = Object.keys(s).find((k) => s[k]!.messageId === messageId);
  if (!key || tokenIds.length === 0) return;
  const rec = s[key]!;
  const known = new Set(rec.effects.map((e) => `${e.tokenId}:${e.condition}`));
  const added = tokenIds
    .filter((tokenId) => !known.has(`${tokenId}:${condition}`))
    .map((tokenId) => ({ tokenId, condition }));
  store(ctx, { ...s, [key]: { ...rec, effects: [...rec.effects, ...added] } });
}

/** Zustand geheilt: Er gehört nicht mehr zum Zauber. */
export function forgetConcentrationEffect(
  ctx: ConditionCtx,
  tokenIds: readonly string[],
  condition: Condition,
): void {
  const gone = (e: Concentration['effects'][number]) =>
    e.condition === condition && tokenIds.includes(e.tokenId);
  const s = load(ctx);
  if (!Object.values(s).some((r) => r.effects.some(gone))) return;
  store(
    ctx,
    Object.fromEntries(
      Object.entries(s).map(([k, r]) => [k, { ...r, effects: r.effects.filter((e) => !gone(e)) }]),
    ),
  );
}

/** Kampfunfähig: Wer selbst einen Zauber hielt, verliert ihn. */
export function dropFocus(ctx: ConditionCtx, tokenIds: readonly string[]): void {
  for (const id of tokenIds) {
    const key = concentrationKeyOf(ctx, id);
    if (key) endConcentration(ctx, key, 'failed', id);
  }
}

function loadCombat(ctx: ConditionCtx): Combat {
  const row = ctx.db.prepare('SELECT combat FROM adventures WHERE id = ?').get(ctx.advId) as
    { combat: string } | undefined;
  return { ...EMPTY_COMBAT, ...parseJson<Partial<Combat>>(row?.combat, {}) };
}

/** Kampfeffekte des Zaubers an den Zielen entfernen; gibt Ziele zurück, deren Zustand frei wird. */
function dropCombatEffects(ctx: ConditionCtx, rec: Concentration): Set<string> {
  const combat = loadCombat(ctx);
  const tokenChar = (id: string) => getOne(ctx.db, 'tokens', toToken, id, ctx.advId)?.characterId;
  const kept = new Set<string>();
  let changed = false;
  const combatants = combat.combatants.map((c) => {
    const mine = rec.effects.filter(
      (e) => e.tokenId === c.tokenId || (c.characterId && tokenChar(e.tokenId) === c.characterId),
    );
    if (mine.length === 0) return c;
    const conds = new Set(mine.map((e) => e.condition));
    const effects = c.effects.filter((e) => {
      const condition = e.condition ?? e.deepen;
      return !(e.name === rec.effectName && condition && conds.has(condition));
    });
    if (effects.length !== c.effects.length) changed = true;
    // Hält ein anderer Effekt denselben Zustand, bleibt er an der Figur.
    for (const e of mine)
      if (effects.some((x) => x.condition === e.condition)) kept.add(`${e.tokenId}:${e.condition}`);
    return { ...c, effects };
  });
  if (changed) {
    const next = { ...combat, combatants };
    ctx.db
      .prepare('UPDATE adventures SET combat = ? WHERE id = ?')
      .run(JSON.stringify(next), ctx.advId);
    ctx.rooms.broadcastCombat(ctx.advId, next);
  }
  return kept;
}

/** Laufende Konzentration des Sprechers (Bogen- bzw. Figuren-ID als Schlüssel), sonst null. */
export function concentrationKeyOf(ctx: ConditionCtx, as: string): string | null {
  const caster = casterOf(ctx, as);
  return caster && load(ctx)[caster.key] ? caster.key : null;
}

/** Magische Dunkelheit, die an dieser Konzentration hängt, verschwindet mit ihr. */
function dropDarkZones(ctx: ConditionCtx, key: string): void {
  const rows = ctx.db
    .prepare('SELECT * FROM scenes WHERE adventure_id = ?')
    .all(ctx.advId) as Record<string, unknown>[];
  for (const sc of rows.map(toScene)) {
    const darkZones = sc.darkZones.filter((z) => z.concentration !== key);
    if (darkZones.length === sc.darkZones.length) continue;
    ctx.db
      .prepare('UPDATE scenes SET dark_zones = ? WHERE id = ?')
      .run(JSON.stringify(darkZones), sc.id);
    ctx.rooms.broadcastEntity(ctx.advId, 'scene', { ...sc, darkZones });
  }
}

/** Konzentration beenden: Zustände des Zaubers fallen weg, Wirker verliert „konzentriert“. */
export function endConcentration(
  ctx: ConditionCtx,
  key: string,
  why: ConcentrationEnd,
  /** Betroffene Figur (bestimmt die Szene im Protokoll); ohne Angabe der Wirker. */
  figureId: string = key,
): void {
  const s = load(ctx);
  const rec = s[key];
  const caster = casterOf(ctx, key);
  if (!rec) {
    clearBuffs(ctx, key);
    clearForms(ctx, key);
  }
  if (rec) {
    const { [key]: _gone, ...rest } = s;
    store(ctx, rest);
    dropDarkZones(ctx, key);
    if (rec.messageId) dropAreas(ctx, rec.messageId);
    clearBuffs(ctx, key);
    clearConcentrationSummons(ctx, key);
    clearForms(ctx, key);
    const kept = dropCombatEffects(ctx, rec);
    for (const e of rec.effects)
      if (!kept.has(`${e.tokenId}:${e.condition}`)) liftCondition(ctx, e.tokenId, e.condition);
  }
  if (!caster) return;
  if (why === 'manual') return;
  setConcentrating(ctx, caster, false);
  if (why === 'released') return;
  const spell = rec && !rec.hidden ? rec.spell : '?';
  ctx.post({
    kind: 'system',
    text: END_TEXT[why].replace('{name}', caster.name).replace('{spell}', spell),
    i18n: { key: END_KEY[why], params: { name: caster.name, spell } },
    roll: null,
    hidden: caster.secret || Boolean(rec?.hidden),
    about: figureId,
    // Einzelne Figur kann schon weg sein (Beschwörung endete mit).
    ...(caster.tokens.length === 1 ? { sceneId: caster.tokens[0]!.sceneId } : {}),
    who: { name: caster.unknown },
    characterName: null,
    target: null,
  });
}

/** Wirker (Schlüssel) der Konzentration, die an dieser Nachricht hängt, sonst null. */
export function concentrationKeyFor(ctx: ConditionCtx, messageId: string): string | null {
  return Object.entries(load(ctx)).find(([, r]) => r.messageId === messageId)?.[0] ?? null;
}

/** Konzentration auf genau diesen Zauber endet (Gegenzauber, Fläche beendet: ohne Meldung). */
export function endConcentrationFor(
  ctx: ConditionCtx,
  messageId: string,
  why: ConcentrationEnd = 'released',
): void {
  const key = Object.entries(load(ctx)).find(([, r]) => r.messageId === messageId)?.[0];
  if (key) endConcentration(ctx, key, why);
}

/**
 * Schaden an einer Figur bzw. einem Bogen: Konzentriert sich ihr Wirker, würfelt der Server KON-Rettung gegen
 * SG max(10, Schaden/2). Misslingen oder 0 TP beenden die Konzentration.
 */
export function concentrationDamage(
  ctx: ConditionCtx,
  /** Bogen- oder Figuren-ID des Getroffenen. */
  targetId: string,
  damage: number,
  hpAfter: number | null,
  rng: Rng,
): void {
  if (damage <= 0) return;
  const caster = casterOf(ctx, targetId);
  if (!caster || !caster.conditions.includes('concentrating')) return;
  if (hpAfter !== null && hpAfter <= 0) {
    endConcentration(ctx, caster.key, 'down', targetId);
    return;
  }
  const ch = caster.sheet ? getOne(ctx.db, 'characters', toCharacter, caster.key, ctx.advId) : null;
  // Shadowdark: Der Zauber hält nur mit einer neuen Zauberprobe.
  const spell = ch && heldSdSpell(ch, load(ctx)[caster.key]?.spell ?? '');
  const dc = spell ? sdSpellDc(spell.level!) : concentrationDc(editionOf(ctx), damage);
  rollFocus(ctx, caster, ch, { spell, dc, figureId: targetId }, rng);
}

/**
 * Shadowdark: Zu Beginn jedes eigenen Zugs hält ein Konzentrationszauber nur mit einer neuen
 * Zauberprobe. Misslingt sie, endet er; wirken lässt er sich weiterhin.
 */
export function focusTurn(
  ctx: ConditionCtx,
  /** Bogen- oder Figuren-ID der Figur am Zug. */
  figureId: string,
  rng: Rng,
): void {
  const caster = casterOf(ctx, figureId);
  const rec = caster && load(ctx)[caster.key];
  if (!caster?.sheet || !rec || rec.held) return;
  const ch = getOne(ctx.db, 'characters', toCharacter, caster.key, ctx.advId);
  const spell = ch && heldSdSpell(ch, rec.spell);
  if (!spell) return;
  rollFocus(ctx, caster, ch, { spell, dc: sdSpellDc(spell.level!), figureId }, rng);
}

interface FocusCheck {
  /** Shadowdark: gehaltener Zauber; null = KO-Rettung. */
  spell: SheetItem | null;
  dc: number;
  /** Betroffene Figur (bzw. Bogen). */
  figureId: string;
}

/** Wurf zum Halten; misslungen endet der Zauber (mit Angebot für den Wiederwurf). */
function rollFocus(
  ctx: ConditionCtx,
  caster: Caster,
  ch: Character | null,
  { spell, dc, figureId }: FocusCheck,
  rng: Rng,
): void {
  const rec = load(ctx)[caster.key];
  // Segnen/Verderben zählen auch beim Konzentrationswurf.
  const buffs = buffsOf(ctx, caster.key);
  // Der SG verriete die Stufe eines verdeckt gewirkten Zaubers eines NSC.
  const veiled = !!spell && !!rec?.hidden && !ch?.ownerPlayerId;
  const edge = traitEdge(ctx, figureId, { kind: 'save', ability: 'con' });
  const save = () => {
    const mode = takeStagger(ctx, figureId) ? 'disadvantage' : 'normal';
    const plain =
      saveExpression(editionOf(ctx), ch, 'con', mode) +
      buffSaveTerm(buffs, 'con') +
      auraSaveTerm(ctx, caster.key);
    return edge.apply(withEffects(ctx, figureId, 'save', plain), plain);
  };
  const expression =
    ch && spell ? withEffects(ctx, figureId, 'check', sdCastExpression(ch)) : save();
  const roll = edge.note(rollDice(expression, rng));
  const ok = roll.total >= dc;
  const sent = ctx.post({
    kind: 'roll',
    text: spell
      ? `${caster.name}: Zauberprobe zum Halten (SG ${dc}).`
      : `${caster.name}: Konzentrationswurf (KO-Rettung, SG ${dc}).`,
    i18n: {
      key: spell ? (ok ? 'logFocusOk' : 'logFocusFail') : ok ? 'logConcSaveOk' : 'logConcSaveFail',
      params: { name: caster.name, dc },
    },
    roll,
    hidden: caster.secret || veiled,
    about: figureId,
    characterName: caster.name,
    who: { speaker: caster.unknown, name: caster.unknown },
    target: null,
  });
  if (ok) return;
  const before = rec && luckHolder(ctx, caster.key) ? hpSnapshot(ctx.db, ctx.advId) : null;
  endConcentration(ctx, caster.key, 'failed', figureId);
  if (!rec || !before) return;
  offerReroll(ctx, sent, caster.key, roll, {
    focus: { dc, spell: rec.hidden ? '?' : rec.spell, sd: !!spell, tokenId: figureId },
    undo: changesSince(ctx.db, ctx.advId, before),
  });
}

/** Misslungener Konzentrationswurf (für den Wiederwurf). */
export interface FocusNote {
  dc: number;
  spell: string;
  /** Zauberprobe zum Halten (Shadowdark). */
  sd: boolean;
  /** Getroffene Figur (bzw. Bogen). */
  tokenId: string;
}

/** Lässt sich der verlorene Zauber noch halten? Nicht, wenn neu konzentriert oder am Boden. */
export function requireRefocus(ctx: ConditionCtx, charId: string): void {
  const c = getOne(ctx.db, 'characters', toCharacter, charId, ctx.advId);
  const down = c?.conditions.some((x) => x === 'unconscious' || x === 'dead');
  if (!c || down || load(ctx)[charId]) throw new ActionError('rerollGone');
}

/** Konzentration hält nach dem neuen Wurf doch: melden. */
export function announceRefocus(ctx: ConditionCtx, c: Character, { spell }: FocusNote): void {
  ctx.post({
    kind: 'system',
    text: `${c.name}: Konzentration auf „${spell}“ hält doch.`,
    i18n: { key: 'logConcHeld', params: { name: c.name, spell } },
    roll: null,
    hidden: false,
    about: c.id,
    characterName: null,
    target: null,
  });
}

/** Hält der Sprecher (noch) einen bereitgehaltenen Zauber per Konzentration? */
export function holdsReadied(ctx: ConditionCtx, as: string | null | undefined): boolean {
  const caster = as ? casterOf(ctx, as) : null;
  return !!caster && !!load(ctx)[caster.key]?.held;
}

/**
 * Bereitgehaltener Zauber endet: `released` (ausgelöst, still), `lapsed` (verfallen, Protokoll).
 * Nur, wenn die Konzentration noch dem bereitgehaltenen Zauber gilt.
 */
export function endReadied(
  ctx: ConditionCtx,
  as: string | null | undefined,
  why: 'released' | 'lapsed',
): void {
  const caster = as ? casterOf(ctx, as) : null;
  if (caster && load(ctx)[caster.key]?.held) endConcentration(ctx, caster.key, why);
}

/** Nach manueller Zustandsänderung: Vorgemerkte Enden abgleichen; fehlt „konzentriert“, endet der gemerkte Zauber still. */
export function syncConcentration(ctx: ConditionCtx, id: string): void {
  pruneBreaks(ctx, id);
  const caster = casterOf(ctx, id);
  if (!caster || caster.conditions.includes('concentrating')) return;
  if (load(ctx)[caster.key]) endConcentration(ctx, caster.key, 'manual');
}
