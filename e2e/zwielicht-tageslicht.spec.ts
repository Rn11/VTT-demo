import { expect, test } from './test';
import { loginGm } from './gm-login';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. Tageslicht: Die SL lässt eine
 * Außenszene der Spielzeit folgen, stellt die Uhr vor und übernimmt den Wettervorschlag.
 */

test('Tageslicht: Außenszene wird mit der Spielzeit dunkel, feste Stufe schaltet ab', async ({
  browser,
  baseURL,
}) => {
  const gmCtx = await browser.newContext();
  expect(await loginGm(gmCtx)).toBe(true);
  const adv = (
    await (
      await gmCtx.request.post('/api/adventures', { data: { name: 'Tageslicht', samples: false } })
    ).json()
  ).adventure as { id: string };
  const gm = await gmCtx.newPage();
  await gm.goto(`${baseURL}/a/${adv.id}`);
  await gm.getByRole('tab', { name: 'Szene' }).click();
  await gm.getByLabel('Name der Szene').fill('Wald');
  await gm.getByRole('button', { name: '+ Neue Szene' }).click();
  await expect(gm.locator('.scene-list')).toContainText('Wald');

  const darkness = gm.getByRole('combobox', { name: 'Dunkelheit' });
  const info = gm.getByTestId('daylight');
  await expect(info).toHaveCount(0);
  await darkness.selectOption({ label: 'Folgt der Spielzeit' });
  await expect(info).toContainText('Jetzt: Tag');

  // 08:00 → 00:00
  await gm.getByTestId('game-time').getByRole('button').first().click();
  for (const _ of [1, 2]) await gm.getByRole('button', { name: '+8 Std.' }).click();
  await expect(info).toContainText('Jetzt: Nacht');
  await expect(darkness.locator('option:checked')).toHaveText('Folgt der Spielzeit');

  // Tage weiter, bis der Vorschlag vom Wetter der Szene (keins) abweicht, dann übernehmen.
  const take = info.getByRole('button', { name: 'Übernehmen' });
  await expect(async () => {
    if ((await take.count()) === 0) await gm.getByRole('button', { name: '+1 Tag' }).click();
    await expect(take).toBeVisible({ timeout: 500 });
  }).toPass();
  await take.click();
  await expect(take).toHaveCount(0);
  await expect(gm.getByRole('combobox', { name: 'Wetter' })).not.toHaveValue('none');

  await darkness.selectOption({ label: 'Nacht' });
  await expect(info).toHaveCount(0);
  await gmCtx.close();
});
