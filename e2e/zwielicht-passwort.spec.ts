import { expect, test } from './test';
import { GM_CREDS, loginGm } from './gm-login';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. Eigenes Konto statt der gemeinsamen
 * Spielleitung: Ein neues Passwort würde sonst alle folgenden Dateien abmelden.
 */
const NAME = 'Passwortprobe';
const OLD = GM_CREDS.password;
const NEW = 'ganz-neu-456';

test('Passwort ändern meldet das andere Gerät ab', async ({ browser }) => {
  const admin = await browser.newContext();
  expect(await loginGm(admin)).toBe(true);
  const made = await admin.request.post('/api/gms', { data: { name: NAME, password: OLD } });
  expect(made.ok()).toBe(true);
  await admin.close();

  const phone = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const other = await browser.newContext();
  for (const ctx of [phone, other])
    expect(
      (await ctx.request.post('/api/login', { data: { name: NAME, password: OLD } })).ok(),
    ).toBe(true);
  const adv = await phone.request.post('/api/adventures', { data: { name: 'Passwort' } });
  const { id } = (await adv.json()).adventure as { id: string };
  const table = await other.newPage();
  await table.goto(`/a/${id}`);
  await expect(table.getByTestId('map').locator('canvas')).toBeVisible();

  const page = await phone.newPage();
  await page.goto('/');
  const account = page.getByTestId('account');
  await account.getByRole('button', { name: 'Passwort ändern' }).click();
  await account.getByLabel('Bisheriges Passwort').fill(OLD);
  await account.getByLabel('Neues Passwort (').fill(NEW);
  await account.getByLabel('Neues Passwort wiederholen').fill('vertippt-1');
  const submit = account.locator('button[type=submit]');
  await submit.click();
  await expect(account.getByRole('alert')).toContainText('verschieden');
  await account.getByLabel('Neues Passwort wiederholen').fill(NEW);
  await submit.click();
  await expect(account.getByRole('status')).toContainText('Passwort geändert');

  // Das abgemeldete Gerät kommt vom gesperrten Tisch zur Anmeldung.
  await expect(table.getByTestId('map')).toBeHidden();
  await table.getByRole('link', { name: 'Spielleitung? Hier anmelden' }).click();
  await expect(table.getByRole('button', { name: 'Anmelden' })).toBeVisible();
  await page.reload();
  await expect(account).toBeVisible();
  await phone.close();
  await other.close();
});
