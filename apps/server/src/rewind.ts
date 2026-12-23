import type { ConditionCtx } from './conditions';
import { advanceTime, loadTime } from './gametime';
import { syncTokensFromSheet } from './hplink';
import { changesSince, hpSnapshot, revertElapsed, type HpUndo } from './hpUndo';

/**
 * Vergangene Spielzeit als Teil eines Rückgängig-Schritts (history.ts): merkt sich, was dabei
 * ablief (Zauber, Lichter, Beschwörungen, Gestalten, Ladungen), und holt es mit der Uhr zurück.
 */
export interface ClockStep {
  seconds: number;
  changes: HpUndo;
}

/** Zeit vorstellen und die Folgen merken; null = die Uhr stand schon am Anschlag. */
export function passTime(ctx: ConditionCtx, seconds: number): ClockStep | null {
  const start = loadTime(ctx).seconds;
  const before = hpSnapshot(ctx.db, ctx.advId);
  advanceTime(ctx, seconds);
  const passed = loadTime(ctx).seconds - start;
  return passed > 0 ? { seconds: passed, changes: changesSince(ctx.db, ctx.advId, before) } : null;
}

/** Uhr um dieselbe Spanne zurück; was seither dazukam, bleibt. */
export function rewindTime(ctx: ConditionCtx, { seconds, changes }: ClockStep): void {
  revertElapsed({ ...ctx, sync: (id) => syncTokensFromSheet(ctx, id) }, changes);
  advanceTime(ctx, -seconds);
}
