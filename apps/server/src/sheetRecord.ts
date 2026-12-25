/**
 * Läuft gerade eine Aktion, deren Folgen an Bögen der Verlauf aufzeichnet (sheetLog.ts)? Eigenes
 * kleines Modul, damit hpUndo.ts melden kann, ohne den Verlauf zu kennen.
 */
const running = new Map<string, { elsewhere: boolean }>();

/** Aufzeichnung beginnen; null = eine äußere Aktion zeichnet schon auf. */
export function startRecord(advId: string): { elsewhere: boolean } | null {
  if (running.has(advId)) return null;
  const record = { elsewhere: false };
  running.set(advId, record);
  return record;
}

export const endRecord = (advId: string): boolean => running.delete(advId);

/** Protokoll oder Kartenverlauf nehmen diese Änderung zurück: Doppelt zählte sie zweimal. */
export function noteElsewhere(advId: string): void {
  const record = running.get(advId);
  if (record) record.elsewhere = true;
}
