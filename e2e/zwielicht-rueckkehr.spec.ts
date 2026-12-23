import { expect, test } from './test';
import { loginGm } from './gm-login';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. Zurück an den Tisch (#201):
 * neues Gerät, SL bestätigt mit einem Klick, alter Platz ist wieder da.
 */

test('Spieler kommt mit neuem Gerät auf seinen Platz zurück', async ({ browser }) => {
  const gmCtx = await browser.newContext();
  expect(await loginGm(gmCtx)).toBe(true);
  const { adventure } = await (
    await gmCtx.request.post('/api/adventures', { data: { name: 'Rückkehr', samples: false } })
  ).json();
  const old = await browser.newContext();
  await old.request.post(`/api/join/${adventure.inviteToken}`, { data: { name: 'Cem' } });
  await old.close();
  const gm = await gmCtx.newPage();
  await gm.goto(`/a/${adventure.id}`);

  const phone = await (
    await browser.newContext({ viewport: { width: 390, height: 844 } })
  ).newPage();
  await phone.goto(`/join/${adventure.inviteToken}`);
  await phone.getByLabel('Dein Name').fill('cem');
  await phone.getByRole('button', { name: 'Ich war schon dabei' }).click();
  await expect(phone.getByTestId('return-waiting')).toContainText('Deine Nummer');

  // Abgelehnt: zurück zum Formular. Der zweite Anlauf übersteht auch ein Neuladen.
  const request = gm.getByTestId('return-request');
  await expect(request).toContainText('„cem“ möchte zurück an den Tisch');
  await request.getByRole('button', { name: 'Ablehnen' }).click();
  await expect(phone.getByRole('alert')).toContainText('nicht bestätigt');
  await phone.getByRole('button', { name: 'Ich war schon dabei' }).click();
  const code = (await phone.getByTestId('return-waiting').innerText()).match(/\d{3}/)![0];
  await phone.reload();
  await expect(phone.getByTestId('return-waiting')).toContainText(code);

  await expect(request).toContainText(code);
  await expect(request.getByRole('combobox')).toHaveValue(/.+/);
  await request.getByRole('button', { name: 'Bestätigen' }).click();
  await expect(request).toHaveCount(0);
  await expect(phone).toHaveURL(new RegExp(`/a/${adventure.id}$`));
  await gm.getByRole('tab', { name: 'Spieler' }).click();
  await expect(gm.getByTestId('player-card')).toHaveCount(1);
  await expect(gm.getByTestId('player-card').getByTitle('online')).toBeVisible();
});
