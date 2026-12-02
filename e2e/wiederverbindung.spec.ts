import { expect, test, type Page, type WebSocketRoute } from '@playwright/test';

/*
 * Verbindungsabbruch: Aktionen ohne Verbindung gehen nicht still verloren,
 * nach der Rückkehr der Verbindung geht es ohne Neuladen weiter.
 */

/** Leitet den Spieltisch-WebSocket durch; `cut()` trennt und blockiert neue Verbindungen. */
async function controllableSocket(page: Page) {
  let blocked = false;
  const live: WebSocketRoute[] = [];
  await page.routeWebSocket(/\/ws\?/, (ws) => {
    if (blocked) return void ws.close({ code: 1006, reason: 'offline' }).catch(() => {});
    ws.connectToServer();
    live.push(ws);
  });
  return {
    async cut() {
      blocked = true;
      for (const ws of live.splice(0)) await ws.close({ code: 4000, reason: 'Test' });
    },
    restore() {
      blocked = false;
    },
  };
}

test('ohne Verbindung bleibt der Chat-Text stehen, danach geht es weiter', async ({ browser }) => {
  // Spielleitung anmelden (Konto aus table.spec bzw. neu) und Abenteuer anlegen.
  const gmCtx = await browser.newContext();
  const api = gmCtx.request;
  const me = await (await api.get('/api/me')).json();
  const creds = { name: 'Leitung', password: 'geheim123' };
  const auth = await api.post(me.needsSetup ? '/api/setup' : '/api/login', { data: creds });
  expect(auth.ok()).toBeTruthy();
  const adv = (await (await api.post('/api/adventures', { data: { name: 'Funkloch' } })).json())
    .adventure as { id: string; inviteToken: string };

  const playerCtx = await browser.newContext();
  const player = await playerCtx.newPage();
  const socket = await controllableSocket(player);
  await player.goto(`/join/${adv.inviteToken}`);
  await player.getByLabel('Dein Name').fill('Bodo');
  await player.getByRole('button', { name: /Beitreten|Platz nehmen/ }).click();
  const input = player.getByLabel('Nachricht schreiben …');
  await expect(input).toBeVisible();

  await socket.cut();
  await expect(player.getByText('Verbindung unterbrochen')).toBeVisible();
  await input.fill('Hallo, hört mich wer?');
  await input.press('Enter');
  await expect(player.getByRole('alert').filter({ hasText: 'nicht gesendet' })).toBeVisible();
  await expect(input).toHaveValue('Hallo, hört mich wer?');

  socket.restore();
  await expect(player.getByText('Verbindung unterbrochen')).toBeHidden({ timeout: 15_000 });
  await input.press('Enter');
  await expect(input).toHaveValue('');
  await expect(player.locator('.log').getByText('Hallo, hört mich wer?')).toBeVisible();

  await gmCtx.close();
  await playerCtx.close();
});
