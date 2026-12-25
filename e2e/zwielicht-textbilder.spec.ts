import { readFileSync } from 'node:fs';
import { strToU8, unzipSync, zipSync } from 'fflate';
import type { Locator } from '@playwright/test';
import { expect, test } from './test';
import { loginGm } from './gm-login';

/*
 * Läuft nach table.spec (Dateiname), das das Konto einrichtet. Bilder in Texten (#245): SL fügt eins
 * ins Handout ein, der Spieler sieht es nur mit dem Text; ein ZIP bringt seine Bilder mit.
 */

const loaded = (img: Locator) =>
  expect
    .poll(() => img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0))
    .toBe(true);

test('Bilder in Texten: einfügen, freigeben, aus dem ZIP übernehmen', async ({ browser }) => {
  const gmCtx = await browser.newContext({ viewport: { width: 1400, height: 900 } });
  expect(await loginGm(gmCtx)).toBe(true);
  const adv = (
    await (
      await gmCtx.request.post('/api/adventures', { data: { name: 'Bilder', samples: false } })
    ).json()
  ).adventure as { id: string; inviteToken: string };
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await phone.request.post(`/api/join/${adv.inviteToken}`, { data: { name: 'Alex' } });

  const gm = await gmCtx.newPage();
  await gm.goto(`/a/${adv.id}`);
  await gm.getByRole('button', { name: 'Verstanden' }).click();
  const png = await gm.screenshot({ clip: { x: 0, y: 0, width: 600, height: 300 } });

  // Einfügen im Handout: Hochladen, Beschreibung, eigene Zeile.
  await gm.getByRole('tab', { name: 'Handouts' }).click();
  await gm.getByRole('button', { name: '+ Neues Handout' }).click();
  const editor = gm.getByRole('dialog', { name: 'Neues Handout' });
  await editor.getByLabel('Titel').fill('Brief');
  const area = editor.getByRole('textbox', { name: 'Text' });
  await area.fill('Das Siegel:');
  await editor.getByRole('button', { name: 'Bild einfügen' }).click();
  const dialog = gm.getByRole('dialog', { name: 'Bild einfügen' });
  await dialog
    .locator('input[type=file]')
    .setInputFiles({ name: 'Siegel.png', mimeType: 'image/png', buffer: png });
  await expect(dialog.getByLabel('Beschreibung')).toHaveValue('Siegel');
  await dialog.getByLabel('Beschreibung').press('Enter');
  await expect(area).toHaveValue(/^Das Siegel:\n!\[Siegel\]\(bild:[\w~-]+\)\n$/);
  await expect(area).toBeFocused();
  await editor.getByRole('button', { name: 'Vorschau' }).click();
  await loaded(editor.getByRole('img', { name: 'Siegel' }));
  await gm.screenshot({ path: test.info().outputPath('einfuegen.png') });
  await editor.getByRole('button', { name: 'Anlegen' }).click();

  // Spieler am Handy: Bild steht im freigegebenen Handout.
  await gm.getByTestId('handout').getByRole('combobox').selectOption('all');
  const player = await phone.newPage();
  await player.goto(`/a/${adv.id}`);
  await player.getByRole('tab', { name: /Handouts/ }).click();
  await player.getByTestId('handout').click();
  const image = player.getByTestId('text-image').getByRole('img', { name: 'Siegel' });
  await loaded(image);
  await player.screenshot({ path: test.info().outputPath('handout-handy.png') });
  const src = (await image.getAttribute('src'))!;
  expect((await phone.request.get(src)).status()).toBe(200);
  await gm.getByTestId('handout').getByRole('combobox').selectOption('none');
  await expect.poll(async () => (await phone.request.get(src)).status()).toBe(404);

  // ZIP: Das Bild kommt mit und geht beim Sichern wieder hinaus.
  const zip = zipSync({
    'Turm.md': strToU8('Oben:\n![[Plan Turm.png|300]]'),
    'Anhang/Plan Turm.png': new Uint8Array(png),
    'Anhang/fremd.png': new Uint8Array(png),
  });
  await gm.getByRole('tab', { name: 'Notizen' }).click();
  await gm
    .getByTestId('text-files')
    .setInputFiles({ name: 'Welt.zip', mimeType: 'application/zip', buffer: Buffer.from(zip) });
  const texts = gm.getByRole('dialog', { name: 'Texte einlesen' });
  await expect(texts.getByText('Bilder in diesen Texten: 1.')).toBeVisible();
  await texts.getByRole('button', { name: 'Einlesen (1)' }).click();
  await expect(texts).toHaveCount(0);
  await loaded(gm.locator('.card.note').getByRole('img', { name: 'Plan Turm' }));
  await gm.screenshot({ path: test.info().outputPath('notiz.png') });
  const download = gm.waitForEvent('download');
  await gm.getByRole('button', { name: 'Als Markdown sichern' }).click();
  const files = unzipSync(new Uint8Array(readFileSync(await (await download).path())));
  expect(Object.keys(files).sort()).toEqual(['Bilder/Plan Turm.webp', 'Turm.md']);
  await Promise.all([gmCtx.close(), phone.close()]);
});
