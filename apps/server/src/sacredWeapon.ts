import {
  SACRED_BLADE_KEY,
  SACRED_KEY,
  SACRED_ROUNDS,
  canSanctify,
  changePool,
  clearedSacred,
  fieldNumber,
  sacredRounds,
  sacredWeapons,
  type Character,
} from '@vtt/shared';
import { ActionError } from './actions';
import { sceneOfFigure } from './audience';
import { writeSheet } from './bardic';
import { say } from './classFeatures';
import type { CasterCtx } from './casterFeatures';
import type { ConditionCtx } from './conditions';
import { linkedTokens } from './hplink';
import { requirePool } from './metamagic';
import { getAdventure, getOne, toCharacter, toToken } from './repo';
import { dimBurn, planLight } from './torches';

/**
 * Göttliche Macht: Geheiligte Waffe (Regeln: shared/sacred-weapon.ts). Endet nach 10 Runden, bei
 * 0 TP, mit dem Kampf oder der nächsten Rast; das Licht der Figur geht mit.
 */

const LIGHT = 'sacredWeapon';

/** Figur leuchten lassen, zuerst die der laufenden Szene; helleres oder festes Licht bleibt. */
function shine(ctx: CasterCtx, c: Character): void {
  const { db, rooms, advId } = ctx;
  const active = getAdventure(db, advId)?.activeSceneId ?? null;
  const here = sceneOfFigure(db, advId, c.id, rooms.sceneResolver(advId), active);
  const tokens = linkedTokens(db, advId, c.id);
  const onStage = tokens.filter((t) => t.sceneId === here);
  for (const t of onStage.length ? onStage : tokens) {
    if (t.burn || t.light > 0) continue;
    planLight(ctx, LIGHT, c.id, t.id)();
    return;
  }
}

export function sanctify(
  ctx: CasterCtx,
  c: Character,
  wanted: string | undefined,
  lang: 'de' | 'en' | undefined,
): void {
  if (!canSanctify(c)) throw new ActionError('featureMissing');
  const weapons = sacredWeapons(c.items);
  const blade = wanted === undefined ? weapons[0] : weapons.find((it) => it.name === wanted);
  if (!blade) throw new ActionError('sacredWeapon');
  requirePool(c, 'channel', 1, 'Göttliche Macht');
  const pay = ctx.plan(c.id, 'action');
  writeSheet(ctx, c, {
    items: changePool(c, 'channel', -1, lang),
    values: { ...c.values, [SACRED_KEY]: SACRED_ROUNDS, [SACRED_BLADE_KEY]: blade.name },
  });
  pay();
  const text = `${c.name} heiligt die Waffe: ${blade.name}.`;
  say(ctx, c, text, 'logSacred', { name: c.name, weapon: blade.name });
  shine(ctx, c);
}

function endSacred(ctx: ConditionCtx, c: Character): void {
  writeSheet(ctx, c, { values: { ...c.values, ...clearedSacred } });
  dimSacred(ctx, c.id);
  say(ctx, c, `Die Waffe von ${c.name} ist nicht mehr geheiligt.`, 'logSacredEnd', {
    name: c.name,
  });
}

/** Licht der geheiligten Waffe löschen. */
export function dimSacred(ctx: ConditionCtx, charId: string): void {
  for (const t of linkedTokens(ctx.db, ctx.advId, charId)) dimBurn(ctx, t, LIGHT);
}

function age(ctx: ConditionCtx, c: Character, rounds: number): void {
  const left = sacredRounds(c.values) - rounds;
  if (left <= 0) endSacred(ctx, c);
  else writeSheet(ctx, c, { values: { ...c.values, [SACRED_KEY]: left } });
}

/** Beginn des eigenen Zugs: eine Runde weniger, bewusstlos endet die Wirkung. */
export function sacredTurnStart(ctx: ConditionCtx, id: string | null): void {
  if (!id) return;
  const sheetId = getOne(ctx.db, 'tokens', toToken, id, ctx.advId)?.characterId ?? id;
  const c = getOne(ctx.db, 'characters', toCharacter, sheetId, ctx.advId);
  if (c && sacredRounds(c.values)) age(ctx, c, c.conditions.includes('unconscious') ? Infinity : 1);
}

/** Bei 0 TP endet die Wirkung. */
export function sacredAfterHp(ctx: ConditionCtx, charId: string): void {
  const c = getOne(ctx.db, 'characters', toCharacter, charId, ctx.advId);
  if (c && sacredRounds(c.values) && (fieldNumber(c.values['hp']) ?? 1) <= 0) endSacred(ctx, c);
}

/** Spielzeit vergeht (Runden); ohne Angabe endet jede geheiligte Waffe (Kampfende). */
export function elapseSacred(ctx: ConditionCtx, rounds = Infinity): void {
  if (rounds <= 0) return;
  const rows = ctx.db
    .prepare('SELECT * FROM characters WHERE adventure_id = ? AND data LIKE ?')
    .all(ctx.advId, `%"${SACRED_KEY}"%`) as Record<string, unknown>[];
  for (const c of rows.map(toCharacter)) if (sacredRounds(c.values)) age(ctx, c, rounds);
}
