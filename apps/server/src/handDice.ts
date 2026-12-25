import {
  handAsks,
  handRng,
  hasRight,
  byHand,
  isHandMessage,
  readHand,
  rollDice,
  standInOf,
  type ClientMessage,
  type Combat,
  type HandMessage,
  type HandPart,
  type HandThrow,
  type Rng,
  type RollResult,
  type ServerMessage,
} from '@vtt/shared';
import { ActionError } from './actions';
import type { Db } from './db';
import { getAdventure, getOne, toPlayer } from './repo';
import type { Viewer } from './visibility';

/**
 * Echte Würfel: Der eigene Wurf eines Spielers (Recht `ownDice`) fragt erst nach den Augen, der der
 * Spielleitung nur, wenn ihr Gerät `hand: 'ask'` mitschickt.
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

  /** Dieselbe Frage vorab stellen und prüfen, ohne die Augen zu verbrauchen. */
  probe(): Hand {
    return new Hand(this.msg);
  }

  /**
   * Mehrere Angriffe auf einmal fragen (Schlaghagel); je Angriff die Augen, die zu ihm gehören.
   * undefined = der Server würfelt.
   */
  split(attacks: readonly (readonly HandPart[])[], name?: string): Hand[] | undefined {
    const own = this.take(attacks.flat(), name);
    if (!own) return undefined;
    let from = 0;
    return attacks.map((parts) => {
      const start = from;
      from += parts.length;
      const mine = own.filter((d) => d.at >= start && d.at < start + parts.length);
      return new HandShare(
        this.msg,
        mine.map((d) => ({ ...d, at: d.at - start })),
      );
    });
  }

  /** Eingetragene Augen; null = Server würfelt. Wirft `HandAsk`, wenn sie noch fehlen. */
  take(parts: readonly HandPart[], name?: string): HandThrow[] | null {
    if (!this.open || !handAsks(parts)) return null;
    this.open = false;
    const { hand } = this.msg;
    if (hand === 'server') return null;
    if (!hand || hand === 'ask')
      throw new HandAsk({
        type: 'dice.ask',
        msg: { ...this.msg, hand: undefined },
        parts: [...parts],
        ...(name ? { name } : {}),
      });
    const read = readHand(parts, hand);
    if (!read) throw new ActionError('handDice');
    return read;
  }
}

/** Schaut nur zu: sammelt, welche Würfel ein Angriff bräuchte; geworfen wird dabei vom Server. */
export class HandProbe extends Hand {
  readonly parts: HandPart[] = [];

  constructor() {
    super({ type: 'dice.roll', expression: '1d20' });
  }

  override take(parts: readonly HandPart[]): HandThrow[] | null {
    this.parts.push(...parts);
    return null;
  }
}

/** Schon eingetragene Augen für genau einen Angriff aus einer Folge. */
class HandShare extends Hand {
  private rest: HandThrow[] | null;

  constructor(msg: HandMessage, throws: HandThrow[]) {
    super(msg);
    this.rest = throws;
  }

  override take(): HandThrow[] | null {
    const own = this.rest;
    this.rest = null;
    return own;
  }
}

/**
 * Zusatzschaden an einem Treffer. `known` = Würfel, die der Werfende kennt; was am Ziel hängt
 * (Untote), wirft der Server dazu, sonst verriete die abbrechbare Frage dessen Art.
 */
export function throwExtra(
  hand: Hand | undefined,
  { known, expression, name }: { known: string; expression: string; name: string },
  rng: Rng,
): RollResult {
  const own = hand?.take([{ part: 'roll', expression: known }], name) ?? null;
  const roll = rollDice(expression, partRng(own, 0, rng));
  return own ? byHand(roll) : roll;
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
  name?: string,
): { first: Rng; damage: Rng; own: boolean } {
  const own = hand?.take(parts, name) ?? null;
  return { first: partRng(own, 0, rng), damage: partRng(own, 1, rng), own: !!own };
}

/** Eingetragene Würfel eines Teils. */
export const partThrows = (own: readonly HandThrow[] | null, at: number): HandThrow[] =>
  own?.filter((d) => d.at === at) ?? [];

/** Würfelquelle eines Teils; ohne Augen der Server. */
export const partRng = (own: readonly HandThrow[] | null, at: number, rng: Rng): Rng =>
  own ? handRng(partThrows(own, at), rng) : rng;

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

/** Für mehr Figuren auf einmal trägt die Spielleitung nichts ein: Dann würfelt der Server. */
const GM_MAX_FIGURES = 8;

/** Die Spielleitung darf immer; gefragt wird sie nur, wenn sie es will. */
function gmSteps(msg: HandMessage, combat: Combat): HandStep[] {
  if (!msg.hand || msg.hand === 'server') return [{ msg }];
  const steps = perFigure(msg, combat);
  if (msg.hand !== 'ask' && steps.length > 1) throw new ActionError('handDice');
  if (steps.length > GM_MAX_FIGURES) return [{ msg }];
  return steps.map((m) => ({ msg: m, hand: new Hand(m) }));
}

/** Wirft dieser Spieler (oder wer ihn heute vertritt) mit eigenen Würfeln? */
export function ownsDice({ db, advId }: { db: Db; advId: string }, playerId: string): boolean {
  const adv = getAdventure(db, advId);
  const own = getOne(db, 'players', toPlayer, playerId, advId);
  const by = own?.absence ? standInOf(own) : null;
  const hands = own?.absence ? by && getOne(db, 'players', toPlayer, by, advId) : own;
  return !!adv && !!hands && hasRight(adv.rights, hands.rights, 'ownDice');
}

/** Darf dieser Betrachter Augen eintragen? Dann bekommt jeder Wurf seine `Hand`. */
export function handSteps(
  db: Db,
  { adventureId, viewer }: { adventureId: string; viewer: Viewer },
  msg: ClientMessage,
): HandStep[] {
  if (!isHandMessage(msg)) return [{ msg }];
  const adv = getAdventure(db, adventureId);
  if (viewer.role === 'gm') return adv ? gmSteps(msg, adv.combat) : [{ msg }];
  const own = viewer.spectator
    ? null
    : getOne(db, 'players', toPlayer, viewer.playerId, adventureId);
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
