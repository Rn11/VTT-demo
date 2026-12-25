import { readFileSync } from 'node:fs';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { expect, test } from './test';
import { loginGm } from './gm-login';

/* Läuft nach table.spec (Dateiname), das das Konto einrichtet. Texte einlesen (#234). */

test('Texte einlesen: ZIP wählen, zuordnen, verdeckt anlegen, wieder sichern', async ({
  browser,
}) => {
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 } });
  expect(await loginGm(ctx)).toBe(true);
  const res = await ctx.request.post('/api/adventures', {
    data: { name: 'Einlesen', samples: false },
  });
  const adv = (await res.json()).adventure as { id: string };
  const gm = await ctx.newPage();
  await gm.goto(`/a/${adv.id}`);
  await gm.getByRole('button', { name: 'Verstanden' }).click();
  await gm.getByRole('tab', { name: 'Notizen' }).click();

  const zip = zipSync({
    'Welt/Start.md': strToU8('# Start\nDer Wirt [[NSC/Bodo|schweigt]]. [[Niemand]]'),
    'Welt/NSC/Bodo.md': strToU8('Ist der Mörder.'),
    'Welt/Post/Brief.md': strToU8('Komm allein. %%Falle%%'),
    'Welt/Post/siegel.png': strToU8('x'),
  });
  await gm
    .getByTestId('text-files')
    .setInputFiles({ name: 'Welt.zip', mimeType: 'application/zip', buffer: Buffer.from(zip) });
  const dialog = gm.getByRole('dialog', { name: 'Texte einlesen' });
  await expect(dialog.getByTestId('text-folder')).toHaveCount(3);
  await expect(dialog.getByLabel('Ordner „NSC“ einlesen als')).toHaveValue('person');
  await dialog.getByLabel('Ordner „Post“ einlesen als').selectOption('Handout');
  await expect(dialog.getByText('Bilder und andere Dateien ausgelassen: 1')).toBeVisible();
  await gm.screenshot({ path: test.info().outputPath('einlesen.png') });
  await dialog.getByRole('button', { name: 'Einlesen (3)' }).click();
  await expect(dialog).toHaveCount(0);

  // Der Verweis springt zur Person, der unbekannte bleibt Text.
  await gm.getByRole('tab', { name: 'Notizen' }).click();
  await expect(gm.locator('.ref-missing')).toHaveText('Niemand');
  const download = gm.waitForEvent('download');
  await gm.getByRole('button', { name: 'Als Markdown sichern' }).click();
  const files = unzipSync(new Uint8Array(readFileSync(await (await download).path())));
  expect(strFromU8(files['Start.md']!)).toBe('Der Wirt [[Bodo|schweigt]]. [[Niemand]]\n');
  await gm.getByTestId('text-ref').click();
  await expect(gm.getByTestId('lore-view')).toContainText('Ist der Mörder.');
  await expect(gm.getByRole('dialog').getByRole('combobox', { name: 'Sichtbar für' })).toHaveValue(
    'none',
  );
  await gm.keyboard.press('Escape');
  await gm.getByRole('tab', { name: 'Handouts' }).click();
  await expect(gm.getByTestId('handout')).toHaveCount(1);
  await gm.getByTestId('handout').locator('strong').click();
  await expect(gm.locator('.handout-view')).toHaveText('Komm allein.');
  await ctx.close();
});
