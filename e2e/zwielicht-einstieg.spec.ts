import { expect, test } from './test';
import { loginGm } from './gm-login';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. Fertiges Einstiegsabenteuer (#180):
 * laden, einem Spieler einen Helden geben, mit dem Ablaufplan beginnen.
 */

const NAME = 'Das stille Mühlrad';
const BELL = 'Die Glocke unter dem Watt';

test('Einstiegsabenteuer laden, Held zuweisen, Ablaufplan starten', async ({ browser }) => {
  const gmCtx = await browser.newContext({ viewport: { width: 1400, height: 900 } });
  expect(await loginGm(gmCtx)).toBe(true);
  const gm = await gmCtx.newPage();
  await gm.goto('/');
  await gm.getByRole('button', { name: 'Einstiegsabenteuer laden' }).first().click();
  const row = gm.getByTestId('adventure').filter({ hasText: NAME });
  await expect(row).toBeVisible({ timeout: 40_000 });
  const invite = await row.getByTestId('invite-url').innerText();

  const phone = await browser.newContext({
    ...{ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
  });
  const token = new URL(invite).pathname.split('/').pop();
  expect((await phone.request.post(`/api/join/${token}`, { data: { name: 'Alex' } })).ok()).toBe(
    true,
  );
  await row.getByRole('link', { name: NAME }).click();
  const alex = await phone.newPage();
  await alex.goto(new URL(gm.url()).pathname);

  await gm.getByRole('tab', { name: 'Charaktere' }).click();
  await gm.getByTestId('character').filter({ hasText: 'Selma Ahrens' }).click();
  await gm.getByLabel('Gehört zu').selectOption({ label: 'Alex' });
  await gm.keyboard.press('Escape');
  await alex.getByRole('tab', { name: 'Charaktere' }).click();
  await expect(alex.getByText('Selma Ahrens').first()).toBeVisible();

  await gm.getByRole('tab', { name: 'Notizen' }).click();
  await expect(gm.getByTestId('plan-step')).toHaveCount(14);
  await gm.getByRole('button', { name: 'Freigeben: Willkommen in Erlengrund' }).click();
  await alex.getByRole('tab', { name: 'Handouts' }).click();
  await expect(alex.getByText('Willkommen in Erlengrund').first()).toBeVisible();
  await expect(alex.getByText('Krahls Schuldschein')).toHaveCount(0);
});

test('Einstiegsabenteuer für Call of Cthulhu: Stabilitätswurf aus der Makroleiste', async ({
  browser,
}) => {
  const gmCtx = await browser.newContext({ viewport: { width: 1400, height: 900 } });
  expect(await loginGm(gmCtx)).toBe(true);
  const gm = await gmCtx.newPage();
  await gm.goto('/');
  await gm.getByRole('button', { name: 'Einstiegsabenteuer laden' }).last().click();
  const row = gm.getByTestId('adventure').filter({ hasText: BELL });
  await expect(row).toBeVisible({ timeout: 40_000 });
  const invite = await row.getByTestId('invite-url').innerText();

  const phone = await browser.newContext({
    ...{ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
  });
  const token = new URL(invite).pathname.split('/').pop();
  expect((await phone.request.post(`/api/join/${token}`, { data: { name: 'Alex' } })).ok()).toBe(
    true,
  );
  await row.getByRole('link', { name: BELL }).click();
  const alex = await phone.newPage();
  await alex.goto(new URL(gm.url()).pathname);

  // Vor dem Zuweisen sagt das Makro, was fehlt.
  const macro = gm.getByTestId('macro-slot').first();
  await expect(macro).toHaveAccessibleName(/kein passender Charakter ist einem Spieler zugewiesen/);

  await gm.getByRole('tab', { name: 'Charaktere' }).click();
  await gm.getByTestId('character').filter({ hasText: 'Dr. Alma Reinke' }).click();
  await gm.getByLabel('Gehört zu').selectOption({ label: 'Alex' });
  await gm.keyboard.press('Escape');
  await alex.getByRole('tab', { name: 'Charaktere' }).click();
  await expect(alex.getByText('Dr. Alma Reinke').first()).toBeVisible();

  // Ein Klick in der Makroleiste fragt die ganze Gruppe; Alex würfelt am Handy.
  await expect(macro).toContainText('Grab');
  await macro.click();
  await alex.getByRole('tab', { name: 'Protokoll' }).click();
  const card = alex.getByTestId('check-log');
  await expect(card).toContainText('Verlust 0/1');
  await card.getByTestId('check-roll').click();
  await expect(card.getByTestId('sanity-result')).toBeVisible();

  // Am Handy der SL liegt kein Werkzeug unter der Fortschrittsuhr des Abenteuers.
  await gm.setViewportSize({ width: 390, height: 844 });
  const tools = gm.locator('.map-rail .rail-btn:enabled');
  await expect(gm.getByTestId('clock')).toBeVisible();
  for (const tool of await tools.all()) await tool.click({ trial: true });
});
