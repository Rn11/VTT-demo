import {
  handAsks,
  handRng,
  hasRight,
  byHand,
  isHandMessage,
  readHand,
  rollDice,
  type ClientMessage,
  type Combat,
  type HandMessage,
  type HandPart,
  type Rng,
  type RollResult,
  type ServerMessage,
} from '@vtt/shared';
import { ActionError } from './actions';
import type { Db } from './db';
import { getAdventure, getOne, toPlayer } from './repo';
import type { Viewer } from './visibility';

/**
 * Echte Würfel (Recht `ownDice`): Der eigene Wurf eines Spielers fragt erst nach den Augen.
 * Ablauf: Nachricht ohne `hand` → alle Prüfungen laufen, an der Würfelstelle bricht `HandAsk` ab,
 * bevor etwas gebucht ist → der Client schickt dieselbe Nachricht mit den Augen noch einmal. Der
 * Server merkt sich nichts. Alle Würfel, die der Werfende kennt, werden auf einmal gefragt (auch der
 * Schaden): Eine Nachfrage erst nach dem Treffer verriete die RK, ohne dass der Wurf schon gilt.
 */

type DiceAsk = Extract<ServerMessage, { type: 'dice.ask' }>;

/** Kein Fehler: Der Wurf wartet auf die Augen vom Tisch. */
export class HandAsk extends Error {
  constructor(readonly ask: DiceAsk) {
    super('dice.ask');
  }
}

/** Augen eines Wurfs. Gilt für die erste Würfelstelle der Aktion, Folgewürfe wirft der Server. */
export class Hand {
  private open = true;

  constructor(private readonly msg: HandMessage) {}

  /** Eingetragene Augen; null = Server würfelt. Wirft `HandAsk`, wenn sie noch fehlen. */
  take(parts: readonly HandPart[], name?: string): ReturnType<typeof readHand> {
    if (!this.open || !handAsks(parts)) return null;
    this.open = false;
    const { hand } = this.msg;
    if (hand === 'server') return null;
    if (!hand)
      throw new HandAsk({
        type: 'dice.ask',
        msg: this.msg,
        parts: [...parts],
        ...(name ? { name } : {}),
      });
    const read = readHand(parts, hand);
    if (!read) throw new ActionError('handDice');
    return read;
  }
}

/** Einen Ausdruck würfeln: mit den Augen vom Tisch, sonst der Server. */
export function throwDice(
  hand: Hand | undefined,
  expression: string,
  rng: Rng,
  name?: string,
): RollResult {
  const own = hand?.take([{ part: 'roll', expression }], name);
  return own ? byHand(rollDice(expression, handRng(own, rng))) : rollDice(expression, rng);
}

/** Würfelquellen für Wurf und Schaden, die zusammen gefragt werden. */
export function handSources(
  hand: Hand | undefined,
  parts: readonly HandPart[],
  rng: Rng,
): { first: Rng; damage: Rng; own: boolean } {
  const own = hand?.take(parts);
  if (!own) return { first: rng, damage: rng, own: false };
  const of = (damage: boolean) =>
    handRng(
      own.filter((d) => (d.part === 'damage') === damage),
      rng,
    );
  return { first: of(false), damage: of(true), own: true };
}

/** Mehrere eigene Figuren in einer Nachricht: jede fragt für sich. */
function perFigure(msg: HandMessage, combat: Combat): HandMessage[] {
  if (msg.type === 'save.roll')
    return [...new Set(msg.tokenIds)].map((id) => ({ ...msg, tokenIds: [id] }));
  if (msg.type === 'check.roll')
    return [...new Set(msg.characterIds)].map((id) => ({ ...msg, characterIds: [id] }));
  if (msg.type !== 'combat.roll') return [msg];
  // Eine Gruppe würfelt nur einmal.
  const groupOf = (id: string) => combat.combatants.find((c) => c.id === id)?.group ?? id;
  const units = new Map(msg.ids.map((id) => [groupOf(id), id]));
  return [...units.values()].map((id) => ({ ...msg, ids: [id] }));
}

export interface HandStep {
  msg: ClientMessage;
  hand?: Hand;
}

/** Darf dieser Spieler Augen eintragen? Dann bekommt jeder Wurf seine `Hand`. */
export function handSteps(
  db: Db,
  { adventureId, viewer }: { adventureId: string; viewer: Viewer },
  msg: ClientMessage,
): HandStep[] {
  if (!isHandMessage(msg)) return [{ msg }];
  const adv = viewer.role === 'player' ? getAdventure(db, adventureId) : null;
  const own =
    viewer.role === 'player' && !viewer.spectator
      ? getOne(db, 'players', toPlayer, viewer.playerId, adventureId)
      : null;
  if (!adv || !own || !hasRight(adv.rights, own.rights, 'ownDice')) {
    if (Array.isArray(msg.hand)) throw new ActionError('rightDisabled');
    return [{ msg }];
  }
  // Der Server würfelt: wie ohne echte Würfel alles auf einmal prüfen, dann werfen.
  if (msg.hand === 'server') return [{ msg }];
  const steps = perFigure(msg, adv.combat);
  // Augen gehören zu genau einem Wurf.
  if (Array.isArray(msg.hand) && steps.length > 1) throw new ActionError('handDice');
  return steps.map((m) => ({ msg: m, hand: new Hand(m) }));
}
