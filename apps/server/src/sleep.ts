import {
  fallAsleep,
  SLEEP_ROUNDS,
  formatTerm,
  isSleepPool,
  isSleepSpell,
  parseDice,
  spellRoll,
  type Character,
  type ClientMessage,
  sleepless,
  type Combat,
  type Message,
  type Token,
} from '@vtt/shared';
import { ActionError } from './actions';
import { applyFailedSaves, type ConditionCtx } from './conditions';
import { healSource, spellName } from './heal';
import { canRevert, revertChanges, type HpUndo, type RevertCtx } from './hpUndo';
import { editionOf, getOne, parseJson, toCharacter, toToken } from './repo';
import { buffTargets } from './save';
import type { Viewer } from './visibility';

/**
 * Schlaf nach TP (Regelstand 2014): Der Wurf ist ein Vorrat, der die Schwächsten zuerst erfasst.
 * Einen Rettungswurf gibt es nicht; wer nicht schläft, wird übergangen.
 */

type PlanCtx = Pick<ConditionCtx, 'db' | 'advId'> & {
  viewer: Viewer;
  activeSceneId: string | null;
};

type SleepRoll = Pick<
  Extract<ClientMessage, { type: 'dice.roll' }>,
  'label' | 'expression' | 'use'
>;

/** Gleiche Würfel in anderer Schreibweise („5W8“, „5d8“)? */
const sameDice = (a: string, b: string): boolean => {
  const key = (x: string) =>
    parseDice(x)
      .map((term) => formatTerm(term, false))
      .sort()
      .join('');
  return key(a) === key(b);
};

/** Der Vorrat kommt aus dem Bogen: Sonst schliefe jeder ein, und TP ließen sich abfragen. */
function knowsSleep(caster: Character | null, msg: SleepRoll): boolean {
  const source = healSource(caster, spellName(msg.label ?? ''));
  if (!caster || !source || !isSleepPool(source)) return false;
  const paid = msg.use && (msg.use.item === source.name || msg.use.spell === source.name);
  const level = source.level;
  const slot = paid ? (msg.use!.slot ?? level) : level;
  return sameDice(msg.expression, spellRoll(caster, source, slot));
}

/** Zauber und Ziele prüfen, bevor er etwas kostet; Spieler nur mit Schlaf aus dem eigenen Bogen. */
export function planSleep(
  ctx: PlanCtx,
  caster: Character | null,
  msg: SleepRoll,
  targetIds: readonly string[],
): string[] {
  const allowed =
    isSleepSpell(msg.label ?? '') && (ctx.viewer.role === 'gm' || knowsSleep(caster, msg));
  if (!allowed) throw new ActionError('forbidden');
  return buffTargets(ctx, targetIds);
}

export interface Slumber {
  combat: Combat;
  /** Eingeschlafene Figuren. */
  asleep: string[];
}

export function putToSleep(
  ctx: ConditionCtx,
  combat: Combat,
  sent: Message,
  targetIds: readonly string[],
): Slumber {
  const edition = editionOf(ctx);
  const tokens = targetIds.flatMap((id) => getOne(ctx.db, 'tokens', toToken, id, ctx.advId) ?? []);
  const key = (t: Token) => t.characterId ?? t.id;
  const sleepers = tokens.flatMap((t, i) => {
    const twin = tokens.findIndex((x) => key(x) === key(t)) !== i;
    const awake = !t.conditions.some((c) => c === 'dead' || c === 'unconscious');
    const sheet = t.characterId
      ? getOne(ctx.db, 'characters', toCharacter, t.characterId, ctx.advId)
      : null;
    if (twin || !awake || t.hp === null || t.hp <= 0 || sleepless(edition, sheet)) return [];
    return [{ id: t.id, hp: t.hp }];
  });
  const asleep = fallAsleep(sent.roll?.total ?? 0, sleepers);
  const effect = {
    condition: 'unconscious',
    rounds: SLEEP_ROUNDS,
    fragile: true,
    shake: true,
    cause: sent.id,
  } as const;
  const next = applyFailedSaves(ctx, combat, effect, sent.hidden ? '?' : sent.text, asleep);
  for (const t of tokens.filter((x) => asleep.includes(x.id))) announceSleep(ctx, sent, t);
  if (!asleep.length)
    ctx.post({
      ...NOTE,
      text: 'Niemand schläft ein.',
      i18n: { key: 'logSleepNone', params: {} },
      hidden: sent.hidden,
      about: tokens.map((t) => t.id),
    });
  return { combat: next, asleep };
}

const NOTE = { kind: 'system', roll: null, characterName: null, target: null } as const;

function announceSleep(ctx: ConditionCtx, sent: Message, t: Token): void {
  ctx.post({
    ...NOTE,
    text: `${t.name} schläft ein.`,
    i18n: { key: 'logAsleep', params: { name: t.name } },
    hidden: sent.hidden || ctx.rooms.combatantSecret(ctx.advId, { hidden: false, tokenId: t.id }),
    about: t.id,
    who: { name: t.id },
  });
}

/** Per Gegenzauber unterbrochen: Der Schlaf und was er beendet hat, wird zurückgenommen. */
export function wakeCountered(ctx: RevertCtx, messageId: string): void {
  const row = ctx.db
    .prepare('SELECT hp, hp_undo FROM messages WHERE id = ? AND adventure_id = ?')
    .get(messageId, ctx.advId) as { hp: string | null; hp_undo: string | null } | undefined;
  const stored = row && !row.hp ? parseJson<HpUndo | null>(row.hp_undo, null) : null;
  if (!stored) return;
  const ids = Object.keys(stored.tables.tokens);
  if (canRevert(ctx, stored, ids)) revertChanges(ctx, stored, ids);
  ctx.db.prepare('UPDATE messages SET hp_undo = NULL WHERE id = ?').run(messageId);
}
