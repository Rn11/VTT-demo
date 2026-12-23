import type { Character, HpLog, HpLogTarget, Message, Token } from '@vtt/shared';
import type { NewMessage } from './actions';
import type { ConditionCtx } from './conditions';
import { linkedTokens, sheetNumber } from './hplink';
import {
  chainUndo,
  changesSince,
  hpLogTarget,
  hpSnapshot,
  rememberHpUndo,
  saveHpUndo,
  type HpUndo,
} from './hpUndo';
import { parseJson, toMessage } from './repo';

/**
 * Von Hand eingetippte LP (Figur oder Bogen) stehen im Protokoll wie Schaden und Heilung und lassen
 * sich dort zurücknehmen (hpUndo.ts). Mehrere Schritte hintereinander (Knopf −/+) sind ein Eintrag.
 */

export interface TypedHpCtx extends Omit<ConditionCtx, 'post'> {
  post: (m: NewMessage) => Message;
  authorId: string;
  activeSceneId: string | null;
}

interface Change {
  before: number;
  after: number;
  /** Kann Folgen haben (Konzentration, Gestalt): immer ein eigener Eintrag. */
  loaded: boolean;
  target: (delta: number) => HpLogTarget;
}

/** So lange wächst der letzte Eintrag mit. */
const MERGE_MS = 60_000;

const changed = (before: unknown, typed: unknown): { before: number; after: number } | null => {
  const [b, a] = [sheetNumber(before), sheetNumber(typed)];
  return b === null || a === null || a === b ? null : { before: b, after: a };
};

export function tokenHpChange(ctx: ConditionCtx, t: Token, typed: unknown): Change | null {
  const hp = changed(t.hp, typed);
  return (
    hp && {
      ...hp,
      loaded: t.conditions.includes('concentrating'),
      target: (delta) => hpLogTarget(ctx, t, delta),
    }
  );
}

/** Bogen: steht unter seiner Figur, am liebsten auf der aktiven Szene; ohne Figur unter sich selbst. */
export function sheetHpChange(ctx: TypedHpCtx, c: Character, typed: unknown): Change | null {
  const hp = changed(c.values['hp'], typed);
  if (!hp) return null;
  const rank = (t: Token) => (t.hidden ? 2 : 0) + (t.sceneId === ctx.activeSceneId ? 0 : 1);
  // Spieler lesen ihren Eintrag: Eine versteckte Figur verriete ihren Namen.
  const [t] = linkedTokens(ctx.db, ctx.advId, c.id)
    .filter((x) => ctx.authorId === 'gm' || !x.hidden)
    .sort((a, b) => rank(a) - rank(b));
  return {
    ...hp,
    loaded: c.conditions.includes('concentrating'),
    target: (delta) =>
      t
        ? hpLogTarget(ctx, t, delta)
        : {
            tokenId: c.id,
            name: c.name,
            delta,
            ...(c.ownerPlayerId ? { owner: c.ownerPlayerId } : {}),
          },
  };
}

interface OpenEntry {
  message: Message;
  hp: HpLog;
  undo: HpUndo;
}

/** Letzter Eintrag, falls er dieselbe Figur von derselben Hand betrifft und noch frisch ist. */
function openEntry(ctx: TypedHpCtx, target: HpLogTarget): OpenEntry | null {
  const row = ctx.db
    .prepare(
      'SELECT * FROM messages WHERE adventure_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 1',
    )
    .get(ctx.advId) as Record<string, unknown> | undefined;
  const message = row ? toMessage(row) : null;
  const undo = parseJson<HpUndo | null>(row?.['hp_undo'], null);
  const hp = message?.hp;
  if (!message || !hp?.typed || !undo) return null;
  const [old] = hp.targets;
  // Seither versteckt, freigegeben oder anderer Besitzer: andere Leser, also neuer Eintrag.
  const mine =
    message.authorId === ctx.authorId &&
    old?.tokenId === target.tokenId &&
    old.name === target.name &&
    old.owner === target.owner &&
    old.open === target.open;
  return mine && Date.now() - message.createdAt <= MERGE_MS ? { message, hp, undo } : null;
}

/** Eintrag um die neue Änderung erweitern; false = geht nicht zusammen. */
function extend(ctx: TypedHpCtx, entry: OpenEntry, delta: number, now: HpUndo): boolean {
  const target = entry.hp.targets[0]!;
  const sum = target.delta + delta;
  const undo = chainUndo(entry.undo, now);
  if (!undo || sum === 0) return false;
  const { undo: _open, ...log } = entry.hp;
  const hp: HpLog = { ...log, targets: [{ ...target, delta: sum }], undo: true };
  ctx.db
    .prepare('UPDATE messages SET hp = ? WHERE id = ?')
    .run(JSON.stringify(hp), entry.message.id);
  saveHpUndo(ctx.db, ctx.advId, entry.message.id, undo);
  ctx.rooms.broadcastMessage(ctx.advId, { ...entry.message, hp });
  return true;
}

/**
 * Vor dem Speichern aufrufen. `log` schreibt den Eintrag (vor den Folgen wie dem Konzentrationswurf),
 * `done` merkt danach alles zum Zurücknehmen.
 */
export function trackTypedHp(
  ctx: TypedHpCtx,
  change: Change | null,
): { log: () => void; done: () => void } {
  if (!change) return { log: () => undefined, done: () => undefined };
  const { db, advId } = ctx;
  const stand = hpSnapshot(db, advId);
  const delta = change.after - change.before;
  const target = change.target(delta);
  const quiet = !change.loaded && change.before > 0 && change.after > 0;
  const open = quiet ? openEntry(ctx, target) : null;
  const post = () =>
    ctx.post({
      kind: 'system',
      text: '',
      roll: null,
      hidden: false,
      characterName: null,
      target: null,
      about: target.tokenId,
      hp: { targets: [target], typed: true, undo: true },
    });
  let entry: Message | null = null;
  return {
    log: () => {
      if (!open) entry = post();
    },
    done: () => {
      if (open && extend(ctx, open, delta, changesSince(db, advId, stand))) return;
      rememberHpUndo(db, advId, (entry ?? post()).id, stand);
    },
  };
}
