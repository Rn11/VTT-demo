import { restoreStash, stashStep, type StashStep } from '@vtt/shared';
import type { ConditionCtx } from './conditions';
import { advanceTime, loadTime } from './gametime';
import { commitParty, loadParty } from './party';
import { syncTokensFromSheet } from './hplink';
import { hasToll, payToll, type MarchToll } from './march';
import { changesSince, hpSnapshot, revertElapsed, type HpUndo } from './hpUndo';

/**
 * Vergangene Spielzeit als Teil eines Rückgängig-Schritts (history.ts): merkt sich, was dabei
 * ablief (Zauber, Lichter, Beschwörungen, Gestalten, Ladungen), und holt es mit der Uhr zurück.
 */
export interface ClockStep {
  seconds: number;
  changes: HpUndo;
  /** Rationen aus dem Gruppeninventar (gegessen oder dazugelegt). */
  stash?: StashStep;
  /** Rationen und Erschöpfung der Reise; Wiederholen verbucht sie erneut. */
  toll?: MarchToll;
}

/** Zeit vorstellen und die Folgen merken; null = die Uhr stand schon am Anschlag. */
export function passTime(ctx: ConditionCtx, seconds: number, toll?: MarchToll): ClockStep | null {
  const start = loadTime(ctx).seconds;
  const before = hpSnapshot(ctx.db, ctx.advId);
  const party = loadParty(ctx.db, ctx.advId);
  advanceTime(ctx, seconds, undefined, toll);
  // Danach: Abgelaufene Gestalten geben erst jetzt den eigenen Bogen wieder frei.
  const paid = hasToll(toll);
  if (paid) payToll(ctx, toll);
  const passed = loadTime(ctx).seconds - start;
  if (passed <= 0 && !paid) return null;
  const changes = changesSince(ctx.db, ctx.advId, before);
  const stash = stashStep(party.items, loadParty(ctx.db, ctx.advId).items);
  return {
    seconds: passed,
    changes,
    ...(stash ? { stash } : {}),
    ...(paid ? { toll } : {}),
  };
}

/** Uhr um dieselbe Spanne zurück; was seither dazukam, bleibt. */
export function rewindTime(ctx: ConditionCtx, { seconds, changes, stash }: ClockStep): void {
  revertElapsed({ ...ctx, sync: (id) => syncTokensFromSheet(ctx, id) }, changes);
  if (stash) {
    const party = loadParty(ctx.db, ctx.advId);
    commitParty(ctx, { ...party, items: restoreStash(party.items, stash) }, new Map());
  }
  advanceTime(ctx, -seconds);
}
