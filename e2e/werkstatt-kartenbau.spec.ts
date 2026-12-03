import { expect, test } from '@playwright/test';

/* Läuft nach table.spec (Dateiname), das das Konto per Oberfläche einrichtet. Karten-Baukasten: Vorlage wählen, Raum malen, Tür setzen, als Szene speichern. */

test('SL baut eine Karte aus einer Vorlage und speichert sie als Szene', async ({ page }) => {
  const api = page.request;
  const me = await (await api.get('/api/me')).json();
  const creds = { name: 'Leitung', password: 'geheim123' };
  expect((await api.post(me.needsSetup ? '/api/setup' : '/api/login', { data: creds })).ok()).toBe(
    true,
  );
  const adv = (await (await api.post('/api/adventures', { data: { name: 'Baukasten' } })).json())
    .adventure as { id: string };

  await page.goto(`/a/${adv.id}`);
  await page.getByRole('tab', { name: /Szene/ }).click();
  await page.getByRole('button', { name: /Karten-Baukasten/ }).click();
  const builder = page.getByRole('dialog', { name: 'Karten-Baukasten' });
  await expect(builder).toBeVisible();

  await builder
    .getByRole('button', { name: /Taverne/ })
    .first()
    .click();
  const surface = builder.getByTestId('builder-surface');
  await expect(surface).toBeVisible();
  await expect(builder.locator('.builder-canvas img')).toBeVisible();

  // Raum aufziehen und Tür setzen.
  await builder.getByRole('button', { name: 'Raum', exact: true }).click();
  const box = (await surface.boundingBox())!;
  await page.mouse.move(box.x + 10, box.y + 10);
  await page.mouse.down();
  await page.mouse.move(box.x + 120, box.y + 90, { steps: 4 });
  await page.mouse.up();
  await expect(builder.getByRole('button', { name: /Rückgängig/ })).toBeEnabled();

  await builder.getByLabel('Name der Szene').fill('Meine Taverne');
  await builder.getByRole('button', { name: 'Als neue Szene speichern' }).click();
  await expect(builder).toBeHidden({ timeout: 20_000 });
  await expect(page.getByRole('button', { name: 'Meine Taverne' })).toBeVisible();

  // Wieder öffnen: die Szene lässt sich weiter bearbeiten.
  await page.getByRole('button', { name: /Karten-Baukasten/ }).click();
  await expect(
    page.getByRole('button', { name: /„Meine Taverne“ weiter bearbeiten/ }),
  ).toBeVisible();
});
