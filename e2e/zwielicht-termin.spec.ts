import fs from 'node:fs';
import { expect, test } from './test';
import { loginGm } from './gm-login';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. Terminplanung (#102): SL plant,
 * Spieler sagt zu und lädt die Kalenderdatei.
 */

test('Terminplanung: planen, zusagen, Kalenderdatei', async ({ browser }) => {
  const gmCtx = await browser.newContext();
  expect(await loginGm(gmCtx)).toBe(true);
  const adv = (
    await (
      await gmCtx.request.post('/api/adventures', { data: { name: 'Termine', samples: false } })
    ).json()
  ).adventure as { id: string; inviteToken: string };
  const pCtx = await browser.newContext();
  const join = await pCtx.request.post(`/api/join/${adv.inviteToken}`, { data: { name: 'Alex' } });
  expect(join.ok()).toBe(true);

  const gm = await gmCtx.newPage();
  await gm.goto(`/a/${adv.id}`);
  const player = await pCtx.newPage();
  await player.goto(`/a/${adv.id}`);
  await expect(player.getByRole('tab', { name: 'Gruppe' })).toBeVisible();

  await gm.getByRole('tab', { name: 'Gruppe' }).click();
  await gm.getByRole('button', { name: 'Termin planen' }).click();
  await gm.getByLabel('Beginn').fill('2099-01-15T19:30');
  await gm.getByLabel('Titel (optional)').fill('Finale');
  await gm.getByRole('button', { name: 'Termin speichern' }).click();
  await expect(gm.getByTestId('session')).toContainText('19:30');

  // Der Reiter weist den Spieler auf die offene Antwort hin.
  const tab = player.getByRole('tab', { name: 'Gruppe' });
  await expect(tab.locator('.badge')).toBeVisible();
  await tab.click();
  await player.getByRole('button', { name: 'Zusage' }).click();
  await expect(gm.getByTestId('session-answer')).toContainText('Alex: Zusage');
  await expect(gm.getByTestId('session')).toContainText('1 von 1 dabei');

  const download = player.waitForEvent('download');
  await player.getByRole('button', { name: 'Kalenderdatei' }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('Finale.ics');
  const ics = fs.readFileSync(await file.path(), 'utf8');
  expect(ics).toContain('SUMMARY:Finale');
  expect(ics).toMatch(/DTSTART:20990115T\d{6}Z/);
  if (process.env.SHOT) await gm.screenshot({ path: process.env.SHOT });

  await gmCtx.close();
  await pCtx.close();
});
