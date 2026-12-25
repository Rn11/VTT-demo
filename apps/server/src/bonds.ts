import {
  byHand,
  DAY,
  DOWNTIME,
  adaptAfter,
  MIND_TRAITS,
  bondNamed,
  canProject,
  inDowntime,
  mindTraits,
  missingChoice,
  packEffects,
  packTraits,
  partyMembers,
  projectOntoBond,
  rollTrait,
  spendDowntime,
  type Character,
  type CheckTarget,
  type ClientMessage,
  type Message,
  type Rng,
  type SanityApplied,
  type StressKind,
} from '@vtt/shared';
import { ActionError } from './actions';
import type { ConditionCtx } from './conditions';
import { advanceTime } from './gametime';
import { handSources, type Hand } from './handDice';
import { loadSheet, writeSheet } from './madness';
import { toCharacter, toMessage } from './repo';
import { visibleMessage, type Viewer } from './visibility';
import { owns } from './standIn';

/**
 * Delta Green (Regeln: shared/bonds.ts): Verlust auf eine Bindung abwälzen, Störungen auswürfeln,
 * Zeit zwischen den Einsätzen. Namen von Bindungen stehen nie im Protokoll, nur im Bogen.
 */

export type BondMessage = Extract<
  ClientMessage,
  { type: 'bond.project' | 'disorder.roll' | `downtime.${string}` }
>;

export interface BondCtx extends ConditionCtx {
  viewer: Viewer;
}

/** Eigener Bogen (SL: jeder); Fremdes und Unbekanntes klingt für Spieler gleich. */
function ownSheet(ctx: BondCtx, id: string): Character {
  const c = loadSheet(ctx, id);
  if (!c || (ctx.viewer.role !== 'gm' && !owns(ctx.viewer, c.ownerPlayerId)))
    throw new ActionError('notFound', { what: 'character' });
  return c;
}

/** Eintrag eines Stabilitätswurfs. Verdeckte Proben ändert nur die SL: Antworten verrieten sie. */
function sanityEntry(ctx: BondCtx, messageId: string, characterId: string) {
  const row = ctx.db
    .prepare('SELECT * FROM messages WHERE id = ? AND adventure_id = ?')
    .get(messageId, ctx.advId);
  const message = row ? toMessage(row as Record<string, unknown>) : null;
  if (!message?.check || !visibleMessage(ctx.viewer, message))
    throw new ActionError('notFound', { what: 'message' });
  if (message.check.blind && ctx.viewer.role !== 'gm') throw new ActionError('forbidden');
  const entry = message.check.targets.find((x) => x.characterId === characterId);
  return { message, entry, sanity: entry?.sanity };
}

function saveEntry(ctx: BondCtx, message: Message, old: CheckTarget, next: CheckTarget): void {
  const check = {
    ...message.check!,
    targets: message.check!.targets.map((x) => (x === old ? next : x)),
  };
  ctx.db
    .prepare('UPDATE messages SET check_req = ? WHERE id = ?')
    .run(JSON.stringify(check), message.id);
  ctx.rooms.broadcastMessage(ctx.advId, { ...message, check });
}

function project(ctx: BondCtx, msg: Extract<BondMessage, { type: 'bond.project' }>, rng: Rng) {
  const c = ownSheet(ctx, msg.characterId);
  const { message, entry, sanity } = sanityEntry(ctx, msg.messageId, c.id);
  const bond = bondNamed(c, msg.bond);
  if (!entry || !sanity || !bond || !canProject(c, sanity)) throw new ActionError('bondGone');
  const done = projectOntoBond(c, sanity, bond, rng);
  writeSheet(ctx, c, done.values);
  saveEntry(ctx, message, entry, { ...entry, sanity: done.sanity });
}

function rollDisorder(
  ctx: BondCtx,
  msg: Extract<BondMessage, { type: 'disorder.roll' }>,
  rng: Rng,
) {
  const c = ownSheet(ctx, msg.characterId);
  const { message, entry, sanity } = sanityEntry(ctx, msg.messageId, c.id);
  const open =
    c.templateId === 'deltagreen' && sanity?.notes.includes('breakingPoint') && !sanity.disorder;
  const disorder = open ? rollTrait(c, rng) : null;
  if (!entry || !sanity || !disorder) throw new ActionError('disorderGone');
  writeSheet(ctx, c, { [MIND_TRAITS]: packTraits([...mindTraits(c), disorder]) });
  saveEntry(ctx, message, entry, { ...entry, sanity: { ...sanity, disorder } });
}

const agents = (ctx: BondCtx): Character[] =>
  partyMembers(
    (
      ctx.db.prepare('SELECT * FROM characters WHERE adventure_id = ?').all(ctx.advId) as Record<
        string,
        unknown
      >[]
    ).map(toCharacter),
  ).filter((c) => c.templateId === 'deltagreen');

function openDowntime(ctx: BondCtx, days: number): void {
  const list = agents(ctx);
  if (!list.length) throw new ActionError('downtimeAgents');
  if (days > 0) advanceTime(ctx, days * DAY);
  // Frisch lesen: Vergangene Zeit kann Bögen geändert haben.
  for (const { id } of list) {
    const c = loadSheet(ctx, id);
    if (c) writeSheet(ctx, c, { [DOWNTIME]: true });
  }
  ctx.post({
    kind: 'system',
    text: 'Zeit zwischen den Einsätzen: Jeder Agent wählt am Bogen, womit er sie verbringt.',
    i18n: { key: 'logDowntimeOpen', params: {} },
    roll: null,
    hidden: false,
    characterName: null,
    target: null,
  });
}

function spend(
  ctx: BondCtx,
  msg: Extract<BondMessage, { type: 'downtime.spend' }>,
  rng: Rng,
  hand?: Hand,
) {
  const c = ownSheet(ctx, msg.characterId);
  if (!inDowntime(c)) throw new ActionError('downtimeNone');
  const { pursuit, name, field } = msg;
  const choice = { pursuit, name, field, bond: bondNamed(c, msg.bond) ?? undefined };
  if (missingChoice(c, choice)) throw new ActionError('downtimeChoice');
  // „Fall“ kennt keinen Prozentwurf; was danach fällt, wirft der Server.
  const asked = pursuit === 'case' ? undefined : hand;
  const dice = handSources(asked, [{ part: 'roll', expression: 'd100' }], rng, c.name);
  const { values, roll, target, effects } = spendDowntime(c, choice, dice.first);
  writeSheet(ctx, c, values);
  const list = packEffects(effects);
  ctx.post({
    kind: roll ? 'roll' : 'system',
    text: `${c.name}, Zwischenzeit: ${pursuit} (${list || '–'})`,
    i18n: { key: roll ? 'logDowntime' : 'logDowntimeFor', params: { name: c.name, pursuit, list } },
    roll: roll && dice.own ? byHand(roll) : roll,
    hidden: c.ownerPlayerId === null,
    about: c.id,
    target,
    characterName: roll ? c.name : null,
  });
}

/** Gewöhnung nach einem Stabilitätswurf (Regeln: shared/adapt.ts). */
export function afterStress(
  ctx: ConditionCtx,
  characterId: string,
  kind: StressKind,
  sanity: SanityApplied,
  blind: boolean,
  rng: Rng,
): void {
  const c = loadSheet(ctx, characterId);
  const step = c && adaptAfter(c, kind, sanity, rng);
  if (!c || !step) return;
  writeSheet(ctx, c, step.values);
  if (step.cost === undefined) return;
  const what = kind === 'violence' ? 'Gewalt' : 'Hilflosigkeit';
  ctx.post({
    kind: 'system',
    text: `${c.name} hat sich an ${what} gewöhnt (−${step.cost}).`,
    i18n: { key: `logAdapted_${kind}`, params: { name: c.name, n: step.cost } },
    roll: null,
    hidden: blind || c.ownerPlayerId === null,
    about: c.id,
    characterName: null,
    target: null,
  });
}

/** Rechte: `downtime.open`/`close` nur SL (PLAYER_ACTIONS), der Rest nur am eigenen Bogen. */
export function handleBond(ctx: BondCtx, msg: BondMessage, rng: Rng, hand?: Hand): void {
  switch (msg.type) {
    case 'bond.project':
      return project(ctx, msg, rng);
    case 'disorder.roll':
      return rollDisorder(ctx, msg, rng);
    case 'downtime.open':
      return openDowntime(ctx, msg.days);
    case 'downtime.close':
      for (const c of agents(ctx)) if (inDowntime(c)) writeSheet(ctx, c, { [DOWNTIME]: false });
      return;
    case 'downtime.spend':
      return spend(ctx, msg, rng, hand);
  }
}
