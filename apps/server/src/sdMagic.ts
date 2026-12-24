import {
  CAST_BONUS_KEY,
  MAGE_ARMOR_KEY,
  computeAc,
  critExpression,
  findSdSpell,
  isHealing,
  isSdScroll,
  sdScrollEntry,
  spellBaseName,
  spendScroll,
  lightForSpell,
  mageArmorSpell,
  markSpell,
  resolveSpellCheck,
  rollDice,
  withFixedHeal,
  sdCastExpression,
  sdSpellDc,
  type Advantage,
  type Character,
  type CheckOutcome,
  type CheckResult,
  type ClientMessage,
  type HealResult,
  type Message,
  type Rng,
  type RollResult,
  type SheetItem,
  type SpellCheck,
} from '@vtt/shared';
import { throwDice, type Hand } from './handDice';
import { withEffects } from './effects';
import { ActionError, type NewMessage } from './actions';
import { startConcentration } from './concentration';
import { planHeal } from './heal';
import type { ConditionCtx } from './conditions';
import { linkedTokens } from './hplink';
import { getOne, toCharacter, toToken } from './repo';
import { buffTargets } from './save';
import { planLight } from './torches';
import type { Viewer } from './visibility';

/**
 * Shadowdark-Zauberprobe: Der Server würfelt gegen SG 10 + Stufe, sperrt misslungene Zauber und
 * würfelt bei Erfolg gleich die Wirkung. „Licht“, „Arkane Haut“ und Konzentration wirken von selbst.
 */

export interface CastCtx extends Omit<ConditionCtx, 'post'> {
  viewer: Viewer;
  activeSceneId: string | null;
  paused: boolean;
  rng: Rng;
  hand?: Hand | undefined;
  post: (m: NewMessage) => Message;
  /** Darf der Betrachter für diesen Bogen/diese Figur sprechen? Name fürs Protokoll. */
  speaker: (as: string) => string | null;
  /** Aktion im Kampf prüfen; liefert das Abbuchen nach dem Wurf. */
  planAction: (as: string) => () => void;
  /** Misslungene Probe für die Glücksmarke merken. */
  noteFailure: (m: Message, characterId: string, note: CastNote) => void;
}

/** Was ein Wiederwurf der Zauberprobe braucht (nur Server, siehe reroll.ts). */
export interface CastNote {
  item: string;
  /** Aus einer Schriftrolle, die schon zerfallen ist. */
  scroll?: true;
  as: string;
  targetId?: string;
  /** Heilender Zauber: wen er bei Erfolg heilt. */
  heal?: HealResult;
  /** Verdeckt gezaubert: auch die Wirkung nach dem Wiederwurf bleibt verdeckt. */
  hidden?: true;
}

type CheckMessage = Extract<ClientMessage, { type: 'spell.check' }>;

export function sheetOf(ctx: Pick<CastCtx, 'db' | 'advId'>, as: string): Character {
  const id = getOne(ctx.db, 'tokens', toToken, as, ctx.advId)?.characterId ?? as;
  const c = getOne(ctx.db, 'characters', toCharacter, id, ctx.advId);
  if (!c) throw new ActionError('notFound', { what: 'character' });
  return c;
}

/** Leuchtende Figur: gewählte, sonst die eigene auf der laufenden Szene. */
function planShine(ctx: CastCtx, c: Character, it: SheetItem, note: CastNote): () => void {
  const light = lightForSpell(it.name, c.templateId);
  if (!light) return () => undefined;
  const own = linkedTokens(ctx.db, ctx.advId, c.id).find((t) => t.sceneId === ctx.activeSceneId);
  const target = note.targetId ?? own?.id;
  if (!target) return () => undefined;
  // Gewähltes Ziel: Spieler nur, was sie sehen (sonst gilt es als nicht vorhanden).
  if (note.targetId) buffTargets(ctx, [target]);
  // Neues Licht öffnet neue Sicht, das ruht wie beim Anzünden einer Fackel.
  if (ctx.paused && ctx.viewer.role !== 'gm') throw new ActionError('gamePaused');
  return planLight(ctx, light, note.as, target);
}

interface Settled {
  outcome: CheckOutcome;
  spell: SpellCheck;
  /** Wirkung auslösen; erst nach der Probe im Protokoll. */
  apply: (messageId: string) => void;
}

/** Eine Rolle zerfällt, sperrt aber nichts am Bogen; auch Buße verlangt sie nicht. */
function scrollResult({ lost: _lost, ...result }: SpellCheck): SpellCheck {
  return { ...result, scroll: true };
}

const isArcaneSkin = (c: Character, it: SheetItem): boolean =>
  mageArmorSpell({ ...c, items: [{ ...it, name: spellBaseName(it.name) }] }) !== null;

/** Wurf auswerten und den Zauber am Bogen sperren bzw. freigeben. */
function settle(
  ctx: CastCtx,
  c: Character,
  it: SheetItem,
  note: CastNote,
  roll: RollResult,
  hidden: boolean,
): Settled {
  const shine = planShine(ctx, c, it, note);
  const { ok, result: judged } = resolveSpellCheck(
    c,
    { name: it.name, tier: it.level! },
    roll,
    ctx.rng,
  );
  const result = note.scroll ? scrollResult(judged) : judged;
  const items = note.scroll
    ? c.items
    : c.items.map((x) => (x === it ? markSpell(x, result.lost) : x));
  const skin = ok && isArcaneSkin(c, it);
  const marked = skin ? { ...c.values, [MAGE_ARMOR_KEY]: true } : c.values;
  const auto = skin && marked['acAuto'] !== false;
  const values = auto
    ? { ...marked, acAuto: true, ac: computeAc({ ...c, values: marked }).ac }
    : marked;
  ctx.db
    .prepare('UPDATE characters SET items = ?, data = ? WHERE id = ?')
    .run(JSON.stringify(items), JSON.stringify(values), c.id);
  ctx.rooms.broadcastEntity(ctx.advId, 'character', { ...c, items, values });
  const apply = (messageId: string) => {
    if (!ok) return;
    if (it.concentration) startConcentration(ctx, note.as, it.name, messageId, hidden);
    shine();
    postEffect(ctx, it, note, !!result.crit, hidden);
  };
  return { outcome: ok ? 'success' : 'fail', spell: result, apply };
}

/** Schaden bzw. Heilung des Zaubers; natürliche 20 verdoppelt die Würfel. */
export function postEffect(
  ctx: Pick<CastCtx, 'post' | 'rng' | 'speaker' | 'activeSceneId'>,
  entry: SheetItem,
  { as, heal }: { as: string; heal?: HealResult },
  crit: boolean,
  hidden: boolean,
): void {
  const it = withFixedHeal(entry);
  if (!it.roll) return;
  ctx.post({
    kind: 'roll',
    text: it.name,
    roll: rollDice(crit ? critExpression(it.roll) : it.roll, ctx.rng),
    hidden,
    characterName: ctx.speaker(as),
    who: { speaker: as },
    target: null,
    ...(heal ? { heal } : {}),
    sceneId: ctx.activeSceneId,
    about: heal ? heal.targets.map((x) => x.tokenId) : as,
  });
}

/** Ziele eines heilenden Zaubers prüfen, bevor gewürfelt wird. */
export function healNote(
  ctx: Omit<CastCtx, 'noteFailure'>,
  msg: CheckMessage,
  it: SheetItem,
): { heal?: HealResult } {
  const heal = msg.heal && isHealing(it) ? planHeal(ctx, msg.as, it.name, msg.heal) : null;
  return heal ? { heal } : {};
}

export function castSpellCheck(ctx: CastCtx, msg: CheckMessage): void {
  const characterName = ctx.speaker(msg.as);
  const c = sheetOf(ctx, msg.as);
  const own = findSdSpell(c, msg.item);
  const scroll = own
    ? null
    : c.items.find((x) => x.name === msg.item && x.qty > 0 && isSdScroll(c, x));
  const it = own ?? (scroll && sdScrollEntry(scroll));
  if (!it) throw new ActionError('notFound', { what: 'spell' });
  if (it.lost) throw new ActionError('spellLost', { name: it.name });
  const payAction = ctx.planAction(msg.as);
  const note: CastNote = {
    item: msg.item,
    ...(scroll ? { scroll: true } : {}),
    as: msg.as,
    ...(msg.targetId ? { targetId: msg.targetId } : {}),
    ...healNote(ctx, msg, it),
    ...(msg.hidden ? { hidden: true } : {}),
  };
  const mode: Advantage = msg.advantage ?? 'normal';
  const roll = throwDice(
    ctx.hand,
    withEffects(ctx, msg.as, 'check', sdCastExpression(c, mode)),
    ctx.rng,
  );
  const hidden = Boolean(msg.hidden);
  // Die Rolle zerfällt so oder so.
  const reader = scroll
    ? { ...c, items: c.items.map((x) => (x === scroll ? spendScroll(x) : x)) }
    : c;
  const { outcome, spell, apply } = settle(ctx, reader, it, note, roll, hidden);
  const check: CheckResult = {
    templateId: c.templateId,
    field: CAST_BONUS_KEY,
    spell,
    dc: sdSpellDc(spell.tier),
    // Bogen und Name eines NSC bleiben bei der SL; wer zaubert, steht schon in der Kopfzeile.
    targets: [
      {
        characterId: c.ownerPlayerId ? c.id : '',
        name: c.ownerPlayerId ? c.name : '',
        outcome,
        roll,
      },
    ],
  };
  const sent = ctx.post({
    kind: 'chat',
    text: `Zauberprobe: ${it.name}`,
    roll: null,
    hidden,
    characterName,
    who: { speaker: msg.as },
    target: null,
    check,
    sceneId: ctx.activeSceneId,
    about: msg.as,
  });
  payAction();
  if (outcome === 'fail') ctx.noteFailure(sent, c.id, note);
  apply(sent.id);
}

/** Glücksmarke auf eine misslungene Zauberprobe: neu bewerten, Zauber freigeben oder sperren. */
export function recast(
  ctx: CastCtx,
  characterId: string,
  note: CastNote,
  roll: RollResult,
): Settled {
  const c = getOne(ctx.db, 'characters', toCharacter, characterId, ctx.advId);
  const it = note.scroll
    ? c?.items.filter((x) => x.name === note.item && isSdScroll(c, x)).map(sdScrollEntry)[0]
    : c?.items.find((x) => x.name === note.item && x.lost && (x.level ?? 0) >= 1);
  // Seither gerastet, von Hand freigegeben oder gelöscht: nichts mehr zu retten.
  if (!c || !it) throw new ActionError('rerollGone');
  return settle(ctx, c, it, note, roll, note.hidden === true);
}
