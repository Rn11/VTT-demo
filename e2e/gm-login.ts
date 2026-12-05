import type { BrowserContext, Cookie } from '@playwright/test';

/** Anmeldedaten der Spielleitung (table.spec richtet das Konto ein). */
export const GM_CREDS = { name: 'Leitung', password: 'geheim123' };

/** Sitzung der SL je Testprozess (workers: 1), damit nicht jede Datei neu anmeldet. */
let session: Cookie[] | null = null;

/**
 * Meldet die SL in diesem Kontext an. Nutzt die Sitzung wieder: Der Server erlaubt nur
 * 30 Anmeldungen je IP in 15 Minuten, die E2E-Suite hat mehr Dateien als das.
 */
export async function loginGm(ctx: BrowserContext): Promise<boolean> {
  if (session) {
    await ctx.addCookies(session);
    const me = await (await ctx.request.get('/api/me')).json();
    if (me.gm) return true;
    await ctx.clearCookies();
  }
  const me = await (await ctx.request.get('/api/me')).json();
  const res = await ctx.request.post(me.needsSetup ? '/api/setup' : '/api/login', {
    data: GM_CREDS,
  });
  if (!res.ok()) return false;
  session = await ctx.cookies();
  return true;
}
