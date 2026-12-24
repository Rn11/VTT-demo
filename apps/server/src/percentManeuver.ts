import {
  MAX_GRAPPLES,
  buildPenalty,
  cocBuild,
  fieldNumber,
  grapplerOf,
  type Character,
  type ClientMessage,
  type Combatant,
  type PercentManeuver,
  type PercentSystem,
  type Scene,
  type Token,
} from '@vtt/shared';
import { ActionError } from './actions';
import { combatantSheet } from './economy';
import { linkedTokens } from './hplink';
import {
  announce,
  askAttack,
  clampSteps,
  fighter,
  helpless,
  mayAct,
  ownSteps,
  resolve,
  secretFor,
  spendAttack,
  situationOf,
  unarmed,
  weaponsOf,
  type Attack,
  type DuelCtx,
  type Weapon,
} from './percentCombat';
import { getOne, toScene, toToken } from './repo';
import { sceneTokens, visibilityContext, visibleEntity } from './visibility';

/**
 * Manöver in Call of Cthulhu und Delta Green: Nahkampfprobe der Figur am Zug, das Ziel weicht aus
 * oder schlägt zurück. Losreißen vergleicht sofort mit dem, der festhält.
 */

type ManeuverMessage = Extract<ClientMessage, { type: 'percent.maneuver' }>;

const LABEL: Record<PercentManeuver, string> = {
  prone: 'Umwerfen',
  disarm: 'Entwaffnen',
  hold: 'Festhalten',
  escape: 'Losreißen',
};

/** Manöver laufen über den waffenlosen Kampf; Kreaturen ohne den Wert nehmen ihren besten Angriff. */
export function maneuverWeapon(c: Character, system: PercentSystem): Weapon {
  const base = unarmed(c, system);
  if (fieldNumber(c.values[base.attack.skill ?? '']) !== null) return base;
  const melee = weaponsOf(c).filter((w) => w.attack.melee && !w.attack.skill);
  const value = Math.max(base.attack.value, ...melee.map((w) => w.attack.value));
  return { ...base, attack: { ...base.attack, value } };
}

/** Figur am Zug mit Bogen; Spieler nur für eigene. */
function actor(ctx: DuelCtx): { cur: Combatant; as: string; tokens: Token[] } {
  const combat = ctx.combat();
  if (!combat.active) throw new ActionError('noCombat');
  const cur = combat.combatants.find((c) => c.id === combat.currentId);
  const isGm = ctx.viewer.role === 'gm';
  const sheet = cur && combatantSheet({ db: ctx.db, advId: ctx.advId, combat, isGm }, cur);
  if (!cur || !sheet) throw new ActionError('percentNoAttack');
  if (!isGm && cur.hidden) throw new ActionError('forbidden');
  const own = cur.tokenId ? getOne(ctx.db, 'tokens', toToken, cur.tokenId, ctx.advId) : null;
  const linked = cur.characterId ? linkedTokens(ctx.db, ctx.advId, cur.characterId) : [];
  const tokens = [...(own ? [own] : []), ...linked.filter((t) => t.id !== own?.id)];
  // Gleichartige NSC teilen sich den Bogen: Die SL handelt mit der eingetragenen Figur.
  return { cur, as: isGm && own ? own.id : sheet.id, tokens };
}

function targetOf(ctx: DuelCtx, id: string | undefined, mine: readonly Token[]) {
  const target = id ? getOne(ctx.db, 'tokens', toToken, id, ctx.advId) : null;
  if (!id || mine.some((t) => t.id === id)) throw new ActionError('percentTarget');
  const sceneId = ctx.viewer.role === 'gm' ? (target?.sceneId ?? null) : ctx.activeSceneId;
  const scene = sceneId ? getOne(ctx.db, 'scenes', toScene, sceneId, ctx.advId) : null;
  const vis = visibilityContext(sceneId, scene, () => sceneTokens(ctx.db, ctx.advId, scene));
  if (!target || !scene || !visibleEntity(ctx.viewer, 'token', target, vis))
    throw new ActionError('notFound', { what: 'token' });
  return { target, scene };
}

const plan = (
  ctx: DuelCtx,
  maneuver: PercentManeuver,
  as: string,
  scene: Scene | null,
  target: Token,
  tokens: readonly Token[],
): Attack => {
  const who = fighter(ctx, as);
  if (!who) throw new ActionError('percentNoAttack');
  return {
    as,
    name: ctx.speaker(as),
    label: LABEL[maneuver],
    maneuver,
    hidden: false,
    weapon: maneuverWeapon(who.sheet, who.system),
    ...who,
    from: tokens.filter((t) => t.sceneId === target.sceneId),
    target,
    secret: secretFor(ctx, scene),
    situation: { steps: 0, reasons: [] },
    sceneId: scene?.id ?? null,
  };
};

export function declareManeuver(ctx: DuelCtx, msg: ManeuverMessage): void {
  const { cur, as, tokens } = actor(ctx);
  if (msg.maneuver === 'escape') return escape(ctx, as, tokens);
  const { target, scene } = targetOf(ctx, msg.targetId, tokens);
  const a = plan(ctx, msg.maneuver, as, scene, target, tokens);
  mayAct(ctx, a);
  if (msg.maneuver === 'hold' && (cur.grapples?.length ?? 0) >= MAX_GRAPPLES)
    throw new ActionError('forbidden');
  // Ohne eigene Figur auf der Szene ist niemand in Reichweite; die SL darf.
  if (!a.from.length && ctx.viewer.role !== 'gm')
    throw new ActionError('maneuverTooFar', { name: cur.name });
  const near = situationOf(
    ctx,
    scene,
    a.from,
    target,
    { ...a, attack: a.weapon.attack },
    undefined,
  );
  const own = ownSteps(ctx, a);
  const targetSheet = fighter(ctx, target.id)?.sheet;
  const smaller = a.system === 'coc7' ? buildPenalty(cocBuild(a.sheet), cocBuild(targetSheet)) : 0;
  if (smaller === null) throw new ActionError('percentTooStrong');
  announce(ctx, {
    ...a,
    // Die Frage lässt sich abbrechen und verriete sonst umsonst, wie groß das Ziel ist.
    askSteps: clampSteps(near.steps + own.steps),
    situation: {
      steps: clampSteps(near.steps + own.steps - smaller),
      reasons: [...near.reasons, ...own.reasons, ...(smaller ? ['stronger' as const] : [])],
    },
  });
}

/** Losreißen: sofort gegen den Nahkampfwert dessen, der festhält; ohne ihn eine einfache Probe. */
function escape(ctx: DuelCtx, as: string, tokens: readonly Token[]): void {
  const combat = ctx.combat();
  const held = tokens.find((t) => t.conditions.includes('grappled'));
  if (!held) throw new ActionError('notGrappled');
  const holder = tokens.flatMap((t) => grapplerOf(combat, t.id) ?? [])[0];
  const isGm = ctx.viewer.role === 'gm';
  const sheet = holder && combatantSheet({ db: ctx.db, advId: ctx.advId, combat, isGm }, holder);
  const figures = [
    ...(holder?.tokenId ? [getOne(ctx.db, 'tokens', toToken, holder.tokenId, ctx.advId)] : []),
    ...(sheet ? linkedTokens(ctx.db, ctx.advId, sheet.id) : []),
  ].flatMap((t) => (t && t.sceneId === held.sceneId ? [t] : []));
  const target = figures[0] ?? held;
  const scene = getOne(ctx.db, 'scenes', toScene, held.sceneId, ctx.advId);
  const a = plan(ctx, 'escape', as, scene, target, tokens);
  const thrown = askAttack(ctx, a);
  const grip = figures[0] && !helpless(target) ? fighter(ctx, target.id) : null;
  resolve(ctx, a, grip ? 'fight' : 'none', () => spendAttack(ctx, a), {
    counterWith: grip ? maneuverWeapon(grip.sheet, grip.system) : undefined,
    thrown,
  });
}
