import { randomInt } from 'node:crypto';
import {
  armorStealthDisadvantage,
  exhaustedExpression,
  exhaustionLevel,
  CUNNING_ACTIONS,
  adjacent,
  characterQuickRolls,
  combatantOfToken,
  bestView,
  clearReady,
  DIM_PASSIVE_PENALTY,
  hideOutcome,
  percentSystem,
  passivePerception,
  type Readied,
  type Scene,
  fieldRollExpression,
  getTemplate,
  hasCunningAction,
  type RollResult,
  type Character,
  type ClientMessage,
  type Combat,
  type Combatant,
  type Token,
  ragedExpression,
  raging,
  spellByLabel,
} from '@vtt/shared';
import { throwDice } from './handDice';
import { getOne, toCharacter, toScene, toToken } from './repo';
import { ActionError } from './actions';
import { linkedTokens } from './hplink';
import { combatantSheet, speakerCombatant, spendFor, type EconomyCtx } from './economy';
import { spendForRoll } from './uses';
import { endReadied, startConcentration } from './concentration';
import { setSheetCondition, setTokenCondition, type ConditionCtx } from './conditions';
import { visibilityContext, sceneTokens, visibleEntity } from './visibility';
import type { CombatCtx } from './combat';
import { traitEdge } from './traits';

/**
 * Standardaktionen (D&D 5e) der Figur am Zug: verbrauchen die Aktion (Rückzug/Verstecken mit
 * Raffinierter Aktion auch die Bonusaktion), setzen die Wirkung im Kampfstand und melden sie
 * im Protokoll. Verstecken würfelt Heimlichkeit gegen die passive Wahrnehmung sichtbarer Feinde
 * und setzt bei Erfolg den Zustand „versteckt“. Bereithalten merkt sich einen Angriff/Zauber,
 * der später per Reaktion ausgelöst wird (Zauber: Platz sofort, Konzentration bis zum Auslösen).
 */

type StandardMessage = Extract<ClientMessage, { type: 'combat.standard' }>;

const STEALTH_FIELD = 'stealth';
const DEFAULT_STEALTH = 'd20';

const LOG_TEXT = {
  disengage: '{name} zieht sich zurück: keine Gelegenheitsangriffe bis Zugende.',
  dodge: '{name} weicht aus: Angriffe gegen {name} mit Nachteil.',
  help: '{name} hilft gegen {target}: nächster Angriff eines Verbündeten mit Vorteil.',
  hide: '{name} versucht sich zu verstecken.',
  ready: '{name} hält eine Aktion bereit: {trigger}',
  aim: '{name} zielt sorgfältig.',
} as const;
const READY_WHAT = '{name} hält bereit: {what} – Auslöser: {trigger}';

const LOG_KEY = {
  disengage: 'logDisengage',
  dodge: 'logDodge',
  help: 'logHelp',
  hide: 'logHide',
  ready: 'logReady',
  aim: 'logAim',
} as const;

const fill = (text: string, params: Record<string, string>): string =>
  text.replace(/\{(\w+)\}/g, (_m, k: string) => params[k] ?? '');

/** Figuren des Teilnehmers (direkt oder über den Bogen) auf der aktiven Szene. */
export function ownTokens(ctx: CombatCtx, c: Combatant): Token[] {
  const sceneId = ctx.adv.activeSceneId;
  const scene = sceneId ? getOne(ctx.db, 'scenes', toScene, sceneId, ctx.adv.id) : undefined;
  if (!scene) return [];
  return sceneTokens(ctx.db, ctx.adv.id, scene).filter(
    (t) => t.id === c.tokenId || (c.characterId !== null && t.characterId === c.characterId),
  );
}

/**
 * Kontext auf der Szene der handelnden Figur (Gruppe aufgeteilt). Spieler handeln immer auf ihrer
 * eigenen Szene. SL: Hat der Teilnehmer Figuren auf mehreren Szenen, zählt die des Ziels, dann die
 * des Besitzers, dann die der eingetragenen Figur. Ohne Figur auf der Karte: Szene des Ziels.
 */
export function onActorScene(ctx: CombatCtx, c: Combatant, targetId?: string): CombatCtx {
  if (ctx.conn.viewer.role !== 'gm') return ctx;
  const { db, adv, rooms } = ctx;
  const token = (id: string) => getOne(db, 'tokens', toToken, id, adv.id);
  const own = c.tokenId ? token(c.tokenId) : undefined;
  const sheetId = c.characterId;
  const sheet = sheetId ? getOne(db, 'characters', toCharacter, sheetId, adv.id) : undefined;
  const linked = sheetId ? linkedTokens(db, adv.id, sheetId) : [];
  const scenes = [...(own ? [own] : []), ...linked].map((t) => t.sceneId);
  const near = targetId ? token(targetId)?.sceneId : undefined;
  const owner = sheet?.ownerPlayerId;
  const home = owner ? rooms.sceneOfPlayer(adv.id, owner) : null;
  const sceneId = scenes.length
    ? [near, home, own?.sceneId, adv.activeSceneId].find((s) => !!s && scenes.includes(s))
    : near;
  return { ...ctx, adv: { ...adv, activeSceneId: sceneId ?? scenes[0] ?? adv.activeSceneId } };
}

/** Handelnde Figur fürs Protokoll: die auf der Szene der Handlung, sonst der Eintrag selbst. */
export function actorId(ctx: CombatCtx, c: Combatant): string | null {
  const mine = ownTokens(ctx, c);
  return (mine.find((t) => t.id === c.tokenId) ?? mine[0])?.id ?? c.tokenId ?? c.characterId;
}

/** Geheim, wenn der Eintrag oder die handelnde Figur (nicht ihr Zwilling anderswo) verdeckt ist. */
export function actorSecret(ctx: CombatCtx, c: Combatant): boolean {
  const self = ownTokens(ctx, c).length ? actorId(ctx, c) : c.tokenId;
  return ctx.rooms.combatantSecret(ctx.adv.id, { hidden: c.hidden, tokenId: self });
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
export function playerSide(ctx: CombatCtx, c: Combatant, sheet: Character | undefined): boolean {
  if (sheet?.ownerPlayerId) return true;
  const t = c.tokenId ? getOne(ctx.db, 'tokens', toToken, c.tokenId, ctx.adv.id) : undefined;
  return !!t?.ownerPlayerId;
}

/** Würfelausdruck einer Fertigkeit des Bogens (z. B. Heimlichkeit); ohne Bogen/Feld W20. */
export function skillExpression(sheet: Character | undefined, key: string): string {
  if (!sheet) return DEFAULT_STEALTH;
  const field = getTemplate(sheet.templateId)
    .sections.flatMap((s) => s.fields)
    .find((f) => f.key === key);
  const expression =
    (field && fieldRollExpression(field, sheet.values[key], sheet.values)) ?? DEFAULT_STEALTH;
  return ragedExpression(expression, sheet.values, key);
}

const rng = (sides: number) => randomInt(1, sides + 1);

/** Standardaktion ausführen; liefert den neuen Kampfstand (Aufrufer speichert). */
export function standardAction(
  base: CombatCtx,
  combat: Combat,
  cur: Combatant,
  msg: StandardMessage,
): Combat {
  const ctx = onActorScene(base, cur, msg.action === 'help' ? msg.targetId : undefined);
  const isGm = ctx.conn.viewer.role === 'gm';
  const ectx: EconomyCtx = { db: ctx.db, advId: ctx.adv.id, combat, isGm };
  const sheet = combatantSheet(ectx, cur);
  const bonus = !!msg.bonus && CUNNING_ACTIONS.includes(msg.action);
  if (msg.bonus && !bonus) throw new ActionError('forbidden');
  if (bonus && !isGm && !hasCunningAction(sheet?.values))
    throw new ActionError('noCunningAction', { name: cur.name });
  if (msg.action === 'aim' && !percentSystem(sheet?.templateId ?? ''))
    throw new ActionError('forbidden');
  const target = msg.action === 'help' ? helpTarget(ctx, cur, msg.targetId) : undefined;
  const spent = spendFor(ectx, cur, bonus ? 'bonus' : 'action', sheet) ?? combat;
  const counted = spent !== combat && !bonus && !cur.action;
  // Neues Bereithalten ersetzt einen noch gehaltenen Zauber (der verfällt).
  if (msg.action === 'ready' && cur.readied?.spell)
    endReadied(conditionCtx(ctx), sheet?.id ?? cur.tokenId, 'lapsed');
  const readied = msg.action === 'ready' ? readyUp(ctx, cur, sheet, msg) : undefined;
  // Nach den Augen fragen, bevor die Aktion im Protokoll steht.
  const stealth = msg.action === 'hide' ? stealthRoll(ctx, cur, sheet) : null;
  const effect: Partial<Combatant> =
    msg.action === 'disengage'
      ? { disengage: true }
      : msg.action === 'dodge'
        ? { dodge: true }
        : msg.action === 'aim'
          ? { aim: 'set' }
          : readied
            ? { ready: true, readied }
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
  if (stealth) hide(ctx, combat, cur, sheet, stealth);
  if (readied?.spell && msg.readied)
    startConcentration(
      conditionCtx(ctx),
      sheet?.id ?? cur.tokenId,
      msg.readied.label,
      `ready-${cur.id}`,
      actorSecret(ctx, cur) || !!readied.secret,
      true,
    );
  return next;
}

export function conditionCtx(ctx: CombatCtx): ConditionCtx {
  return { db: ctx.db, rooms: ctx.rooms, advId: ctx.adv.id, post: (m) => ctx.post(m) };
}

/**
 * Bereithalten vorbereiten: Schnellwurf muss im Bogen stehen; ein Zauber verbraucht seinen
 * Platz sofort (RAW) und hält ihn per Konzentration bis zum Auslösen.
 */
function readyUp(
  ctx: CombatCtx,
  cur: Combatant,
  sheet: Character | undefined,
  msg: StandardMessage,
): Readied {
  const secret = !playerSide(ctx, cur, sheet);
  const r = msg.readied;
  if (!r) return { ...(secret ? { secret } : {}) };
  const q = sheet && characterQuickRolls(sheet, ctx.adv.edition).find((x) => x.label === r.label);
  if (!sheet || !q) throw new ActionError('notFound', { what: 'character' });
  // Schriftrolle zu hohen Grades: erst entziffern.
  if (q.scroll) throw new ActionError('scrollCheck');
  // Verbrauch und Konzentration aus dem Schnellwurf (nicht vom Client); Grad nur nach oben wählbar.
  const min = q.use?.slot;
  const use = q.use && { ...q.use, ...(min ? { slot: Math.max(min, r.use?.slot ?? min) } : {}) };
  if (raging(sheet) && (use?.slot || use?.spell || spellByLabel(sheet, r.label)))
    throw new ActionError('rageSpell', { name: sheet.name });
  const spell = !!use?.slot;
  if (spell)
    spendForRoll(
      {
        db: ctx.db,
        advId: ctx.adv.id,
        viewer: ctx.conn.viewer,
        broadcastCharacter: (id) => {
          const c = getOne(ctx.db, 'characters', toCharacter, id, ctx.adv.id);
          if (c) ctx.rooms.broadcastEntity(ctx.adv.id, 'character', c);
        },
      },
      sheet.id,
      use,
    );
  return {
    label: r.label,
    ...(spell ? { spell, slot: use!.slot } : {}),
    ...(spell && q.concentration ? { concentration: true } : {}),
    ...(secret ? { secret } : {}),
  };
}

/**
 * Bereitgehaltene Aktion auslösen: Sprecher muss sie bereithalten; kostet die Reaktion und
 * beendet das Bereithalten. Liefert den neuen Kampfstand (erst nach dem Wurf speichern).
 */
export function planRelease(
  ctx: EconomyCtx,
  as: string | null | undefined,
): { combat: Combat; readied: Readied } {
  const c = as && ctx.combat.active ? speakerCombatant(ctx, as) : undefined;
  if (!c?.readied?.label) throw new ActionError('notReadied');
  const spent = spendFor(ctx, c, 'reaction') ?? ctx.combat;
  return {
    combat: {
      ...spent,
      combatants: spent.combatants.map((x) => (x.id === c.id ? clearReady(x) : x)),
    },
    readied: c.readied,
  };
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
    actorSecret(ctx, cur) ||
    (!!target && ctx.rooms.combatantSecret(advId, { hidden: false, tokenId: target.id })) ||
    ((msg.action === 'ready' || msg.action === 'hide') && !playerSide(ctx, cur, sheet));
  const what = msg.action === 'ready' ? (msg.readied?.label ?? '') : '';
  const params = {
    name: cur.name,
    target: target?.name ?? '',
    trigger: msg.trigger?.trim() || '…',
    ...(what ? { what } : {}),
  };
  ctx.post(
    {
      kind: 'system',
      text: fill(what ? READY_WHAT : LOG_TEXT[msg.action], params),
      i18n: { key: what ? 'logReadyWhat' : LOG_KEY[msg.action], params },
      roll: null,
      hidden: secret,
      about: actorId(ctx, cur),
      who: { name: cur, target: target?.id },
      characterName: null,
      target: null,
    },
    true,
  );
}

/** Kann die Figur kein Versteck bemerken (bewusstlos, gelähmt …)? */
const UNAWARE = ['unconscious', 'paralyzed', 'petrified', 'stunned', 'incapacitated'];

/** Gehört die Figur zur Spielerseite (Figur oder Bogen eines Spielers)? */
function tokenPlayerSide(ctx: CombatCtx, t: Token): boolean {
  if (t.ownerPlayerId) return true;
  const c = t.characterId
    ? getOne(ctx.db, 'characters', toCharacter, t.characterId, ctx.adv.id)
    : undefined;
  return !!c?.ownerPlayerId;
}

interface Watcher {
  name: string;
  passive: number;
  /** Sieht den Versteckenden klar (hell, offen): dann ist Verstecken unmöglich. */
  clear: boolean;
}

/**
 * Feinde, die den Versteckenden wahrnehmen könnten: Kampfteilnehmer der anderen Seite auf der
 * aktiven Szene, nicht verdeckt, wach, mit Sicht (Wände, Licht, Dunkelsicht). Dämmrig gesehen:
 * passive Wahrnehmung −5. Ohne eigene Figur: keine.
 */
function watchers(ctx: CombatCtx, combat: Combat, cur: Combatant, side: boolean): Watcher[] {
  const sceneId = ctx.adv.activeSceneId;
  const scene: Scene | null | undefined = sceneId
    ? getOne(ctx.db, 'scenes', toScene, sceneId, ctx.adv.id)
    : null;
  const mine = ownTokens(ctx, cur);
  if (!scene || !mine.length) return [];
  const all = sceneTokens(ctx.db, ctx.adv.id, scene);
  const ids = new Set(mine.map((t) => t.id));
  return all
    .filter(
      (t) =>
        !ids.has(t.id) &&
        !!combatantOfToken(combat, t) &&
        !t.hidden &&
        (t.hp === null || t.hp > 0) &&
        !t.conditions.some((c) => UNAWARE.includes(c)) &&
        tokenPlayerSide(ctx, t) !== side,
    )
    .flatMap((t) => {
      const view = bestView(scene, all, [t], mine);
      if (view === 'none') return [];
      const c = t.characterId
        ? getOne(ctx.db, 'characters', toCharacter, t.characterId, ctx.adv.id)
        : undefined;
      const base = passivePerception(c ?? null);
      const passive = view === 'obscured' ? base - DIM_PASSIVE_PENALTY : base;
      return [{ name: t.name, passive, clear: view === 'clear' }];
    });
}

/** Nur für die SL: wer klar sieht bzw. welche passiven Werte zählten. */
function postHideDetail(ctx: CombatCtx, seen: readonly Watcher[]): void {
  const secretLog = (text: string, key: string, list: string) =>
    ctx.post(
      {
        kind: 'system',
        text,
        i18n: { key, params: { list } },
        roll: null,
        hidden: true,
        characterName: null,
        target: null,
      },
      true,
    );
  const clear = seen.filter((w) => w.clear).map((w) => w.name);
  if (clear.length) {
    const list = clear.join(', ');
    secretLog(`Klar gesehen von: ${list}`, 'logHideClear', list);
    return;
  }
  if (!seen.length) return;
  const list = seen.map((w) => `${w.name} ${w.passive}`).join(', ');
  secretLog(`Passive Wahrnehmung: ${list}`, 'logHideDetail', list);
}

const stealthRoll = (ctx: CombatCtx, cur: Combatant, sheet: Character | undefined): RollResult => {
  const edge = traitEdge({ db: ctx.db, advId: ctx.adv.id }, cur.tokenId ?? cur.characterId, {
    kind: 'check',
    field: STEALTH_FIELD,
  });
  const expression = exhaustedExpression(
    ctx.adv.edition,
    skillExpression(sheet, STEALTH_FIELD),
    exhaustionLevel(sheet?.values),
    'check',
    armorStealthDisadvantage(sheet),
  );
  return edge.note(throwDice(ctx.hand, edge.apply(expression), rng, cur.name));
};

/**
 * Heimlichkeitswurf gegen die passive Wahrnehmung sehender Feinde (2024: gegen festen SG). Sieht ein Feind klar (helles
 * Licht, keine Deckung), misslingt es immer. Erfolg: Zustand „versteckt“. Spieler sehen nur Wurf
 * und Ergebnis, Werte und Sicht der Feinde nur die SL.
 */
function hide(
  ctx: CombatCtx,
  combat: Combat,
  cur: Combatant,
  sheet: Character | undefined,
  roll: RollResult,
): void {
  const side = playerSide(ctx, cur, sheet);
  const secret = actorSecret(ctx, cur) || !side;
  ctx.post({
    kind: 'roll',
    text: 'Verstecken (Heimlichkeit)',
    i18n: { key: 'hideRoll', params: {} },
    roll,
    hidden: secret,
    about: actorId(ctx, cur),
    characterName: cur.name,
    who: { speaker: cur },
    target: null,
  });
  const seen = watchers(ctx, combat, cur, side);
  const ok =
    !seen.some((w) => w.clear) &&
    hideOutcome(
      ctx.adv.edition,
      roll.total,
      seen.map((w) => w.passive),
    );
  const params = { name: cur.name, total: roll.total };
  ctx.post({
    kind: 'system',
    text: ok ? `${cur.name} ist versteckt.` : `${cur.name} wird bemerkt.`,
    i18n: { key: ok ? 'logHideOk' : 'logHideSeen', params },
    roll: null,
    hidden: secret,
    about: actorId(ctx, cur),
    who: { name: cur },
    characterName: null,
    target: null,
  });
  postHideDetail(ctx, seen);
  if (!ok) return;
  const cctx = conditionCtx(ctx);
  if (sheet) setSheetCondition(cctx, sheet.id, 'hidden', true);
  else if (cur.tokenId) setTokenCondition(cctx, cur.tokenId, 'hidden', true);
}
