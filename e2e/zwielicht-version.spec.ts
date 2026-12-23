import { expect, test } from './test';
import { loginGm } from './gm-login';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. Versionsnummer und Änderungsliste:
 * in der Übersicht und am Tisch im Menü „Mehr“, am Handy ohne Querscrollen.
 */
test('Version: „Was ist neu?“ in der Übersicht und am Tisch', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  expect(await loginGm(ctx)).toBe(true);
  const res = await ctx.request.post('/api/adventures', { data: { name: 'Version' } });
  const adv = (await res.json()).adventure as { id: string };
  const page = await ctx.newPage();
  const notes = page.getByTestId('release-notes');

  await page.goto('/');
  await expect(page.getByTestId('version')).toContainText(/Version \d+\.\d+\.\d+/);
  await page.getByTestId('version').click();
  await expect(notes).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(notes).toBeHidden();

  await page.goto(`/a/${adv.id}`);
  await page.locator('.more-menu > button').click();
  await page.getByTestId('version').click();
  await expect(notes).toBeVisible();
  const box = (await notes.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(390);
  await ctx.close();
});
