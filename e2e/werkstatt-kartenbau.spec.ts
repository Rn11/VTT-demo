import { expect, test } from './test';
import { loginGm } from './gm-login';

/* Läuft nach table.spec (Dateiname), das das Konto per Oberfläche einrichtet. Karten-Baukasten: Vorlage wählen, Raum malen, Tür setzen, als Szene speichern. */

test('SL baut eine Karte aus einer Vorlage und speichert sie als Szene', async ({ page }) => {
  const api = page.request;
  expect(await loginGm(page.context())).toBe(true);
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

test('SL würfelt ein Verlies, überarbeitet den Inhalt und findet ihn in der Szene', async ({
  page,
}) => {
  const api = page.request;
  expect(await loginGm(page.context())).toBe(true);
  const adv = (await (await api.post('/api/adventures', { data: { name: 'Verlies' } })).json())
    .adventure as { id: string };

  await page.goto(`/a/${adv.id}`);
  await page.getByRole('tab', { name: /Szene/ }).click();
  await page.getByRole('button', { name: /Karten-Baukasten/ }).click();
  const builder = page.getByRole('dialog', { name: 'Karten-Baukasten' });
  const options = builder.getByRole('region', { name: 'Zufallsverlies mit Inhalt' });
  await options.getByLabel('Größe').selectOption('small');
  await options.getByLabel('Räume').fill('4');
  await options.getByLabel('Stufe').fill('3');
  await options.getByRole('button', { name: /Verlies würfeln/ }).click();

  const markers = builder.getByTestId('builder-marker');
  await expect(markers.first()).toBeVisible();
  await builder.getByRole('button', { name: /Neu würfeln/ }).click();
  const count = await markers.count();

  // Endgegner umbenennen, eine Falle entfernen.
  await builder.getByRole('button', { name: /Endgegner/ }).click();
  await builder.getByLabel('Name des Inhalts').fill('Der Wächter');
  await expect(builder.getByLabel('Name des Inhalts')).toHaveValue('Der Wächter');
  await builder
    .getByRole('button', { name: /Fallgrube|Pfeilfalle|Pendelklinge|Feuerstoß|Giftgas|Blitzrune/ })
    .first()
    .click();
  await builder.getByTestId('builder-item').getByRole('button', { name: 'Löschen' }).click();
  await expect(markers).toHaveCount(count - 1);

  await builder.getByRole('button', { name: 'Als neue Szene speichern' }).click();
  await expect(builder).toBeHidden({ timeout: 20_000 });
  await page.getByRole('tab', { name: /Kampf/ }).click();
  await expect(page.getByLabel('Name der Begegnung').first()).toBeVisible();
  const names = await page
    .getByLabel('Name der Begegnung')
    .evaluateAll((list) => list.map((el) => (el as HTMLInputElement).value));
  expect(names).toContain('Der Wächter');
});

test('SL setzt Falle, Truhe und Begegnung von Hand in eine leere Karte', async ({ page }) => {
  const api = page.request;
  expect(await loginGm(page.context())).toBe(true);
  const adv = (await (await api.post('/api/adventures', { data: { name: 'Handarbeit' } })).json())
    .adventure as { id: string };

  await page.goto(`/a/${adv.id}`);
  await page.getByRole('tab', { name: /Szene/ }).click();
  await page.getByRole('button', { name: /Karten-Baukasten/ }).click();
  const builder = page.getByRole('dialog', { name: 'Karten-Baukasten' });
  await builder.getByLabel('Grund').selectOption('stone');
  await builder.getByRole('button', { name: 'Anlegen' }).click();
  await builder.getByRole('button', { name: 'Inhalt', exact: true }).click();

  const place = builder.getByRole('group', { name: 'Neu setzen' });
  const box = (await builder.getByTestId('builder-surface').boundingBox())!;
  // Zoom 50 %: 35 px je Feld.
  const tap = (x: number, y: number) =>
    page.mouse.click(box.x + (x + 0.5) * 35, box.y + (y + 0.5) * 35);
  const item = builder.getByTestId('builder-item');

  await place.getByRole('button', { name: /Falle/ }).click();
  await tap(3, 3);
  await item.getByLabel('Vorlage').selectOption({ label: 'Giftgas' });
  // Noch offenes Feld: Der nächste Tipp darf die Eingabe nicht verlieren.
  await item.getByLabel('SG', { exact: true }).fill('17');
  await place.getByRole('button', { name: /Beute/ }).click();
  await tap(6, 3);
  await item.getByLabel('Gegenstand suchen').fill('Heiltrank');
  await item.getByTestId('builder-hits').getByRole('button').first().click();
  await place.getByRole('button', { name: /Begegnung/ }).click();
  await tap(9, 5);
  await expect(builder.getByTestId('builder-marker')).toHaveCount(3);

  // Ohne Monster lässt sich nicht speichern.
  await builder.getByRole('button', { name: 'Als neue Szene speichern' }).click();
  await expect(builder.getByText(/Eine Begegnung hat noch keine Monster/)).toBeVisible();
  await item.getByLabel('Monster suchen').fill('Goblin');
  await item.getByRole('button', { name: 'Hinzufügen: Goblin', exact: true }).first().click();
  await expect(item.getByLabel('Name des Inhalts')).toHaveValue('Goblin');
  await expect(builder.getByRole('alert')).toBeHidden();

  // Feld nur verlassen ist keine Änderung: Wiederholen bleibt möglich.
  await builder.getByRole('button', { name: /Rückgängig/ }).click();
  await builder.getByRole('button', { name: /Giftgas/ }).click();
  await expect(item.getByLabel('SG', { exact: true })).toHaveValue('17');
  await item.getByLabel(/^Runden/).focus();
  await item.getByLabel('SG', { exact: true }).focus();
  await builder.getByRole('button', { name: '↷' }).click();

  await builder.getByRole('button', { name: 'Als neue Szene speichern' }).click();
  await expect(builder).toBeHidden({ timeout: 20_000 });
  await page.getByRole('tab', { name: /Kampf/ }).click();
  await expect(page.getByLabel('Name der Begegnung').first()).toHaveValue('Goblin');
});
