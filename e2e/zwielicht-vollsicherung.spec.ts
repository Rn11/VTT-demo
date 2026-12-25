import fs from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { expect, test } from './test';
import { GM_CREDS, loginGm } from './gm-login';

/* Läuft nach table.spec (Dateiname), das das erste Konto einrichtet: Nur dieses darf sichern. */
test('Vollsicherung laden braucht das Passwort und liefert eine Datei', async ({ browser }) => {
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 } });
  expect(await loginGm(phone)).toBe(true);
  const page = await phone.newPage();
  await page.goto('/');
  const backup = page.getByTestId('backup');
  await expect(backup).toContainText(/Tägliche Sicherung der Datenbank, zuletzt: \d/);

  await backup.getByRole('button', { name: 'Vollsicherung laden' }).click();
  const password = backup.getByLabel('Zur Bestätigung dein Passwort');
  const submit = backup.getByRole('button', { name: 'Herunterladen' });
  await password.fill('vertippt-1');
  await submit.click();
  await expect(backup.getByRole('alert')).toContainText('Das Passwort stimmt nicht');

  await password.fill(GM_CREDS.password);
  const started = page.waitForEvent('download');
  await submit.click();
  const download = await started;
  expect(download.suggestedFilename()).toMatch(/^spieltisch-.*\.tar\.gz$/);
  const tar = gunzipSync(fs.readFileSync(await download.path()));
  expect(tar.subarray(0, 17).toString()).toBe('sicherung.sqlite\0');
  await expect(backup.getByRole('status')).toContainText('lädt die Datei jetzt');

  await expect(backup.getByRole('status')).toContainText('vollständig geladen');
  await expect(backup).toContainText(/Vollsicherung zuletzt geladen: \d/);
  await phone.close();
});

test('Ein weiteres Konto sieht die Sicherungen nicht', async ({ browser }) => {
  const admin = await browser.newContext();
  expect(await loginGm(admin)).toBe(true);
  const data = { name: 'Sicherungsprobe', password: GM_CREDS.password };
  expect((await admin.request.post('/api/gms', { data })).ok()).toBe(true);
  await admin.close();
  const other = await browser.newContext();
  expect((await other.request.post('/api/login', { data })).ok()).toBe(true);
  const page = await other.newPage();
  const answered = page.waitForResponse('**/api/backup');
  await page.goto('/');
  expect(await (await answered).json()).toEqual({ backup: null });
  await expect(page.getByTestId('account')).toBeVisible();
  await expect(page.getByTestId('backup')).toHaveCount(0);
  await other.close();
});
