import { expect, test } from './test';
import { loginGm } from './gm-login';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. Zweite Spielleitung (#130):
 * Einmal-Link, Tisch ohne Einladen und Bibliothek, Zugang entziehen.
 */

test('Zweite Spielleitung einladen und wieder entfernen', async ({ browser }) => {
  const gmCtx = await browser.newContext();
  expect(await loginGm(gmCtx)).toBe(true);
  const { adventure } = await (
    await gmCtx.request.post('/api/adventures', { data: { name: 'Zu zweit', samples: true } })
  ).json();
  const gm = await gmCtx.newPage();
  await gm.goto(`/a/${adventure.id}`);
  await gm.getByRole('tab', { name: 'Spieler' }).click();
  await gm.getByRole('button', { name: 'Einmal-Link erzeugen' }).click();
  const link = await gm.getByTestId('co-gm-link').innerText();
  await expect(gm.getByTestId('co-gm')).toContainText('Einladung offen bis');

  const coCtx = await browser.newContext();
  const co = await coCtx.newPage();
  await co.goto(link);
  await co.getByLabel('Dein Name').fill('Mira');
  await co.getByRole('button', { name: 'Mitleiten' }).click();
  await co.getByRole('tab', { name: 'Notizen' }).click();
  await co.getByRole('tab', { name: 'Spieler' }).click();
  await expect(co.getByText('Rechte der Spieler')).toBeVisible();
  await expect(co.getByText('Neue Spieler einladen')).toHaveCount(0);
  await expect(co.getByText('Weitere Spielleitung')).toHaveCount(0);
  await expect(co.getByRole('button', { name: 'Einladen' })).toHaveCount(0);
  await co.getByRole('tab', { name: 'Szene' }).click();
  await expect(co.getByTestId('library-open')).toHaveCount(0);

  // Der Link ist verbraucht; die Startseite führt Mira zurück an den Tisch.
  const other = await (await browser.newContext()).newPage();
  await other.goto(link);
  await expect(other.getByText('Dieser Link ist ungültig')).toBeVisible();
  await co.goto('/');
  await co.getByRole('link', { name: /Zu zweit – mitleiten als Mira/ }).click();
  await expect(co.getByRole('tab', { name: 'Notizen' })).toBeVisible();

  // Zurück im Fenster sieht die SL, dass Mira da ist, und entzieht den Zugang.
  await gm.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(gm.getByTestId('co-gm')).toContainText('Mira');
  gm.once('dialog', (d) => void d.accept());
  await gm.getByRole('button', { name: 'Zugang entziehen' }).click();
  await expect(gm.getByTestId('co-gm')).toHaveCount(0);
  await expect(
    co.getByText('Die Spielleitung hat dich aus diesem Abenteuer entfernt.'),
  ).toBeVisible();
});
