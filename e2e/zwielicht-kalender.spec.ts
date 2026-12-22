import { expect, test } from './test';
import { loginGm } from './gm-login';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. Kalender der Spielwelt (#128): SL
 * richtet ihn ein und trägt ein Fest und ein Geheimnis ein, Spieler sieht nur das Fest.
 */

test('Kalender: einrichten, eintragen, für Spieler freigeben', async ({ browser }) => {
  const gmCtx = await browser.newContext();
  expect(await loginGm(gmCtx)).toBe(true);
  const adv = (
    await (
      await gmCtx.request.post('/api/adventures', { data: { name: 'Kalender', samples: false } })
    ).json()
  ).adventure as { id: string; inviteToken: string };
  const pCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const join = await pCtx.request.post(`/api/join/${adv.inviteToken}`, { data: { name: 'Alex' } });
  expect(join.ok()).toBe(true);
  const gm = await gmCtx.newPage();
  await gm.goto(`/a/${adv.id}`);
  const player = await pCtx.newPage();
  await player.goto(`/a/${adv.id}`);

  const gmTime = gm.getByTestId('game-time');
  await gmTime.getByRole('button', { name: /Tag 1 · 08:00/ }).click();
  await gmTime.getByRole('button', { name: 'Kalender', exact: true }).click();
  const dialog = gm.getByRole('dialog', { name: 'Kalender' });
  await dialog.getByRole('button', { name: /Fantasy-Kalender/ }).click();
  await dialog.getByLabel('Jahr', { exact: true }).fill('1492');
  await dialog.getByRole('combobox', { name: 'Monat', exact: true }).selectOption('Julmond');
  await dialog.getByLabel(/^Monate/).fill('Hammer 30\nKrallen');
  await expect(dialog.getByRole('alert')).toContainText('Krallen');
  await dialog.getByLabel(/^Monate/).fill('Hammer 30\nKrallen 28');
  // Gekürzte Liste: Startmonat rückt auf den letzten Monat, Speichern bleibt möglich.
  await expect(dialog.getByRole('combobox', { name: 'Monat', exact: true })).toHaveValue('1');
  await expect(dialog.getByRole('button', { name: 'Kalender speichern' })).toBeEnabled();
  await dialog.getByRole('combobox', { name: 'Monat', exact: true }).selectOption('Hammer');
  if (process.env.SHOT) await gm.screenshot({ path: `${process.env.SHOT}-editor.png` });
  await dialog.getByRole('button', { name: 'Kalender speichern' }).click();
  await expect(gmTime).toContainText('1. Hammer · 08:00');

  const day2 = dialog.getByRole('button', { name: /, 2\. Hammer 1492/ });
  await day2.click();
  for (const [title, shown] of [
    ['Winterfest', true],
    ['Überfall', false],
  ] as const) {
    await dialog.getByRole('button', { name: '+ Eintrag' }).click();
    await dialog.getByLabel('Titel').fill(title);
    if (shown) await dialog.getByLabel('Für Spieler sichtbar').check();
    await dialog.getByRole('button', { name: 'Speichern', exact: true }).click();
    await expect(dialog.getByTestId('cal-event').filter({ hasText: title })).toBeVisible();
  }
  if (process.env.SHOT) await gm.screenshot({ path: `${process.env.SHOT}-gm.png` });
  await dialog.getByRole('button', { name: 'Schließen' }).click();

  await gmTime.getByRole('button', { name: 'Spielzeit für Spieler sichtbar' }).click();
  await gmTime.getByRole('button', { name: '+1 Tag' }).click();

  const pTime = player.getByTestId('game-time');
  await expect(pTime).toContainText('2. Hammer · 08:00');
  await pTime.getByRole('button').click();
  const pDialog = player.getByRole('dialog', { name: 'Kalender' });
  await expect(pDialog.getByTestId('cal-event')).toHaveText(/Winterfest/);
  await expect(pDialog.getByRole('button', { name: '+ Eintrag' })).toHaveCount(0);
  if (process.env.SHOT) await player.screenshot({ path: `${process.env.SHOT}-spieler.png` });
  // Verdecken schließt das Fenster, Einblenden öffnet es nicht von selbst.
  const visible = gmTime.getByRole('button', { name: 'Spielzeit für Spieler sichtbar' });
  await visible.click();
  await expect(pDialog).toHaveCount(0);
  await visible.click();
  await expect(pTime).toContainText('2. Hammer · 08:00');
  await expect(pDialog).toHaveCount(0);

  // Datum direkt stellen: 28. Krallen gibt es, den 29. nicht.
  await gmTime.getByRole('button', { name: 'Spielzeit stellen' }).click();
  await gmTime.getByLabel('Monat').selectOption('Krallen');
  await gmTime.getByLabel('Tag', { exact: true }).fill('29');
  await expect(gmTime.getByRole('button', { name: 'Speichern', exact: true })).toBeDisabled();
  await gmTime.getByLabel('Tag', { exact: true }).fill('28');
  await gmTime.getByRole('button', { name: 'Speichern', exact: true }).click();
  await expect(pTime).toContainText('28. Krallen · 08:00');
});
