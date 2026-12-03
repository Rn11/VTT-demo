import { randomInt } from 'node:crypto';
import {
  CUNNING_ACTIONS,
  adjacent,
  fieldRollExpression,
  getTemplate,
  hasCunningAction,
  rollDice,
  type Character,
  type ClientMessage,
  type Combat,
  type Combatant,
  type Token,
} from '@vtt/shared';
import { getOne, toScene, toToken } from './repo';
import { ActionError } from './actions';
import { combatantSheet, spendFor, type EconomyCtx } from './economy';
import { setSheetCondition, setTokenCondition, type ConditionCtx } from './conditions';
import { visibilityContext, sceneTokens, visibleEntity } from './visibility';
import type { CombatCtx } from './combat';

/**
 * Standardaktionen (D&D 5e) der Figur am Zug: verbrauchen die Aktion (Rückzug/Verstecken mit
 * Raffinierter Aktion auch die Bonusaktion), setzen die Wirkung im Kampfstand und melden sie
 * im Protokoll. Verstecken würfelt Heimlichkeit und setzt den Zustand „versteckt“.
 */

type StandardMessage = Extract<ClientMessage, { type: 'combat.standard' }>;

const STEALTH_FIELD = 'stealth';
const DEFAULT_STEALTH = 'd20';

const LOG_TEXT = {
  disengage: '{name} zieht sich zurück: keine Gelegenheitsangriffe bis Zugende.',
  dodge: '{name} weicht aus: Angriffe gegen {name} mit Nachteil.',
  help: '{name} hilft gegen {target}: nächster Angriff eines Verbündeten mit Vorteil.',
  hide: '{name} versteckt sich.',
  ready: '{name} hält eine Aktion bereit: {trigger}',
} as const;

const LOG_KEY = {
  disengage: 'logDisengage',
  dodge: 'logDodge',
  help: 'logHelp',
  hide: 'logHide',
  ready: 'logReady',
} as const;

const fill = (text: string, params: Record<string, string>): string =>
  text.replace(/\{(\w+)\}/g, (_m, k: string) => params[k] ?? '');

/** Figuren des Teilnehmers (direkt oder über den Bogen) auf der aktiven Szene. */
function ownTokens(ctx: CombatCtx, c: Combatant): Token[] {
  const sceneId = ctx.adv.activeSceneId;
  const scene = sceneId ? getOne(ctx.db, 'scenes', toScene, sceneId, ctx.adv.id) : undefined;
  if (!scene) return [];
  return sceneTokens(ctx.db, ctx.adv.id, scene).filter(
    (t) => t.id === c.tokenId || (c.characterId !== null && t.characterId === c.characterId),
  );
}

/** Ziel fürs Helfen: muss existieren, für Spieler sichtbar und direkt neben dem Helfer sein. */
function helpTarget(ctx: CombatCtx, c: Combatant, targetId: string | undefined): Token {
  if (!targetId) throw new ActionError('helpTarget');
  const advId = ctx.adv.id;
  const sceneId = ctx.adv.activeSceneId;
  const scene = sceneId ? getOne(ctx.db, 'scenes', toScene, sceneId, advId) : undefined;
  const t = getOne(ctx.db, 'tokens', toToken, targetId, advId);
  const notFound = () => new ActionError('notFound', { what: 'token' });
  if (!t || !scene || t.sceneId !== scene.id) throw notFound();
  const vis = visibilityContext(sceneId, scene, () => sceneTokens(ctx.db, advId, scene));
  if (!visibleEntity(ctx.conn.viewer, 'token', t, vis)) throw notFound();
  const mine = ownTokens(ctx, c);
  if (mine.some((x) => x.id === t.id)) throw new ActionError('helpTarget');
  // SL darf auch ohne Abstand (Figuren nicht auf der Karte, Hausregeln).
  if (ctx.conn.viewer.role !== 'gm' && !mine.some((x) => adjacent(x, t, scene.gridSize)))
    throw new ActionError('helpTooFar', { name: c.name });
  return t;
}

/** Spielerseite: Bogen oder Figur gehört einem Spieler. */
function playerSide(ctx: CombatCtx, c: Combatant, sheet: Character | undefined): boolean {
  if (sheet?.ownerPlayerId) return true;
  const t = c.tokenId ? getOne(ctx.db, 'tokens', toToken, c.tokenId, ctx.adv.id) : undefined;
  return !!t?.ownerPlayerId;
}

function stealthExpression(sheet: Character | undefined): string {
  if (!sheet) return DEFAULT_STEALTH;
  const field = getTemplate(sheet.templateId)
    .sections.flatMap((s) => s.fields)
    .find((f) => f.key === STEALTH_FIELD);
  return (
    (field && fieldRollExpression(field, sheet.values[STEALTH_FIELD], sheet.values)) ??
    DEFAULT_STEALTH
  );
}

const rng = (sides: number) => randomInt(1, sides + 1);

/** Standardaktion ausführen; liefert den neuen Kampfstand (Aufrufer speichert). */
export function standardAction(
  ctx: CombatCtx,
  combat: Combat,
  cur: Combatant,
  msg: StandardMessage,
): Combat {
  const isGm = ctx.conn.viewer.role === 'gm';
  const ectx: EconomyCtx = { db: ctx.db, advId: ctx.adv.id, combat, isGm };
  const sheet = combatantSheet(ectx, cur);
  const bonus = !!msg.bonus && CUNNING_ACTIONS.includes(msg.action);
  if (msg.bonus && !bonus) throw new ActionError('forbidden');
  if (bonus && !isGm && !hasCunningAction(sheet?.values))
    throw new ActionError('noCunningAction', { name: cur.name });
  const target = msg.action === 'help' ? helpTarget(ctx, cur, msg.targetId) : undefined;
  const spent = spendFor(ectx, cur, bonus ? 'bonus' : 'action', sheet) ?? combat;
  const counted = spent !== combat && !bonus && !cur.action;
  const effect: Partial<Combatant> =
    msg.action === 'disengage'
      ? { disengage: true }
      : msg.action === 'dodge'
        ? { dodge: true }
        : msg.action === 'ready'
          ? { ready: true }
          : target
            ? { help: target.id }
            : {};
  const next: Combat = {
    ...spent,
    combatants: spent.combatants.map((c) =>
      c.id === cur.id ? { ...c, ...effect, ...(counted ? { action: msg.action } : {}) } : c,
    ),
  };
  announce(ctx, cur, sheet, msg, target);
  if (msg.action === 'hide') hide(ctx, cur, sheet);
  return next;
}

/** Wirkung im Protokoll; geheim, wenn Teilnehmer oder Ziel geheim sind oder ein NSC bereithält bzw. sich versteckt. */
function announce(
  ctx: CombatCtx,
  cur: Combatant,
  sheet: Character | undefined,
  msg: StandardMessage,
  target: Token | undefined,
): void {
  const advId = ctx.adv.id;
  const secret =
    ctx.rooms.combatantSecret(advId, cur) ||
    (!!target && ctx.rooms.combatantSecret(advId, { hidden: false, tokenId: target.id })) ||
    ((msg.action === 'ready' || msg.action === 'hide') && !playerSide(ctx, cur, sheet));
  const params = {
    name: cur.name,
    target: target?.name ?? '',
    trigger: msg.trigger?.trim() || '…',
  };
  ctx.post(
    {
      kind: 'system',
      text: fill(LOG_TEXT[msg.action], params),
      i18n: { key: LOG_KEY[msg.action], params },
      roll: null,
      hidden: secret,
      characterName: null,
      target: null,
    },
    true,
  );
}

/** Heimlichkeitswurf (NSC verdeckt) und Zustand „versteckt“ an Figur bzw. Bogen. */
function hide(ctx: CombatCtx, cur: Combatant, sheet: Character | undefined): void {
  const roll = rollDice(stealthExpression(sheet), rng);
  const secret = ctx.rooms.combatantSecret(ctx.adv.id, cur) || !playerSide(ctx, cur, sheet);
  ctx.post({
    kind: 'roll',
    text: 'Verstecken (Heimlichkeit)',
    i18n: { key: 'hideRoll', params: {} },
    roll,
    hidden: secret,
    characterName: cur.name,
    target: null,
  });
  const cctx: ConditionCtx = {
    db: ctx.db,
    rooms: ctx.rooms,
    advId: ctx.adv.id,
    post: (m) => ctx.post(m),
  };
  if (sheet) setSheetCondition(cctx, sheet.id, 'hidden', true);
  else if (cur.tokenId) setTokenCondition(cctx, cur.tokenId, 'hidden', true);
}
