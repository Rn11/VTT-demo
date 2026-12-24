import {
  checkOutcome,
  byHand,
  earnsTick,
  hasPercentOptions,
  improve,
  lowerRoll,
  packImprovements,
  partyMembers,
  percentOptions,
  percentSkillLine,
  pushRoll,
  unpackImprovements,
  withTick,
  type Character,
  type ClientMessage,
  type Message,
  type PercentMark,
  type Rng,
  type RollResult,
} from '@vtt/shared';
import { checkWithEffects } from './effects';
import { ActionError, type NewMessage } from './actions';
import type { Db } from './db';
import { handSources, type Hand } from './handDice';
import { commitParty, partyLog } from './party';
import { getOne, toCharacter, toToken } from './repo';
import {
  expireOffers,
  noteReroll,
  openOffer,
  ownerSees,
  saveNotes,
  without,
  type RerollNote,
  withReroll,
} from './reroll';
import type { Rooms } from './rooms';
import type { TreatNote } from './treat';
import type { Viewer } from './visibility';

/**
 * Prozentwürfe vom Bogen (Call of Cthulhu, Delta Green): Bonus-/Strafwürfel, Steigerungshaken,
 * forcierter Wurf, Glück ausgeben und Steigerungsphase. Regeln: shared/percent.ts.
 */

interface PercentCtx {
  db: Db;
  rooms: Rooms;
  advId: string;
}

/** Bogen zu Figur- oder Bogen-ID. */
export const sheetOf = (db: Db, advId: string, id: string): Character | null =>
  getOne(
    db,
    'characters',
    toCharacter,
    getOne(db, 'tokens', toToken, id, advId)?.characterId ?? id,
    advId,
  );

export interface PercentPlan {
  sheetId: string;
  expression: string;
  target: number;
  mark: PercentMark;
}

/** Prozentwurf eines Bogenfelds, null = anderer Wurf. Der Sprecher ist schon geprüft. */
export function planPercent(
  { db, advId }: Pick<PercentCtx, 'db' | 'advId'>,
  msg: Extract<ClientMessage, { type: 'dice.roll' }>,
): PercentPlan | null {
  if (!msg.as || !msg.field) return null;
  const c = sheetOf(db, advId, msg.as);
  const plan =
    c &&
    checkWithEffects(
      { db, advId },
      c,
      msg.field,
      'normal',
      msg.tens,
      msg.as,
      msg.rollKind === 'attack',
    );
  if (!plan || plan.target === null) return null;
  const { expression, target } = plan;
  return { sheetId: c.id, expression, target, mark: { field: msg.field } };
}

/** Haken setzen, wenn der Wurf ihn verdient. */
function tick(
  { db, rooms }: Omit<PercentCtx, 'advId'>,
  advId: string,
  c: Character,
  roll: RollResult,
  target: number,
) {
  // Medizin, Gewehr usw. haben kein Bogenfeld, der Haken gehört an die Textzeile.
  const skill = roll.percent?.field;
  const field = (skill && percentSkillLine(c, skill)?.key) || skill;
  if (!field || !earnsTick(c.templateId, field, roll, target)) return;
  const values = withTick(c, field);
  if (!values) return;
  db.prepare('UPDATE characters SET data = ? WHERE id = ?').run(JSON.stringify(values), c.id);
  rooms.broadcastEntity(advId, 'character', { ...c, values });
}

/**
 * Nach dem Wurf eines Spielercharakters: Haken setzen und Angebote (forcieren, Glück) merken.
 * Sieht der Besitzer das Ergebnis nicht, geschieht nichts: beides verriete es.
 * Liefert die Bögen mit offenem Angebot, null = keins dazugekommen.
 */
export function percentRolled(
  ctx: Omit<PercentCtx, 'advId'>,
  advId: string,
  message: Message,
  characterId: string,
  roll: RollResult,
  target: number,
  /** Was ein geänderter Wurf nachträglich bewirkt. */
  note: RerollNote = {},
): string[] | null {
  const c = getOne(ctx.db, 'characters', toCharacter, characterId, advId);
  if (!c || !ownerSees(ctx.db, advId, c, message) || message.check?.blind) return null;
  tick(ctx, advId, c, roll, target);
  if (hasPercentOptions(percentOptions(c, roll, target)))
    return noteReroll(ctx, advId, message.id, c.id, note);
  // Auch ohne eigenes Angebot ist das jetzt der letzte Wurf.
  expireOffers(ctx, advId, c.id, message.id);
  return null;
}

/** Wurf in einem Kampfvergleich: Haken setzen, ältere Angebote verfallen (kein neues). */
export function rolledInDuel(
  ctx: PercentCtx,
  message: Message,
  characterId: string,
  roll: RollResult,
  target: number,
): void {
  const c = getOne(ctx.db, 'characters', toCharacter, characterId, ctx.advId);
  if (!c || !ownerSees(ctx.db, ctx.advId, c, message)) return;
  tick(ctx, ctx.advId, c, roll, target);
  expireOffers(ctx, ctx.advId, c.id, message.id);
}

type ChangeMessage = Extract<ClientMessage, { type: 'percent.push' | 'percent.luck' }>;

const gone = (): never => {
  throw new ActionError('percentGone');
};

/** Misslungenen Wurf forcieren oder mit Glück verbessern. */
export function changePercent(
  ctx: PercentCtx & {
    viewer: Viewer;
    /** Echte Würfel fürs Forcieren. */
    hand?: Hand | undefined;
    /** Hilfe am Verletzten: prüft vorab, das Ergebnis wendet sie an. */
    planRetreat: (
      helperId: string,
      note: TreatNote,
      old: number,
    ) => (total: number, target: number) => void;
  },
  msg: ChangeMessage,
  rng: Rng,
): void {
  const { db, rooms, advId } = ctx;
  const { msg: message, sheet, notes, note } = openOffer(ctx, msg);
  const entry = message.check?.targets.find((x) => x.characterId === sheet.id);
  const old = message.check ? entry?.roll : message.roll;
  const target = message.check ? entry?.target : message.target;
  const mark = old?.percent;
  if (!note || !old || !mark || target === undefined || target === null) return gone();
  const options = percentOptions(sheet, old, target);
  const cost =
    msg.type === 'percent.luck' ? options.luck.find((x) => x.level === msg.level)?.cost : undefined;
  if (msg.type === 'percent.push' ? !options.push : cost === undefined) return gone();
  const treated = note.treat && ctx.planRetreat(sheet.id, note.treat, old.total);
  const thrown = handSources(
    cost === undefined ? ctx.hand : undefined,
    [{ part: 'roll', expression: old.expression }],
    rng,
    sheet.name,
  );
  const pushed = () => pushRoll(old, mark, thrown.first);
  const roll =
    cost !== undefined ? lowerRoll(old, mark, cost) : thrown.own ? byHand(pushed()) : pushed();

  const left = without(notes, sheet.id);
  const open = withReroll(message, Object.keys(left));
  let next: Message = { ...open, roll };
  if (message.check) {
    const outcome = checkOutcome(roll.total, undefined, target);
    const targets = message.check.targets.map((x) => (x === entry ? { ...x, roll, outcome } : x));
    next = { ...open, check: { ...message.check, targets } };
  }
  db.prepare('UPDATE messages SET roll = ?, check_req = ? WHERE id = ?').run(
    next.roll ? JSON.stringify(next.roll) : null,
    next.check ? JSON.stringify(next.check) : null,
    message.id,
  );
  saveNotes(db, message.id, left);
  if (cost !== undefined) {
    const values = { ...sheet.values, luck: Number(sheet.values['luck']) - cost };
    db.prepare('UPDATE characters SET data = ? WHERE id = ?').run(JSON.stringify(values), sheet.id);
    rooms.broadcastEntity(advId, 'character', { ...sheet, values });
  } else tick(ctx, advId, sheet, roll, target);
  rooms.broadcastMessage(advId, next);
  treated?.(roll.total, target);
}

/** Protokolltext auf Deutsch (Rückfall; der Client übersetzt). */
const germanList = (templateId: string, packed: string): string =>
  unpackImprovements(templateId, packed)
    .map((x) =>
      x.from === x.to ? `${x.label} bleibt ${x.from}` : `${x.label} ${x.from} → ${x.to}`,
    )
    .join(', ');

/** Steigerungsphase für alle Spielercharaktere mit Haken bzw. Glück. */
export function improveParty(ctx: PercentCtx & { post: (m: NewMessage) => void }, rng: Rng): void {
  const rows = ctx.db
    .prepare('SELECT * FROM characters WHERE adventure_id = ?')
    .all(ctx.advId) as Record<string, unknown>[];
  const results = partyMembers(rows.map(toCharacter)).flatMap((c) => {
    const result = improve(c, rng);
    return result ? [{ c, ...result }] : [];
  });
  if (!results.length) throw new ActionError('improveNone');
  commitParty(ctx, null, new Map(results.map(({ c, values }) => [c.id, { ...c, values }])));
  for (const { c, changes } of results) {
    const list = packImprovements(changes);
    const params = { name: c.name, templateId: c.templateId, list };
    ctx.post(
      partyLog(`Steigerung ${c.name}: ${germanList(c.templateId, list)}`, 'logImprove', params),
    );
  }
}
