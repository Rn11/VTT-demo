import { networkInterfaces } from 'node:os';

/** Adressen dieses Rechners im Heimnetz (IPv4), für Mitspieler im selben WLAN. */
export function lanAddresses(nets = networkInterfaces()): string[] {
  return Object.values(nets)
    .flat()
    .filter((n) => n && n.family === 'IPv4' && !n.internal && !n.address.startsWith('169.254.'))
    .map((n) => n!.address);
}

/** Zeilen nach dem Start: wo der Tisch läuft und wie Mitspieler ihn erreichen. */
export function startupLines(
  version: string,
  { host, port }: { host: string; port: number },
  lan: readonly string[],
): string[] {
  const everywhere = host === '0.0.0.0';
  const first = `Virtueller Spieltisch ${version} läuft auf http://${everywhere ? 'localhost' : host}:${port}`;
  if (!everywhere || lan.length === 0) return [first];
  return [first, `Im selben WLAN: ${lan.map((a) => `http://${a}:${port}`).join(' oder ')}`];
}

/** Verständlicher Text für erwartbare Startfehler; null = unbekannt, Fehler unverändert zeigen. */
export function startupError(e: unknown, port: number): string | null {
  const code = (e as NodeJS.ErrnoException | null)?.code;
  if (code === 'EADDRINUSE')
    return `Port ${port} ist schon belegt. Läuft der Spieltisch noch in einem anderen Fenster? Sonst mit der Umgebungsvariable PORT einen anderen Port wählen (z. B. PORT=3001).`;
  if (code === 'EACCES')
    return `Port ${port} darf hier nicht benutzt werden. Mit der Umgebungsvariable PORT einen Port ab 1024 wählen (z. B. PORT=3000).`;
  return null;
}
