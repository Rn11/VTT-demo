/** Restsekunden des Zugs; negativ = überzogen. Nie mehr als die volle Zeit (Uhrenversatz). */
export function turnTimeLeft(startedAt: number, seconds: number, now: number): number {
  return Math.min(seconds, Math.ceil(seconds - (now - startedAt) / 1000));
}

/** Sekunden als „1:05“, überzogen als „−0:07“. */
export function clock(seconds: number): string {
  const abs = Math.abs(seconds);
  const text = `${Math.floor(abs / 60)}:${String(abs % 60).padStart(2, '0')}`;
  return seconds < 0 ? `−${text}` : text;
}
