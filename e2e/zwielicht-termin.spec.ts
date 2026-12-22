import fs from 'node:fs';
import type { Browser } from '@playwright/test';
import { expect, test } from './test';
import { loginGm } from './gm-login';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. Terminplanung (#102): SL plant,
 * Spieler sagt zu und lädt die Kalenderdatei. Serie und Abstimmung (#131).
 */

async function table(browser: Browser) {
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
  return { gmCtx, pCtx, gm, player };
}

test('Terminplanung: planen, zusagen, Kalenderdatei', async ({ browser }) => {
  const { gmCtx, pCtx, gm, player } = await table(browser);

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

test('Terminabstimmung und Serie: abstimmen, übernehmen, wiederholen, ausfallen lassen', async ({
  browser,
}) => {
  const { gmCtx, pCtx, gm, player } = await table(browser);
  gm.on('dialog', (d) => void d.accept());

  await gm.getByRole('tab', { name: 'Gruppe' }).click();
  await gm.getByRole('button', { name: 'Abstimmung starten' }).click();
  await gm.getByLabel('Vorschlag 1', { exact: true }).fill('2098-01-15T19:30');
  await gm.getByLabel('Vorschlag 2', { exact: true }).fill('2098-01-15T19:30');
  await expect(gm.getByRole('button', { name: 'Abstimmung speichern' })).toBeDisabled();
  await gm.getByLabel('Vorschlag 2', { exact: true }).fill('2098-01-16T18:00');
  await gm.getByRole('button', { name: 'Abstimmung speichern' }).click();
  await expect(gm.getByTestId('session-poll-option')).toHaveCount(2);

  const tab = player.getByRole('tab', { name: 'Gruppe' });
  await expect(tab.locator('.badge')).toBeVisible();
  await tab.click();
  const options = player.getByTestId('session-poll-option');
  await options.nth(0).getByRole('button', { name: 'Absage' }).click();
  await options.nth(1).getByRole('button', { name: 'Zusage' }).click();
  await expect(tab.locator('.badge')).toBeHidden();
  const second = gm.getByTestId('session-poll-option').nth(1);
  await expect(second).toContainText('beste Wahl');
  if (process.env.SHOT_POLL) await gm.screenshot({ path: process.env.SHOT_POLL });
  await second.getByRole('button', { name: 'Übernehmen' }).click();
  await expect(gm.getByTestId('session-poll')).toBeHidden();
  await expect(gm.getByTestId('session')).toContainText('16. Januar 2098');
  await expect(gm.getByTestId('session-answer')).toContainText('Alex: Zusage');

  // Serie einschalten behält Termin und Antworten.
  await gm.getByRole('button', { name: 'Termin ändern' }).click();
  await gm.getByLabel('Wiederholung').selectOption('jede zweite Woche');
  await gm.getByRole('button', { name: 'Termin speichern' }).click();
  await expect(player.getByTestId('session')).toContainText('jede zweite Woche');
  await expect(gm.getByTestId('session-answer')).toContainText('Alex: Zusage');
  await gm.getByRole('button', { name: 'Fällt aus' }).click();
  await expect(player.getByTestId('session')).toContainText('30. Januar 2098');
  await expect(player.getByTestId('session')).toContainText('18:00');
  await expect(gm.getByTestId('session-answer')).toContainText('Alex: offen');
  if (process.env.SHOT_SERIES) await gm.screenshot({ path: process.env.SHOT_SERIES });

  await gmCtx.close();
  await pCtx.close();
});
