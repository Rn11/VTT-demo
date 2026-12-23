import {
  MB_FIELDS,
  MB_TEMPLATE,
  fieldNumber,
  isMb,
  mbDown,
  mbMoraleOutcome,
  mbMoraleShaken,
  mbNumber,
  mbRest,
  rollBroken,
  rollDice,
  turnMembers,
  type Character,
  type Combat,
  type Condition,
  type RestKind,
  type Rng,
} from '@vtt/shared';
import { ActionError } from './actions';
import { setSheetCondition, type ConditionCtx } from './conditions';
import { loadTime } from './gametime';
import { sheetNumber, syncTokensFromSheet } from './hplink';
import { getOne, toCharacter } from './repo';
import { announce, base, sheetIdOf, writeValues } from './sdDying';

/**
 * Mörk Borg außerhalb des Angriffs (Regeln: shared/mb-rules.ts): Zusammenbruch bei 0 TP, Tod
 * darunter, Rast, Ablauf nach Spielzeit und Moral der Gegner. Automatisch zerbrechen nur
 * Spielercharaktere; Moralwürfe liest nur die SL.
 */

const HOUR = 3600;
const RISE_DIE = 4;
const DOWN: readonly Condition[] = ['unconscious', 'stunned', 'dying'];

const load = (ctx: ConditionCtx, id: string): Character | null => {
  const c = getOne(ctx.db, 'characters', toCharacter, id, ctx.advId);
  return c && isMb(c) ? c : null;
};

type Params = Record<string, string | number>;

function say(ctx: ConditionCtx, c: Character, key: string, text: string, params: Params = {}) {
  announce(ctx, c, key, text, params);
}

function clearBroken(ctx: ConditionCtx, id: string): void {
  writeValues(ctx, id, { [MB_FIELDS.brokenRounds]: '', [MB_FIELDS.bleedUntil]: '' });
}

/** Wieder auf den Beinen. */
function recover(ctx: ConditionCtx, id: string): void {
  clearBroken(ctx, id);
  for (const x of DOWN) setSheetCondition(ctx, id, x, false);
}

function die(ctx: ConditionCtx, c: Character): void {
  recover(ctx, c.id);
  setSheetCondition(ctx, c.id, 'dead', true);
  say(ctx, c, 'logWoundDead', 'ist tot.');
}

/** Genau 0 TP: 1W4 auf die Tabelle „Zerbrochen“. */
function breakDown(ctx: ConditionCtx, c: Character, rng: Rng): void {
  const b = rollBroken(rng);
  if (b.kind === 'dead') return die(ctx, c);
  if (b.kind === 'bleed') {
    const hours = b.hours ?? 1;
    writeValues(ctx, c.id, { [MB_FIELDS.bleedUntil]: loadTime(ctx).seconds + hours * HOUR });
    setSheetCondition(ctx, c.id, 'dying', true);
    say(ctx, c, 'mbBrokenBleed', `zerbricht und verblutet in ${hours} Stunde(n).`, { n: hours });
    return;
  }
  const n = b.rounds ?? 1;
  writeValues(ctx, c.id, { [MB_FIELDS.brokenRounds]: n });
  setSheetCondition(ctx, c.id, b.kind === 'out' ? 'unconscious' : 'stunned', true);
  if (b.kind === 'out') say(ctx, c, 'mbBrokenOut', `wird ohnmächtig (${n} Runden).`, { n });
  else if (b.kind === 'eye')
    say(ctx, c, 'mbBrokenEye', `verliert ein Auge und liegt ${n} Runden am Boden.`, { n });
  else say(ctx, c, 'mbBrokenLimb', `bricht sich etwas und liegt ${n} Runden am Boden.`, { n });
}

/** Nach einer TP-Änderung: zerbricht, stirbt, steht wieder auf (nur Spielercharaktere). */
export function mbAfterHp(
  ctx: ConditionCtx,
  charId: string,
  before: number | null,
  /** Schaden an den TP; 0 = Heilung. */
  damage: number,
  rng: Rng,
): void {
  const c = load(ctx, charId);
  const after = c && sheetNumber(c.values['hp']);
  if (!c?.ownerPlayerId || before === null || after === null) return;
  if (c.conditions.includes('dead')) return;
  if (after > 0) {
    if (before <= 0 || mbDown(c)) recover(ctx, c.id);
    return;
  }
  if (damage <= 0) return;
  // Unter 0 TP oder im Liegen getroffen: tot.
  if (damage > before) die(ctx, c);
  else breakDown(ctx, c, rng);
}

/** Schaden bei 0 TP zählt noch: Er tötet. */
export const mbMayDie = (c: Character): boolean =>
  isMb(c) && !!c.ownerPlayerId && !c.conditions.includes('dead');

/** Zurückgenommener Schaden: seither Gestorbene und Zerbrochene stehen wieder. */
export function mbAfterUndo(ctx: ConditionCtx, c: Character, before: number): void {
  if (!isMb(c) || before > 0 || (sheetNumber(c.values['hp']) ?? 0) <= 0) return;
  if (c.conditions.includes('dead')) setSheetCondition(ctx, c.id, 'dead', false);
  if (mbDown(c) || DOWN.some((x) => c.conditions.includes(x))) recover(ctx, c.id);
}

/** Eine Runde am Boden; danach mit 1W4 TP wieder auf den Beinen. */
function downRound(ctx: ConditionCtx, c: Character, rng: Rng): void {
  // Von Hand für tot erklärt: niemand steht mehr auf.
  if (c.conditions.includes('dead')) return clearBroken(ctx, c.id);
  // Von Hand geheilt (Bogen, Figur): steht schon wieder.
  if ((sheetNumber(c.values['hp']) ?? 0) > 0) return recover(ctx, c.id);
  const left = mbNumber(c, MB_FIELDS.brokenRounds);
  if (left <= 0) return;
  if (left > 1) return writeValues(ctx, c.id, { [MB_FIELDS.brokenRounds]: left - 1 });
  const max = fieldNumber(c.values['hpMax']);
  const roll = rng(RISE_DIE);
  const hp = max !== null && max > 0 ? Math.min(max, roll) : roll;
  writeValues(ctx, c.id, { hp });
  recover(ctx, c.id);
  syncTokensFromSheet(ctx, c.id);
  say(ctx, c, 'mbRises', `rappelt sich mit ${hp} TP wieder auf.`, { hp });
}

/** Zugende: Runden am Boden zählen. */
export function mbTurnEnd(ctx: ConditionCtx, combat: Combat, rng: Rng): void {
  const ids = new Set(turnMembers(combat).flatMap((x) => sheetIdOf(ctx, x) ?? []));
  for (const id of ids) {
    const c = load(ctx, id);
    if (c && mbDown(c)) downRound(ctx, c, rng);
  }
}

/** Knopf außerhalb des Kampfs: eine Runde vergeht. */
export function mbPassRound(ctx: ConditionCtx, c: Character, combat: Combat, rng: Rng): void {
  if (mbNumber(c, MB_FIELDS.brokenRounds) <= 0) throw new ActionError('notDying', { name: c.name });
  if (combat.active && combat.combatants.some((x) => sheetIdOf(ctx, x) === c.id))
    throw new ActionError('deathTimerAuto');
  downRound(ctx, c, rng);
}

const sheets = (ctx: ConditionCtx): Character[] =>
  (
    ctx.db
      .prepare('SELECT * FROM characters WHERE adventure_id = ? AND template_id = ?')
      .all(ctx.advId, MB_TEMPLATE) as Record<string, unknown>[]
  ).map(toCharacter);

/** Vergangene Spielzeit: Benommenheit endet, Verblutende sterben. */
export function mbElapse(ctx: ConditionCtx, now: number): void {
  for (const c of sheets(ctx)) {
    const dizzy = mbNumber(c, MB_FIELDS.dizzyUntil);
    if (dizzy > 0 && dizzy <= now)
      writeValues(ctx, c.id, { [MB_FIELDS.dizzy]: false, [MB_FIELDS.dizzyUntil]: '' });
    const bleed = mbNumber(c, MB_FIELDS.bleedUntil);
    if (bleed <= 0 || bleed > now) continue;
    if (c.conditions.includes('dead')) clearBroken(ctx, c.id);
    else if ((sheetNumber(c.values['hp']) ?? 0) > 0) recover(ctx, c.id);
    else die(ctx, c);
  }
}

/** Rast: heilt, gibt nach der Nacht neue Kräfte und Omen; Liegende und Tote ruhen vergeblich. */
export function mbTakeRest(ctx: ConditionCtx, id: string, kind: RestKind, rng: Rng): void {
  const c = load(ctx, id);
  const before = c && sheetNumber(c.values['hp']);
  if (!c || before === null || before <= 0 || c.conditions.includes('dead')) return;
  const r = mbRest(c, kind, rng);
  writeValues(ctx, id, r.values);
  syncTokensFromSheet(ctx, id);
  const hp = r.hp > 0 ? `+${r.hp}` : String(r.hp);
  const params = { hp, powers: r.powers ?? 0, omens: r.omens ?? mbNumber(c, MB_FIELDS.omens) };
  if (kind === 'long')
    say(
      ctx,
      c,
      'mbRestLong',
      `: ${hp} TP, Kräfte heute ${params.powers}, Omen ${params.omens}.`,
      params,
    );
  else say(ctx, c, 'mbRestShort', `: ${hp} TP.`, params);
  if (r.hp < 0) {
    mbAfterHp(ctx, id, before, -r.hp, rng);
    syncTokensFromSheet(ctx, id);
  }
}

// ---------------------------------------------------------------------------------------------
// Moral

const MORALE = {
  holds: ['mbMoraleHolds', 'Moral – hält stand'],
  flees: ['mbMoraleFlees', 'Moral – flieht'],
  yields: ['mbMoraleYields', 'Moral – ergibt sich'],
} as const;

/** 2W6 gegen den Moralwert, nur für die SL. */
function rollMorale(ctx: ConditionCtx, c: Character, rng: Rng): void {
  // Eine Predigt nimmt einmal den Mut.
  const cowed = mbNumber(c, MB_FIELDS.cowed);
  const morale = Math.max(0, mbNumber(c, MB_FIELDS.morale) - cowed);
  if (cowed) writeValues(ctx, c.id, { [MB_FIELDS.cowed]: '' });
  const roll = rollDice('2d6', rng);
  const [key, text] = MORALE[mbMoraleOutcome(roll.total, morale, rng)];
  ctx.post({
    ...base(c),
    hidden: true,
    kind: 'roll',
    text: `${text} (${morale})`,
    i18n: { key, params: { n: morale } },
    roll,
    characterName: c.name,
    who: { speaker: c.id },
  });
}

/** Gegner im Kampf, die einen Moralwert haben. */
export function brave(
  ctx: ConditionCtx,
  combat: Combat,
): { all: Character[]; standing: Character[] } {
  const ids = new Set(
    combat.active ? combat.combatants.flatMap((x) => sheetIdOf(ctx, x) ?? []) : [],
  );
  const all = [...ids].flatMap((id) => {
    const c = load(ctx, id);
    return c && !c.ownerPlayerId && mbNumber(c, MB_FIELDS.morale) > 0 ? [c] : [];
  });
  const standing = all.filter(
    (c) => (sheetNumber(c.values['hp']) ?? 1) > 0 && !c.conditions.includes('dead'),
  );
  return { all, standing };
}

export interface MbHit {
  id: string;
  before: number | null;
  /** Schaden an den TP; 0 = Heilung. */
  damage: number;
}

/**
 * Nach einer Aktion mit allen Getroffenen: Ist damit die halbe Gruppe gefallen, prüfen die
 * Übrigen; ein einzelner Gegner prüft, sobald er auf ein Drittel seiner TP fällt.
 */
export function mbMoraleAfter(
  ctx: ConditionCtx,
  hits: readonly MbHit[],
  rng: Rng,
  combat: Combat,
): void {
  const struck = hits.flatMap(({ id, before, damage }) => {
    const c = before !== null && before > 0 && damage > 0 ? load(ctx, id) : null;
    const after = c && sheetNumber(c.values['hp']);
    if (!c || c.ownerPlayerId || before === null || after === null) return [];
    return mbNumber(c, MB_FIELDS.morale) > 0 ? [{ c, before, after }] : [];
  });
  if (!struck.length) return;
  const { all, standing } = brave(ctx, combat);
  const down = all.length - standing.length;
  const fallen = struck.filter((x) => x.after <= 0 && all.some(({ id }) => id === x.c.id)).length;
  if (fallen > 0 && down * 2 >= all.length && (down - fallen) * 2 < all.length) {
    for (const x of standing) rollMorale(ctx, x, rng);
    return;
  }
  if (standing.length > 1) return;
  for (const { c, before, after } of struck) {
    const max = fieldNumber(c.values['hpMax']) ?? before;
    if (after > 0 && mbMoraleShaken(before, after, max)) rollMorale(ctx, c, rng);
  }
}

/** Knopf der SL: ein Gegner oder alle stehenden im Kampf. */
export function checkMorale(
  ctx: ConditionCtx,
  characterId: string | undefined,
  combat: Combat,
  rng: Rng,
): void {
  const one = characterId ? load(ctx, characterId) : null;
  const list = characterId
    ? one && mbNumber(one, MB_FIELDS.morale) > 0
      ? [one]
      : []
    : brave(ctx, combat).standing;
  if (!list.length) throw new ActionError('mbNoMorale');
  for (const c of list) rollMorale(ctx, c, rng);
}
