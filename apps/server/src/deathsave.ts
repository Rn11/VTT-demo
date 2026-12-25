import {
  DEATH_FAIL_KEY,
  EXHAUSTION_DEAD,
  DEATH_SAVES_NEEDED,
  DEATH_SUCCESS_KEY,
  deathDamage,
  deathSaveStep,
  deathSavesFromValues,
  deathState,
  effectiveHpMax,
  exhaustionLevel,
  exhaustedExpression,
  DEATH_STABILIZE_DC,
  checkOutcome,
  type CheckOutcome,
  type Character,
  type DeathSaves,
  type DeathStep,
  type Rng,
  type RollResult,
} from '@vtt/shared';
import { throwDice, type Hand } from './handDice';
import { withEffects } from './effects';
import { traitEdge } from './traits';
import { getOne, toCharacter, editionOf } from './repo';
import { sheetHasField } from './hplink';
import { auraSaveTerm } from './areas';
import { setSheetCondition, type ConditionCtx } from './conditions';
import { ActionError, type NewMessage } from './actions';
import { lapseOffers, offerReroll } from './reroll';

/**
 * Todesrettungswürfe (D&D 5e) für Spielercharaktere: Bogen mit Feldern `deathSuccess`/`deathFail`
 * und Besitzer. 0 TP = bewusstlos; Schaden bei 0 TP = Misserfolg; Heilung setzt alles zurück.
 * NSC-Bögen bleiben außen vor (die SL entscheidet selbst, wann Monster sterben).
 */

/** Hat der Bogen Todesrettungswürfe? */
export function tracksDeathSaves(c: Character): boolean {
  return c.ownerPlayerId !== null && sheetHasField(c, DEATH_FAIL_KEY);
}

/** Zählt Schaden bei 0 TP noch als Misserfolg? */
export const mayCountDeath = (c: Character): boolean =>
  tracksDeathSaves(c) && deathState(deathSavesFromValues(c.values)) !== 'dead';

/** Deutscher Rückfalltext je Ausgang (Client übersetzt per `death_*`). */
const TEXT: Record<DeathStep['roll'] | DeathStep['state'], string> = {
  success: 'Erfolg',
  fail: 'Misserfolg',
  critFail: 'zwei Misserfolge',
  critSuccess: 'wieder bei Bewusstsein',
  dying: 'Misserfolg',
  stable: 'stabil',
  dead: 'tot',
  revived: 'wieder bei Bewusstsein mit 1 TP',
};

/** Zähler (und ggf. TP) in den Bogen schreiben, verknüpfte Figuren mitziehen. */
function writeSaves(
  ctx: ConditionCtx,
  c: Character,
  saves: DeathSaves,
  hp?: number,
  sync?: (charId: string) => void,
): void {
  const values = {
    ...c.values,
    [DEATH_SUCCESS_KEY]: saves.success,
    [DEATH_FAIL_KEY]: saves.fail,
    ...(hp !== undefined ? { hp } : {}),
  };
  ctx.db.prepare('UPDATE characters SET data = ? WHERE id = ?').run(JSON.stringify(values), c.id);
  ctx.rooms.broadcastEntity(ctx.advId, 'character', { ...c, values });
  if (hp !== undefined) sync?.(c.id);
}

/** An Erschöpfung gestorben: hat mit Schaden nichts zu tun. */
export const exhaustionDead = (c: Character): boolean =>
  exhaustionLevel(c.values) >= EXHAUSTION_DEAD;

/** Erschöpfung Stufe 6 erreicht: Charakter stirbt (Zustand „tot“ an Bogen und Figuren). */
export function exhaustionDeath(ctx: ConditionCtx, before: Character, after: Character): void {
  if (!exhaustionDead(after) || exhaustionDead(before)) return;
  if (after.conditions.includes('dead')) return;
  setSheetCondition(ctx, after.id, 'dead', true);
  ctx.post({
    kind: 'system',
    text: `${after.name} stirbt an Erschöpfung.`,
    i18n: { key: 'logExhaustionDeath', params: { name: after.name } },
    roll: null,
    hidden: after.ownerPlayerId === null,
    about: after.id,
    who: { name: after.id },
    characterName: null,
    target: null,
  });
}

/** Der Schaden, der die Figur zu Boden brachte, ist zurückgenommen: wach, Zähler leer. */
export function reviveAfterUndo(ctx: ConditionCtx, c: Character): void {
  writeSaves(ctx, c, { success: 0, fail: 0 });
  setSheetCondition(ctx, c.id, 'unconscious', false);
  if (!exhaustionDead(c)) setSheetCondition(ctx, c.id, 'dead', false);
}

const hpOf = (c: Character): number | null => {
  const v = c.values['hp'];
  const n = typeof v === 'number' ? v : typeof v === 'string' ? parseInt(v, 10) : NaN;
  return Number.isFinite(n) ? n : null;
};

/** Heilkunde oder Heilerausrüstung: stabil, bleibt bewusstlos. */
export function stabilizeDeath(ctx: ConditionCtx, c: Character): void {
  writeSaves(ctx, c, { success: DEATH_SAVES_NEEDED, fail: 0 });
  lapseOffers(ctx, ['death'], c.id);
}

/** Inspiration auf eine misslungene Heilkunde-Probe; nur, solange die Figur noch stirbt. */
export function resettleStabilize(ctx: ConditionCtx, c: Character, total: number): CheckOutcome {
  if (
    !tracksDeathSaves(c) ||
    (hpOf(c) ?? 1) > 0 ||
    deathState(deathSavesFromValues(c.values)) !== 'dying'
  )
    throw new ActionError('rerollGone');
  const outcome = checkOutcome(total, DEATH_STABILIZE_DC, null);
  if (outcome === 'success') stabilizeDeath(ctx, c);
  return outcome;
}

/** Stand rund um einen misslungenen Todesrettungswurf (für den Wiederwurf). */
export interface DeathNote {
  before: DeathSaves;
  after: DeathSaves;
}

/** Ergebnis in Zuständen: tot, wach (1 TP) oder weiter bewusstlos. */
function applyState(ctx: ConditionCtx, charId: string, state: DeathStep['state']): void {
  if (state === 'dead') setSheetCondition(ctx, charId, 'dead', true);
  if (state === 'revived') setSheetCondition(ctx, charId, 'unconscious', false);
}

/**
 * Todesrettungswurf würfeln (Server-W20) und Zähler fortschreiben. Nur bei 0 TP und solange die
 * Figur weder stabil noch tot ist.
 */
export function rollDeathSave(
  ctx: ConditionCtx,
  c: Character,
  rng: Rng,
  sync: (charId: string) => void,
  hand?: Hand,
): void {
  if (!tracksDeathSaves(c)) throw new ActionError('deathSaveNotDying');
  const hp = hpOf(c);
  if (hp === null || hp > 0 || deathState(deathSavesFromValues(c.values)) !== 'dying')
    throw new ActionError('deathSaveNotDying');
  // Erschöpfung wirkt auch auf den Todesrettungswurf.
  const edge = traitEdge(ctx, c.id, { kind: 'save' });
  const expression = withEffects(
    ctx,
    c.id,
    'save',
    exhaustedExpression(editionOf(ctx), '1d20', exhaustionLevel(c.values), 'save') +
      auraSaveTerm(ctx, c.id),
  );
  const roll = edge.note(throwDice(hand, edge.apply(expression), rng, c.name));
  const before = deathSavesFromValues(c.values);
  const { step, line } = settleRoll(ctx, c, before, roll, sync);
  const sent = ctx.post({
    kind: 'roll',
    ...line,
    roll,
    hidden: false,
    about: c.id,
    characterName: c.name,
    who: { speaker: c.id },
    target: null,
  });
  if (step.roll === 'fail' || step.roll === 'critFail')
    offerReroll(ctx, sent, c.id, roll, { death: { before, after: step.saves } });
}

/** Wurf auswerten: Zähler, TP und Zustände schreiben; liefert die Protokollzeile. */
function settleRoll(
  ctx: ConditionCtx,
  c: Character,
  before: DeathSaves,
  roll: RollResult,
  sync: (charId: string) => void,
): { step: DeathStep; line: Pick<NewMessage, 'text' | 'i18n'> } {
  // Natürliche 1 und 20 zählen am Würfel, die Aura des Schutzes nur gegen den SG.
  const die = roll.terms.find((t) => t.type === 'dice');
  const natural = die?.type === 'dice' ? die.subtotal : roll.total;
  const step = deathSaveStep(before, natural, roll.total - natural);
  writeSaves(ctx, c, step.saves, step.state === 'revived' ? 1 : undefined, sync);
  applyState(ctx, c.id, step.state);
  const outcome = step.state === 'dying' ? step.roll : step.state;
  const line = {
    text: `Todesrettungswurf – ${TEXT[outcome]} (${step.saves.success} ✓ / ${step.saves.fail} ✗)`,
    i18n: {
      key: `death_${outcome}`,
      params: { success: step.saves.success, fail: step.saves.fail },
    },
  };
  return { step, line };
}

/** Todesrettung mit neuem Ergebnis; nur, solange seither nichts an den Zählern geschah. */
export function resettleDeath(
  ctx: ConditionCtx,
  charId: string,
  { before, after }: DeathNote,
  roll: RollResult,
  sync: (charId: string) => void,
): Pick<NewMessage, 'text' | 'i18n'> {
  const c = getOne(ctx.db, 'characters', toCharacter, charId, ctx.advId);
  const now = c && deathSavesFromValues(c.values);
  if (!c || !now || (hpOf(c) ?? 1) > 0 || now.success !== after.success || now.fail !== after.fail)
    throw new ActionError('rerollGone');
  if (deathState(after) === 'dead' && !exhaustionDead(c))
    setSheetCondition(ctx, charId, 'dead', false);
  const fresh = getOne(ctx.db, 'characters', toCharacter, charId, ctx.advId) ?? c;
  return settleRoll(ctx, fresh, before, roll, sync).line;
}

/**
 * Nach einer TP-Änderung: auf 0 gefallen = bewusstlos (Zähler neu), Schaden bei 0 TP = Misserfolg,
 * geheilt über 0 = wach und Zähler zurück.
 */
export function deathAfterHp(
  ctx: ConditionCtx,
  charId: string,
  before: number | null,
  /** Schaden an den TP (nach temporären TP); 0 = Heilung oder ganz abgefangen. */
  damage: number,
): void {
  const c = getOne(ctx.db, 'characters', toCharacter, charId, ctx.advId);
  if (!c || !tracksDeathSaves(c) || before === null) return;
  const after = hpOf(c);
  if (after === null) return;
  if (after !== before || damage > 0) lapseOffers(ctx, ['death'], charId);
  const saves = deathSavesFromValues(c.values);
  // Tote bleiben tot (die SL nimmt den Zustand von Hand ab).
  if (deathState(saves) === 'dead') return;
  const max = effectiveHpMax(editionOf(ctx), c.values);
  if (before > 0 && after <= 0 && max !== null && damage - before >= max) {
    // Massiver Schaden: Rest nach 0 TP mindestens TP-Maximum = sofort tot.
    writeSaves(ctx, c, { success: 0, fail: DEATH_SAVES_NEEDED });
    setSheetCondition(ctx, c.id, 'dead', true);
    return;
  }
  if (before > 0 && after <= 0) {
    writeSaves(ctx, c, { success: 0, fail: 0 });
    setSheetCondition(ctx, c.id, 'unconscious', true);
    return;
  }
  if (before <= 0 && after > 0) {
    writeSaves(ctx, c, { success: 0, fail: 0 });
    setSheetCondition(ctx, c.id, 'unconscious', false);
    return;
  }
  if (before <= 0 && after <= 0 && damage > 0) {
    const next = deathDamage(saves);
    writeSaves(ctx, c, next);
    if (deathState(next) === 'dead') setSheetCondition(ctx, c.id, 'dead', true);
  }
}
