import { MAX_HOUSE_RULES, type ClientMessage } from '@vtt/shared';
import { ActionError } from './actions';
import { newId, type Db } from './db';
import { getOne, toHouseRule } from './repo';
import type { Rooms } from './rooms';
import type { Viewer } from './visibility';

export type HouseRuleMessage = Extract<ClientMessage, { type: `houseRule.${string}` }>;

interface HouseRuleCtx {
  db: Db;
  rooms: Rooms;
  advId: string;
  viewer: Viewer;
}

/** Hausregeln pflegt nur die SL. Was nur auf ihrem Schirm steht, bemerken Spieler nicht. */
export function handleHouseRule(ctx: HouseRuleCtx, msg: HouseRuleMessage): void {
  const { db, rooms, advId, viewer } = ctx;
  if (viewer.role !== 'gm') throw new ActionError('forbidden');
  if (msg.type === 'houseRule.create') {
    const { n } = db
      .prepare('SELECT COUNT(*) AS n FROM house_rules WHERE adventure_id = ?')
      .get(advId) as { n: number };
    if (Number(n) >= MAX_HOUSE_RULES) throw new ActionError('tooManyHouseRules');
    const id = newId();
    db.prepare(
      'INSERT INTO house_rules (id, adventure_id, title, body, shown) VALUES (?, ?, ?, ?, ?)',
    ).run(id, advId, msg.title, msg.body, msg.shown ? 1 : 0);
    return rooms.broadcastHouseRule(advId, id);
  }
  const old = getOne(db, 'house_rules', toHouseRule, msg.id, advId);
  if (!old) throw new ActionError('notFound', { what: 'houseRule' });
  if (msg.type === 'houseRule.delete') {
    db.prepare('DELETE FROM house_rules WHERE id = ?').run(old.id);
    return rooms.broadcastRemove(advId, 'houseRule', old.id);
  }
  db.prepare('UPDATE house_rules SET title = ?, body = ?, shown = ? WHERE id = ?').run(
    msg.title ?? old.title,
    msg.body ?? old.body,
    (msg.shown ?? old.shown) ? 1 : 0,
    old.id,
  );
  rooms.broadcastHouseRule(advId, old.id);
}
