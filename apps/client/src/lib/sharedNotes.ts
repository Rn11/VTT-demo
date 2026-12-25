/**
 * Welche geteilten Notizen der Spieler die SL auf diesem Gerät schon gesehen hat. So meldet sich auch,
 * was zwischen zwei Sitzungen geteilt wurde.
 */
const keyOf = (advId: string) => `vtt.sharedNotesSeen.${advId}`;

function read(advId: string): string[] | null {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(keyOf(advId)) ?? 'null');
    return Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string') : null;
  } catch {
    return null; // Speicher gesperrt oder unlesbar: wie beim ersten Besuch.
  }
}

function write(advId: string, ids: readonly string[]): void {
  try {
    localStorage.setItem(keyOf(advId), JSON.stringify(ids));
  } catch {
    // Speicher gesperrt (privates Fenster): Neues meldet sich nur, solange der Tisch offen ist.
  }
}

/** Seit dem letzten Besuch neu Geteiltes. Der erste Besuch auf diesem Gerät gilt als gesehen. */
export function newlyShared(advId: string, ids: readonly string[]): string[] {
  const seen = read(advId);
  // Zurückgezogenes vergessen: Erneut geteilt ist es wieder neu.
  write(advId, seen ? seen.filter((id) => ids.includes(id)) : ids);
  return seen ? ids.filter((id) => !seen.includes(id)) : [];
}

export const markSharedSeen = (advId: string, ids: readonly string[]): void =>
  write(advId, [...new Set([...(read(advId) ?? []), ...ids])]);

export const forgetShared = (advId: string, id: string): void =>
  write(
    advId,
    (read(advId) ?? []).filter((x) => x !== id),
  );
