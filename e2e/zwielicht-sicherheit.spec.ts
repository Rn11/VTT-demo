import { expect, test } from './test';
import { loginGm } from './gm-login';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. Sicherheitswerkzeuge (#164): X-Karte
 * am Handy zeigen, die SL sieht sie ohne Namen; Linien und Schleier für alle.
 */

test('X-Karte erreicht die SL ohne Namen, Liste sehen alle', async ({ browser }) => {
  const gmCtx = await browser.newContext();
  expect(await loginGm(gmCtx)).toBe(true);
  const adv = (
    await (
      await gmCtx.request.post('/api/adventures', { data: { name: 'Grenzen', samples: false } })
    ).json()
  ).adventure as { id: string; inviteToken: string };
  const phone = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };
  const [alexCtx, kimCtx] = [await browser.newContext(phone), await browser.newContext()];
  for (const [ctx, name] of [
    [alexCtx, 'Alex'],
    [kimCtx, 'Kim'],
  ] as const)
    await ctx.request.post(`/api/join/${adv.inviteToken}`, { data: { name } });
  const [gm, alex, kim] = await Promise.all(
    [gmCtx, alexCtx, kimCtx].map(async (ctx) => {
      const page = await ctx.newPage();
      await page.goto(`/a/${adv.id}`);
      return page;
    }),
  );
  await expect(gm!.locator('.presence li.on')).toHaveCount(3);

  // X-Karte mit Pause.
  await alex!.getByRole('button', { name: 'X-Karte und Grenzen' }).click();
  const dialog = alex!.getByRole('dialog');
  await dialog.getByLabel(/Spiel dabei anhalten/).check();
  await dialog.getByRole('button', { name: 'X-Karte zeigen' }).click();
  await expect(dialog.getByRole('status')).toContainText('ohne deinen Namen');
  await expect(dialog).toBeInViewport({ ratio: 1 });
  await alex!.screenshot({ path: 'test-results/sicherheit-handy.png' });
  const bar = gm!.getByTestId('safety-bar');
  await expect(bar).toContainText('das Spiel ist angehalten');
  await expect(bar).not.toContainText('Alex');
  await expect(kim!.getByTestId('pause-banner')).toBeVisible();
  await expect(kim!.getByTestId('safety-bar')).toHaveCount(0);

  // Linie ergänzen: alle sehen sie, die SL ändert sie.
  await dialog.getByLabel('Neuer Eintrag').fill('Spinnen');
  await dialog.getByRole('button', { name: 'Eintragen' }).click();
  await gm!.getByRole('tab', { name: 'Spieler' }).click();
  await gm!.screenshot({ path: 'test-results/sicherheit-sl.png' });
  const entry = gm!.getByTestId('boundaries').getByLabel('Linie: Spinnen');
  await entry.fill('Große Spinnen');
  await entry.press('Enter');
  await kim!.getByRole('button', { name: 'X-Karte und Grenzen' }).click();
  await expect(kim!.getByTestId('boundaries')).toContainText('Große Spinnen');

  // Wegräumen; nach dem Neuladen bleibt sie weg.
  await bar.getByRole('button', { name: 'Erledigt' }).click();
  await expect(bar).toHaveCount(0);
  await gm!.reload();
  await expect(gm!.locator('.presence li.on')).toHaveCount(3);
  await expect(bar).toHaveCount(0);
});
