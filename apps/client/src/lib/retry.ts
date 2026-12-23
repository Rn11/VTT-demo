/** Pausen zwischen den Versuchen; danach gilt die letzte weiter. */
const RETRY_MS: readonly number[] = [1000, 3000, 10_000];

const pause = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));

/**
 * `task` wiederholen, bis es gelingt oder niemand das Ergebnis mehr braucht (dann null). Für Bilder,
 * die bei wackliger Verbindung sonst bis zum Neuladen fehlen.
 */
export async function retryWhile<T>(
  task: () => Promise<T>,
  wanted: () => boolean,
  delays: readonly number[] = RETRY_MS,
): Promise<T | null> {
  for (let i = 0; wanted(); i++) {
    try {
      return await task();
    } catch {
      await pause(delays[Math.min(i, delays.length - 1)] ?? 0);
    }
  }
  return null;
}
