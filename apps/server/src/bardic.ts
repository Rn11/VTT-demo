import {
  BARDIC_KEY,
  BARDIC_LEFT_KEY,
  BARDIC_RANGE_M,
  BARDIC_SECONDS,
  bardLevel,
  bardicDie,
  bardicDieAt,
  bardicUses,
  clearedBardic,
  fieldNumber,
  metersPerCell,
  spendBardic,
  type Character,
  type ClientMessage,
} from '@vtt/shared';
import { ActionError } from './actions';
import type { ConditionCtx } from './conditions';
import { linkedTokens } from './hplink';
import { getOne, toCharacter, toScene } from './repo';
import type { Viewer } from './visibility';
import { owns } from './standIn';

/** Bardische Inspiration geben und verfallen lassen (Regeln: shared/bardic.ts, Einsatz: reroll.ts). */

export interface BardicCtx extends ConditionCtx {
  viewer: Viewer;
  /** Bonusaktion prüfen (wirft, wenn verbraucht); das Ergebnis bucht sie ab. */
  planBonus: (as: string) => () => void;
}

const UNABLE = ['unconscious', 'paralyzed', 'stunned', 'petrified', 'incapacitated', 'dead'];

/** Bogenwerte und Einträge speichern und verteilen. */
export function writeSheet(
  ctx: ConditionCtx,
  c: Character,
  next: Partial<Pick<Character, 'items' | 'values'>>,
): Character {
  const merged = { ...c, ...next };
  ctx.db
    .prepare('UPDATE characters SET data = ?, items = ? WHERE id = ?')
    .run(JSON.stringify(merged.values), JSON.stringify(merged.items), c.id);
  ctx.rooms.broadcastEntity(ctx.advId, 'character', merged);
  return merged;
}

/** Stehen beide sichtbar auf derselben Karte, zählt die Entfernung; sonst entscheidet der Tisch. */
function requireRange(ctx: BardicCtx, giver: Character, target: Character): void {
  if (ctx.viewer.role === 'gm') return;
  const figures = (c: Character) => linkedTokens(ctx.db, ctx.advId, c.id).filter((t) => !t.hidden);
  const targets = figures(target);
  const distances = figures(giver).flatMap((a) => {
    const scene = getOne(ctx.db, 'scenes', toScene, a.sceneId, ctx.advId);
    if (!scene) return [];
    const cell = metersPerCell(scene) / scene.gridSize;
    return targets
      .filter((b) => b.sceneId === a.sceneId)
      .map((b) => Math.hypot(a.x - b.x, a.y - b.y) * cell);
  });
  const dist = Math.min(...distances);
  if (distances.length && dist > BARDIC_RANGE_M)
    throw new ActionError('bardicRange', {
      name: target.name,
      dist: Math.round(dist * 10) / 10,
      reach: BARDIC_RANGE_M,
    });
}

export function giveBardic(
  ctx: BardicCtx,
  msg: Extract<ClientMessage, { type: 'bardic.give' }>,
): void {
  const { viewer } = ctx;
  const load = (id: string) => getOne(ctx.db, 'characters', toCharacter, id, ctx.advId);
  const giver = load(msg.as);
  if (!giver || (viewer.role !== 'gm' && !owns(viewer, giver.ownerPlayerId)))
    throw new ActionError('notFound', { what: 'character' });
  const level = bardLevel(giver);
  if (level <= 0) throw new ActionError('bardicNoBard');
  const target = load(msg.targetId);
  // Bögen der SL melden sich nicht anders als unpassende.
  if (!target?.ownerPlayerId || target.templateId !== 'dnd5e' || target.id === giver.id)
    throw new ActionError('bardicTarget');
  if (bardicDie(target)) throw new ActionError('bardicHeld', { name: target.name });
  if (giver.conditions.some((x) => UNABLE.includes(x))) throw new ActionError('forbidden');
  if (bardicUses(giver) === 0) throw new ActionError('noUses');
  requireRange(ctx, giver, target);
  const pay = ctx.planBonus(giver.id);

  const die = bardicDieAt(level);
  writeSheet(ctx, giver, { items: spendBardic(giver.items) });
  writeSheet(ctx, target, {
    values: { ...target.values, [BARDIC_KEY]: die, [BARDIC_LEFT_KEY]: BARDIC_SECONDS },
  });
  pay();
  ctx.post({
    kind: 'system',
    text: `${giver.name} inspiriert ${target.name} (W${die}).`,
    i18n: { key: 'logBardicGiven', params: { from: giver.name, name: target.name, die } },
    roll: null,
    hidden: giver.ownerPlayerId === null,
    about: [giver.id, target.id],
    characterName: null,
    target: null,
  });
}

/** Spielzeit vergeht: gehaltene Würfel verfallen nach 10 Minuten. */
export function elapseBardic(ctx: ConditionCtx, seconds: number): void {
  if (seconds <= 0) return;
  const rows = ctx.db
    .prepare('SELECT * FROM characters WHERE adventure_id = ? AND data LIKE ?')
    .all(ctx.advId, `%"${BARDIC_KEY}"%`) as Record<string, unknown>[];
  for (const c of rows.map(toCharacter)) {
    if (!bardicDie(c)) continue;
    const left = (fieldNumber(c.values[BARDIC_LEFT_KEY]) ?? BARDIC_SECONDS) - seconds;
    writeSheet(ctx, c, {
      values: { ...c.values, ...(left > 0 ? { [BARDIC_LEFT_KEY]: left } : clearedBardic) },
    });
  }
}
