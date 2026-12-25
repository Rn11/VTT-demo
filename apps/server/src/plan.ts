import {
  PLAN_STEPS_MAX,
  QUESTS_MAX,
  moveStep,
  type ClientMessage,
  type PlanStep,
  type PlanTarget,
  type Quest,
} from '@vtt/shared';
import { newId, type Db } from './db';
import {
  getAdventure,
  getOne,
  toEncounter,
  toHandout,
  toLore,
  toNote,
  toRollTable,
  toScene,
} from './repo';
import type { Rooms } from './rooms';
import type { Viewer } from './visibility';
import { ActionError } from './actions';
import { partyLog, type PartyCtx } from './party';

/** Ablaufplan der SL und Aufgaben der Gruppe (shared/sessionPlan.ts). Ändern darf nur die SL. */

type Message<P extends string> = Extract<ClientMessage, { type: `${P}.${string}` }>;
export type RunMessage = Extract<ClientMessage, { type: 'plan.run' }>;
export type PlanMessage = Exclude<Message<'plan'>, RunMessage>;
export type QuestMessage = Message<'quest'>;

export interface PlanCtx {
  db: Db;
  rooms: Rooms;
  advId: string;
  viewer: Viewer;
}

const loadPlan = (ctx: PlanCtx): PlanStep[] => getAdventure(ctx.db, ctx.advId)?.plan ?? [];

function savePlan(ctx: PlanCtx, plan: PlanStep[]): void {
  ctx.db
    .prepare('UPDATE adventures SET plan = ? WHERE id = ?')
    .run(JSON.stringify(plan), ctx.advId);
  ctx.rooms.sendPlan(ctx.advId, plan);
}

function requireGm(ctx: PlanCtx): void {
  if (ctx.viewer.role !== 'gm') throw new ActionError('forbidden');
}

function stepOf(plan: readonly PlanStep[], id: string): PlanStep {
  const step = plan.find((s) => s.id === id);
  if (!step) throw new ActionError('notFound', { what: 'planStep' });
  return step;
}

/** Ziel in diesem Abenteuer laden; fehlt es, bricht die Aktion ab. */
function requireTarget({ db, advId }: PlanCtx, { kind, id }: { kind: PlanTarget; id: string }) {
  const found = {
    scene: () => getOne(db, 'scenes', toScene, id, advId),
    encounter: () => getOne(db, 'encounters', toEncounter, id, advId),
    handout: () => getOne(db, 'handouts', toHandout, id, advId),
    table: () => getOne(db, 'roll_tables', toRollTable, id, advId),
    note: () => getOne(db, 'notes', toNote, id, advId),
    lore: () => getOne(db, 'lore', toLore, id, advId),
  }[kind]();
  if (!found) throw new ActionError('notFound', { what: kind });
}

export function handlePlan(ctx: PlanCtx, msg: PlanMessage): void {
  requireGm(ctx);
  const plan = loadPlan(ctx);
  switch (msg.type) {
    case 'plan.add': {
      if (plan.length >= PLAN_STEPS_MAX) throw new ActionError('planFull');
      if (msg.target) requireTarget(ctx, msg.target);
      else if (!msg.text) throw new ActionError('planStepEmpty');
      return savePlan(ctx, [
        ...plan,
        { id: newId(), target: msg.target, text: msg.text, done: false },
      ]);
    }
    case 'plan.set': {
      const step = stepOf(plan, msg.id);
      const next = { ...step, text: msg.text ?? step.text, done: msg.done ?? step.done };
      if (!next.target && !next.text) throw new ActionError('planStepEmpty');
      return savePlan(
        ctx,
        plan.map((s) => (s.id === step.id ? next : s)),
      );
    }
    case 'plan.move':
      stepOf(plan, msg.id);
      return savePlan(ctx, moveStep(plan, msg.id, msg.by));
    case 'plan.remove':
      stepOf(plan, msg.id);
      return savePlan(
        ctx,
        plan.filter((s) => s.id !== msg.id),
      );
    case 'plan.clearDone':
      return savePlan(
        ctx,
        plan.filter((s) => !s.done),
      );
  }
}

/** Gewöhnliche Aktion hinter einem Schritt; null = nichts zu tun (Notiz, Merkzettel). */
function actionOf(ctx: PlanCtx, step: PlanStep, msg: RunMessage): ClientMessage | null {
  if (!step.target) return null;
  requireTarget(ctx, step.target);
  const { kind, id } = step.target;
  switch (kind) {
    case 'scene':
      return { type: 'scene.activate', id };
    case 'encounter':
      return { type: 'encounter.start', id, lang: msg.lang, rollHp: msg.rollHp };
    case 'handout':
      return { type: 'handout.update', id, visibility: 'all' };
    case 'table':
      return { type: 'table.roll', id, hidden: false };
    case 'lore':
      return { type: 'lore.update', id, shown: true };
    case 'note':
      return null;
  }
}

/**
 * Schritt starten: läuft über `act` wie von Hand ausgelöst (Rechte, Rückgängig, Zugbeginn). Abgehakt
 * wird erst danach, ein Fehler lässt den Schritt offen.
 */
export function runStep(ctx: PlanCtx, msg: RunMessage, act: (m: ClientMessage) => void): void {
  requireGm(ctx);
  const step = stepOf(loadPlan(ctx), msg.id);
  if (step.done && !msg.again) return;
  const action = actionOf(ctx, step, msg);
  if (action) act(action);
  savePlan(
    ctx,
    loadPlan(ctx).map((s) => (s.id === step.id ? { ...s, done: true } : s)),
  );
}

function saveQuests(ctx: PartyCtx, quests: Quest[]): void {
  ctx.db
    .prepare('UPDATE adventures SET quests = ? WHERE id = ?')
    .run(JSON.stringify(quests), ctx.advId);
  ctx.rooms.broadcastQuests(ctx.advId, quests);
}

const QUEST_LOG = {
  open: ['Neue Aufgabe', 'logQuestNew'],
  done: ['Aufgabe erledigt', 'logQuestDone'],
  failed: ['Aufgabe gescheitert', 'logQuestFailed'],
} as const;

/** Protokoll nur für das, was Spieler neu erfahren: aufgedeckt, erledigt oder gescheitert. */
function announce(ctx: PartyCtx, before: Quest | null, after: Quest): void {
  if (!after.shown) return;
  const news = before?.shown
    ? after.status !== before.status && after.status !== 'open'
    : after.status === 'open';
  if (!news) return;
  const [text, key] = QUEST_LOG[after.status];
  ctx.post(partyLog(`${text}: ${after.title}`, key, { quest: after.title }));
}

export function handleQuest(ctx: PartyCtx, msg: QuestMessage): void {
  requireGm(ctx);
  const quests = getAdventure(ctx.db, ctx.advId)?.quests ?? [];
  if (msg.type === 'quest.add') {
    if (quests.length >= QUESTS_MAX) throw new ActionError('tooManyQuests');
    const { title, text, shown } = msg;
    const quest: Quest = { id: newId(), title, text, status: 'open', shown };
    saveQuests(ctx, [...quests, quest]);
    return announce(ctx, null, quest);
  }
  const quest = quests.find((q) => q.id === msg.id);
  if (!quest) throw new ActionError('notFound', { what: 'quest' });
  if (msg.type === 'quest.remove')
    return saveQuests(
      ctx,
      quests.filter((q) => q.id !== quest.id),
    );
  const next: Quest = {
    ...quest,
    title: msg.title ?? quest.title,
    text: msg.text ?? quest.text,
    status: msg.status ?? quest.status,
    shown: msg.shown ?? quest.shown,
  };
  saveQuests(
    ctx,
    quests.map((q) => (q.id === quest.id ? next : q)),
  );
  announce(ctx, quest, next);
}
