import {
  BUFFS,
  changePool,
  combatTurnKey,
  empowerDice,
  empowerRoll,
  knownMetamagic,
  metaCost,
  metaCount,
  metaProblem,
  poolLeft,
  rulesOf,
  SLOT_TURN_KEY,
  poolMax,
  spellByLabel,
  type AttackRange,
  type Character,
  type ClientMessage,
  type Combat,
  type Condition,
  type MobTag,
  type EmpowerOffer,
  type DamageType,
  type Rng,
  type RollResult,
  type Token,
} from '@vtt/shared';
import { partRng, type Hand } from './handDice';
import { ActionError } from './actions';
import { onTurn, playerSide } from './attack';
import { writeSheet } from './bardic';
import type { ConditionCtx } from './conditions';
import { editionOf, getOne, toCharacter, toToken } from './repo';
import { markSlotTurn } from './slotTurn';
import { buffTargets } from './save';
import type { Viewer } from './visibility';
import { owns } from './standIn';

/**
 * Metamagie (Regeln: shared/metamagic.ts): prüft Wahl, Zauber und Zauberpunkte, bevor gewirkt
 * wird, und ändert die Aktion entsprechend. Bezahlt wird erst, wenn der Zauber gewirkt ist.
 */

/** Zauber, die eine Metamagie tragen können. */
export type MetaMessage = Extract<
  ClientMessage,
  { type: 'dice.roll' | 'spell.cast' | 'spell.buff' | 'area.cast' }
>;

/** Was der Server beim Wirken zusätzlich beachtet; kommt nie vom Client. */
export interface CastExtras {
  /** Aktion und Kosten sind schon bezahlt (Schlaghagel, zweites Ziel des Zwillings). */
  free?: boolean;
  /** Gegenzauber findet keinen Ansatz. */
  subtle?: boolean;
  hampered?: string;
  spared?: string[];
  /** Verschonte nehmen auch keinen halben Schaden (2024). */
  unharmed?: boolean;
  durationFactor?: number;
  /** Erlaubt ein Ziel mehr als der Zauber sonst. */
  twinned?: boolean;
  /** Weitreichender Zauber: Heilung reicht weiter (Angriffe tragen ihre Reichweite selbst). */
  distant?: boolean;
  /** Heilung eines Wurfs, schon geprüft (heal.ts): Punkte je Figur, auch für verbündete. */
  healing?: ReadonlyMap<string, number>;
  /** Zustände, die diese Heilung nebenbei beendet (cure.ts). */
  ends?: readonly Condition[];
  /** Von selbst gebucht (booking.ts). */
  auto?: true;
  /** Augen vom Tisch für den ersten Wurf der Aktion (handDice.ts). */
  hand?: Hand;
  /** Teil eines Gruppenangriffs (mob.ts). */
  mob?: MobTag;
}

export interface MetaPlan {
  casts: { msg: MetaMessage; extras: CastExtras }[];
  pay: () => void;
}

const NAMES = {
  careful: 'Behutsamer Zauber',
  distant: 'Weitreichender Zauber',
  extended: 'Verlängerter Zauber',
  heightened: 'Gesteigerter Zauber',
  quickened: 'Beschleunigter Zauber',
  subtle: 'Subtiler Zauber',
  transmuted: 'Verwandelter Zauber',
  twinned: 'Zwillingszauber',
} as const;

type Store = Pick<ConditionCtx, 'db' | 'advId'>;

/** Bogen hinter einer Bogen- oder Figur-ID; Spieler nur eigene. */
export function ownSheet(ctx: Store & { viewer: Viewer }, as: string): Character {
  const id = getOne(ctx.db, 'tokens', toToken, as, ctx.advId)?.characterId ?? as;
  const c = getOne(ctx.db, 'characters', toCharacter, id, ctx.advId);
  if (!c || (ctx.viewer.role !== 'gm' && !owns(ctx.viewer, c.ownerPlayerId)))
    throw new ActionError('notFound', { what: 'character' });
  return c;
}

/** Genug im Vorrat? Wirft sonst mit Name und Stand. */
export function requirePool(
  c: Character,
  pool: Parameters<typeof poolLeft>[1],
  need: number,
  name: string,
): void {
  if (poolMax(c, pool) <= 0) throw new ActionError('featureMissing');
  const left = poolLeft(c, pool);
  if (left < need) throw new ActionError('poolEmpty', { name, left, need });
}

/** Verbündete unter den Zielen, die der Behutsame Zauber verschont. */
function sparedTargets(ctx: Store, c: Character, ids: readonly string[]): string[] {
  const party = c.ownerPlayerId !== null;
  const allied = (t: Token) => playerSide(ctx, t) === party || (party && t.stance === 'friend');
  const spared = ids
    .filter((id) => {
      const t = getOne(ctx.db, 'tokens', toToken, id, ctx.advId);
      return !!t && allied(t);
    })
    .slice(0, metaCount(c));
  if (!spared.length) throw new ActionError('metaSpare');
  return spared;
}

const doubled = (r: AttackRange): AttackRange => ({
  ...(r.melee !== undefined ? { melee: r.melee } : {}),
  ...(r.normal !== undefined ? { normal: r.normal * 2 } : {}),
  ...(r.long !== undefined ? { long: r.long * 2 } : {}),
  // Berührung reicht 9 m weit.
  ...(r.normal === undefined && r.melee !== undefined
    ? { normal: TOUCH_FAR, long: TOUCH_FAR }
    : {}),
});
const TOUCH_FAR = 9;

const targetsOf = (msg: MetaMessage): string[] =>
  msg.type === 'dice.roll'
    ? [...new Set((msg.attack ?? msg.heal)?.targetIds)]
    : msg.type === 'area.cast'
      ? []
      : [...new Set(msg.targetIds)];

function durationOf(msg: MetaMessage): number | undefined {
  if (msg.type === 'spell.buff') return BUFFS[msg.buff].rounds;
  if (msg.type === 'spell.cast') return msg.buff ? BUFFS[msg.buff].rounds : msg.rounds;
  return msg.type === 'area.cast' ? (msg.rounds ?? undefined) : undefined;
}

/** Verdoppelte Dauer in die Aktion einrechnen (Dauerwirkungen verlängert `durationFactor`). */
function extended(msg: MetaMessage): MetaMessage {
  return (msg.type === 'spell.cast' || msg.type === 'area.cast') && msg.rounds
    ? { ...msg, rounds: msg.rounds * 2 }
    : msg;
}

/** Schadensart des Zaubers, falls die Aktion eine nennt. */
function damageOf(msg: MetaMessage): { damageType?: DamageType } {
  const type =
    msg.type === 'dice.roll'
      ? msg.attack?.damageType
      : msg.type === 'area.cast'
        ? msg.effect?.damageType
        : msg.type === 'spell.buff'
          ? undefined
          : msg.damageType;
  return type ? { damageType: type } : {};
}

/** Verwandelter Zauber: dieselbe Aktion mit anderer Schadensart. */
function transmuted(msg: MetaMessage, damageType: DamageType): MetaMessage {
  if (msg.type === 'dice.roll')
    return msg.attack ? { ...msg, attack: { ...msg.attack, damageType } } : msg;
  if (msg.type === 'area.cast')
    return msg.effect ? { ...msg, effect: { ...msg.effect, damageType } } : msg;
  return msg.type === 'spell.buff' ? msg : { ...msg, damageType };
}

/** Zwilling mit Angriffswurf: je Ziel ein eigener Wurf, bezahlt wird nur der erste. */
function twins(msg: MetaMessage, ids: readonly string[]): MetaPlan['casts'] {
  if (msg.type !== 'dice.roll' || !msg.attack) return [{ msg, extras: { twinned: true } }];
  const { use: _u, concentration: _c, ...again } = msg;
  const at = (id: string) => ({ ...msg.attack!, targetIds: [id] });
  return [
    { msg: { ...msg, attack: at(ids[0]!) }, extras: {} },
    { msg: { ...again, attack: at(ids[1]!) }, extras: { free: true } },
  ];
}

export function planMeta(
  ctx: ConditionCtx & { viewer: Viewer; activeSceneId: string | null },
  { meta, metaType, ...plain }: MetaMessage & { meta: NonNullable<MetaMessage['meta']> },
): MetaPlan {
  const msg = plain as MetaMessage;
  if (!msg.as) throw new ActionError('metaSpell');
  const c = ownSheet(ctx, msg.as);
  if (c.form) throw new ActionError('formActive');
  const edition = editionOf(ctx);
  const rules = rulesOf(edition).metamagic;
  if (!knownMetamagic(edition, c).includes(meta)) throw new ActionError('metaUnknown');
  const spell = spellByLabel(c, msg.label);
  // „⚔“ ist nur der Schaden zu einem schon gewirkten Zauber.
  const loose = msg.label?.endsWith(' ⚔') || ('readied' in msg && msg.readied);
  if (!spell || loose) throw new ActionError('metaSpell');
  // Unsichtbare Ziele ablehnen, bevor eine andere Meldung etwas über sie verrät.
  const ids = buffTargets(ctx, targetsOf(msg));
  const rounds = durationOf(msg);
  const problem = metaProblem(edition, meta, spell, {
    targets: ids.length,
    save: msg.type === 'spell.cast',
    ...(rounds ? { rounds } : {}),
    ...('buff' in msg && msg.buff ? { buff: msg.buff } : {}),
    ...damageOf(msg),
    ...(metaType ? { into: metaType } : {}),
  });
  if (problem) throw new ActionError(problem);
  // Der Grad steht im Bogen; ein höherer Platz zählt mit seinem Grad.
  const cost = metaCost(edition, meta, Math.max(spell.level ?? 0, msg.use?.slot ?? 0));
  requirePool(c, 'sorcery', cost, 'Zauberpunkte');
  // 2024: Beschleunigt verträgt sich nicht mit einem Zauber ab Grad 1 im selben Zug, auch als Zaubertrick.
  const turnNote =
    meta === 'quickened' && rules.quickenedAlone && !msg.use?.slot
      ? markSlotTurn(ctx, c, {})[SLOT_TURN_KEY]
      : undefined;

  const one = (next: MetaMessage, extras: CastExtras = {}) => [{ msg: next, extras }];
  const casts = (): MetaPlan['casts'] => {
    switch (meta) {
      case 'quickened':
        return one({ ...msg, cost: 'bonus' });
      case 'subtle':
        return one(msg, { subtle: true });
      case 'heightened':
        return one(msg, { hampered: ids[0]! });
      case 'careful':
        return one(msg, {
          spared: sparedTargets(ctx, c, ids),
          ...(rules.carefulUnharmed ? { unharmed: true } : {}),
        });
      case 'extended':
        return one(extended(msg), { durationFactor: 2 });
      case 'transmuted':
        // Beides hat `metaProblem` schon geprüft.
        return one(metaType ? transmuted(msg, metaType) : msg);
      case 'twinned':
        // 2024 wirkt der Zauber einmal, einen Grad höher und damit auf ein Ziel mehr.
        return rules.twin === 'upcast' ? one(msg, { twinned: true }) : twins(msg, ids);
      case 'distant':
        return one(
          msg.type === 'dice.roll' && msg.attack?.range
            ? { ...msg, attack: { ...msg.attack, range: doubled(msg.attack.range) } }
            : msg,
          { distant: true },
        );
    }
  };
  return {
    casts: casts(),
    pay: () => {
      // Frisch lesen: Das Wirken hat schon den Zauberplatz abgebucht.
      const now = getOne(ctx.db, 'characters', toCharacter, c.id, ctx.advId);
      if (!now) return;
      writeSheet(ctx, now, {
        items: changePool(now, 'sorcery', -cost),
        ...(turnNote ? { values: { ...now.values, [SLOT_TURN_KEY]: turnNote } } : {}),
      });
      ctx.post({
        kind: 'system',
        text: `${c.name}: ${NAMES[meta]} (${cost} Zauberpunkte).`,
        i18n: { key: `logMeta_${meta}`, params: { name: c.name, n: cost } },
        roll: null,
        hidden: Boolean(msg.hidden) || c.ownerPlayerId === null,
        about: c.id,
        who: { name: c.id },
        characterName: null,
        target: null,
      });
    },
  };
}

/** Angebot „Verstärkter Zauber“ für einen Zauber mit Rettungswurf; null = nicht möglich. */
export function empowerOffer(
  ctx: Store,
  as: string | null | undefined,
  label: string,
  combat: Combat,
): EmpowerOffer | null {
  if (!as) return null;
  const id = getOne(ctx.db, 'tokens', toToken, as, ctx.advId)?.characterId ?? as;
  const c = getOne(ctx.db, 'characters', toCharacter, id, ctx.advId);
  if (!c || !spellByLabel(c, label) || !knownMetamagic(editionOf(ctx), c).includes('empowered'))
    return null;
  return {
    as: c.id,
    owner: c.ownerPlayerId,
    ...(combat.active ? { round: combat.round, turn: combatTurnKey(combat) } : {}),
    ...(onTurn(ctx, combat, c.id) ? { ownTurn: true } : {}),
  };
}

/** Niedrige Schadenswürfel neu werfen und bezahlen. */
export function empower(
  ctx: ConditionCtx & { rng: Rng; hand?: Hand | undefined },
  c: Character,
  roll: RollResult,
  hidden: boolean,
): RollResult {
  const edition = editionOf(ctx);
  if (!knownMetamagic(edition, c).includes('empowered')) throw new ActionError('metaUnknown');
  const cost = metaCost(edition, 'empowered', 0);
  requirePool(c, 'sorcery', cost, 'Zauberpunkte');
  const count = metaCount(c);
  const dice = empowerDice(roll, count);
  if (!dice) throw new ActionError('metaDamage');
  // Echte Würfel: gefragt wird vor dem Bezahlen und nur nach den Würfeln, die neu fallen.
  const own = ctx.hand?.take([{ part: 'roll', expression: dice }], c.name) ?? null;
  const next = empowerRoll(roll, count, partRng(own, 0, ctx.rng), !!own);
  if (!next) throw new ActionError('metaDamage');
  writeSheet(ctx, c, { items: changePool(c, 'sorcery', -cost) });
  const params = { name: c.name, n: next.dice, before: roll.total, after: next.roll.total };
  ctx.post({
    kind: 'system',
    text: `${c.name}: Verstärkter Zauber, ${next.dice} Würfel neu, Schaden ${roll.total} → ${next.roll.total}.`,
    i18n: { key: 'logMeta_empowered', params },
    roll: null,
    hidden: hidden || c.ownerPlayerId === null,
    about: c.id,
    who: { name: c.id },
    characterName: null,
    target: null,
  });
  return next.roll;
}
